/**
 * Website review — one review.
 *
 *   POST /api/workspace/page-review/[id]  { action, ... }
 *   DELETE /api/workspace/page-review/[id]  (admin only)
 *
 *     addComment    (instructor+) — new thread, or a reply via parentId
 *     editComment   (any instructor+) — records who edited
 *     deleteComment (any instructor+) — cascades to its replies
 *     setStatus     (instructor+) — open | resolved | wontfix
 *     reopenComment (instructor+) — a settled item is outstanding again
 *     reopenRound   (admin)       — reopen everything a round settled
 *     export        (admin)       — build the brief of everything open
 *     startNextRound (admin)      — resolve current items and advance
 *
 * Editing preserves an audit trail via editCount/editedAt rather than a
 * separate history table: reviewers care that a comment changed and when,
 * not what every intermediate wording was.
 */
import { captureReviewFeedback } from "@/lib/page-review/feedback-memory";
import { createHash } from "node:crypto";
import { isCurrentTeamFeedback, visibleTeamRound } from "@/lib/page-review/team-round";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireRole } from "@/lib/auth";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { REPORT_ID } from "@/lib/symposium-report/document";
import { reportTransaction } from "@/lib/symposium-report/store";
import { buildBrief } from "@/lib/page-review/brief";
import { notifyReviewMentions, type ReviewMentionJob } from "@/lib/page-review/mentions";
import { PAGE_REVIEW_COMMENT_LIMIT } from "@/lib/page-review/limits";
import { canReviewSocialCopy, SOCIAL_COPY_REVIEW_PREFIX } from "@/lib/social/copy-review";

export const dynamic = "force-dynamic";

const AddSchema = z.object({
  action: z.literal("addComment"),
  body: z.string().trim().min(2, "Say a little more.").max(4000),
  requestKey: z.string().uuid().optional(),
  parentId: z.string().min(1).optional().nullable(),
  anchorQuote: z.string().trim().max(600).optional().nullable(),
  anchorKey: z.string().trim().max(300).optional().nullable(),
  anchorPath: z.string().trim().max(600).optional().nullable(),
  anchorBlock: z.string().trim().max(200).optional().nullable(),
});
const EditSchema = z.object({
  action: z.literal("editComment"),
  commentId: z.string().min(1),
  body: z.string().trim().min(2).max(4000),
  expectedBody: z.string().max(4000).optional(),
});
const DeleteSchema = z.object({ action: z.literal("deleteComment"), commentId: z.string().min(1) });
const StatusSchema = z.object({
  action: z.literal("setStatus"),
  commentId: z.string().min(1),
  status: z.union([z.literal("open"), z.literal("resolved"), z.literal("wontfix")]),
});
const NextRoundSchema = z.object({ action: z.literal("startNextRound") });
const ReopenSchema = z.object({ action: z.literal("reopenComment"), commentId: z.string().min(1) });
const ReopenRoundSchema = z.object({ action: z.literal("reopenRound"), round: z.number().int().min(1) });

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const body = await req.json().catch(() => ({}));
  const action = typeof body?.action === "string" ? body.action : "";

  const social = id.startsWith(SOCIAL_COPY_REVIEW_PREFIX);
  const session = await requireRole(social ? "admin" : "instructor").catch(() => null);
  if (!session) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const meId = (session.user as { id?: string }).id ?? null;
  if (!meId) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const meName = (session.user as { name?: string }).name ?? "Someone";
  const role = (session.user as { role?: string }).role ?? "";
  const isAdmin = role === "admin" || role === "superadmin";

  const mentions: ReviewMentionJob[] = [];
  const actor = { id: meId!, name: meName, email: (session.user as { email?: string }).email };
  const response = await reportTransaction((tx) => {
      // Serializable retries must discard delivery jobs from a rolled-back attempt.
      mentions.length = 0;
      return mutate(tx, id, body, action, meId, meName, isAdmin, mentions, actor);
    });
  if (!response.ok || !mentions.length) return response;
  const outcomes = await Promise.all(mentions.map(notifyReviewMentions));
  return NextResponse.json({ ...await response.json(), mentions: { sent: outcomes.reduce((n, r) => n + r.sent, 0), warning: outcomes.find(r => r.warning)?.warning } });
}

async function mutate(
  db: Prisma.TransactionClient, id: string, body: Record<string, unknown> | null,
  action: string, meId: string | null, meName: string, isAdmin: boolean,
  mentions: ReviewMentionJob[], actor: ReviewMentionJob["actor"],
) {
  const review = await db.pageReview.findUnique({
    where: { id },
    select: { id: true, url: true, title: true, round: true, teamRound: true, teamRoundStartedAt: true, status: true },
  });
  if (!review) return NextResponse.json({ error: "No such review." }, { status: 404 });

  if (id.startsWith(SOCIAL_COPY_REVIEW_PREFIX)) {
    const post = await db.socialPost.findUnique({ where: { id: id.slice(SOCIAL_COPY_REVIEW_PREFIX.length) }, select: { status: true } });
    if (!meId || !isAdmin || !post || !canReviewSocialCopy(post.status) || body?.expectedRound !== review.round ||
        action === "export" || action === "startNextRound") {
      return NextResponse.json({ error: "Open the current draft in Social Post Review to make changes." }, { status: 409 });
    }
  }

  if (id === REPORT_ID) {
    if (action === "export" || action === "startNextRound") {
      return NextResponse.json({ error: "Manage report rounds in the Event Report tab." }, { status: 409 });
    }
    if (body?.expectedRound !== review.round) {
      return NextResponse.json({ error: "The report has moved to another round. Reload to continue." }, { status: 409 });
    }
  }

  // Exporting hands the round to whoever is making the changes, so the round
  // freezes there: the brief someone is working from stays exactly what the
  // reviewers signed off. Starting the next round reopens it. Closed reviews
  // never accept writes again.
  //
  // Export itself stays available while locked — re-copying the same brief
  // changes nothing — and startNextRound is the way out.
  const WRITE_ACTIONS = ["addComment", "editComment", "deleteComment", "setStatus", "reopenComment", "reopenRound"];
  if (id.startsWith("newsletter-") && WRITE_ACTIONS.includes(action)) {
    if (body?.expectedRound !== review.round) return NextResponse.json({ error: "This review changed. Reload the current round before saving feedback." }, { status: 409 });
    const targetId = body?.commentId || body?.parentId;
    if (typeof targetId === "string") {
      const target = await db.pageComment.findFirst({ where: { id: targetId, reviewId: id }, select: { round: true, createdAt: true } });
      if (!target || !isCurrentTeamFeedback(review, target)) return NextResponse.json({ error: "Earlier feedback is read-only. Add feedback to the current review." }, { status: 409 });
    }
  }
  if (review.status !== "open" && WRITE_ACTIONS.includes(action)) {
    return NextResponse.json(
      {
        error: review.status === "closed"
          ? "This review is closed."
          : `Round ${review.round} was exported and is locked. Start Round ${review.round + 1} to comment again.`,
        locked: true,
      },
      { status: 409 },
    );
  }

  // ── add ──────────────────────────────────────────────────────
  if (action === "addComment") {
    const p = AddSchema.safeParse(body);
    if (!p.success) {
      return NextResponse.json({ error: p.error.issues[0]?.message ?? "Check the comment." }, { status: 400 });
    }
    const requestId = p.data.requestKey ? 'feedback-' + createHash('sha256').update(JSON.stringify([id, review.round, meId, p.data.requestKey])).digest('hex').slice(0, 40) : undefined;
    if (requestId) {
      const existing = await db.pageComment.findFirst({ where: { id: requestId, reviewId: id } });
      if (existing) {
        if (existing.body !== p.data.body) return NextResponse.json({ error: "That feedback was already saved with different wording. Reload before editing it." }, { status: 409 });
        return NextResponse.json({ ok: true, comment: { id: existing.id }, ...(await load(id, db)) });
      }
    }
    const commentCount = await db.pageComment.count({ where: { reviewId: id } });
    if (commentCount >= PAGE_REVIEW_COMMENT_LIMIT) {
      return NextResponse.json(
        { error: "This review has reached its comment limit. Open a new review to continue." },
        { status: 409 },
      );
    }
    // A reply inherits its parent's anchor — the thread is about one element.
    let anchors = {
      anchorQuote: p.data.anchorQuote ?? null,
      anchorKey: p.data.anchorKey ?? null,
      anchorPath: p.data.anchorPath ?? null,
      anchorBlock: p.data.anchorBlock ?? null,
    };
    if (p.data.parentId) {
      const parent = await db.pageComment.findFirst({
        where: { id: p.data.parentId, reviewId: id },
        select: { anchorQuote: true, anchorKey: true, anchorPath: true, anchorBlock: true },
      });
      if (!parent) return NextResponse.json({ error: "That thread is gone." }, { status: 404 });
      anchors = parent;
    }
    const created = await db.pageComment.create({
      data: {
        ...(requestId ? { id: requestId } : {}),
        reviewId: id,
        parentId: p.data.parentId ?? null,
        round: review.round,
        ...anchors,
        authorUserId: meId,
        authorName: meName,
        authorKind: "user",
        body: p.data.body,
      },
    });
    await captureReviewFeedback(db, id, [created], "created", { id: meId, name: meName, verified: true });
    if (p.data.body.includes("@")) mentions.push({ reviewId: id, commentId: created.id, round: review.round, title: review.title, url: review.url, body: p.data.body, actor });
    await touch(id, db);
    return NextResponse.json({ ok: true, ...(requestId ? { comment: { id: created.id } } : {}), ...(await load(id, db)) });
  }

  // ── edit ─────────────────────────────────────────────────────
  if (action === "editComment") {
    const p = EditSchema.safeParse(body);
    if (!p.success) return NextResponse.json({ error: "Check the comment." }, { status: 400 });
    const c = await db.pageComment.findFirst({
      where: { id: p.data.commentId, reviewId: id },
    });
    if (!c) return NextResponse.json({ error: "No such comment." }, { status: 404 });
    if (p.data.expectedBody !== undefined && c.status !== "open") return NextResponse.json({ error: "This feedback was resolved. Your text is retained; add it as a new comment." }, { status: 409 });
    if (p.data.expectedBody !== undefined && p.data.expectedBody !== c.body) return NextResponse.json({ error: "This comment changed elsewhere. Your text is retained; reload before replacing it." }, { status: 409 });
    // Any reviewer can edit any comment — corrections land in place instead
    // of as a reply nobody reads. Because that means the author's name no
    // longer accounts for the wording, the editor is recorded and shown
    // wherever the comment is: the thread, the overlay, and the brief.
    await captureReviewFeedback(db, id, [c], "baseline", { id: meId, name: meName, verified: true });
    const updated = await db.pageComment.update({
      where: { id: c.id },
      data: {
        body: p.data.body,
        editCount: { increment: 1 },
        editedAt: new Date(),
        editedById: meId,
        editedByName: meName,
      },
    });
    await captureReviewFeedback(db, id, [updated], "edited", { id: meId, name: meName, verified: true });
    if (p.data.body.includes("@")) mentions.push({ reviewId: id, commentId: c.id, round: review.round, title: review.title, url: review.url, body: p.data.body, previousBody: c.body, actor });
    await touch(id, db);
    return NextResponse.json({ ok: true, ...(await load(id, db)) });
  }

  // ── delete ───────────────────────────────────────────────────
  if (action === "deleteComment") {
    const p = DeleteSchema.safeParse(body);
    if (!p.success) return NextResponse.json({ error: "Bad request." }, { status: 400 });
    const c = await db.pageComment.findFirst({
      where: { id: p.data.commentId, reviewId: id },
    });
    if (!c) return NextResponse.json({ error: "No such comment." }, { status: 404 });
    // Deliberately no ownership check: a review is a shared workspace, and
    // anyone reviewing the page can clear out a comment — their own, a
    // colleague's, or a guest's. Reaching here already required
    // instructor+, so this is not open to the public capture endpoint,
    // which stays strictly append-only.
    //
    // Replies have no FK to their parent (parentId is a plain column), so
    // remove them explicitly or they'd be stranded as orphan threads.
    const remove = async (tx: Prisma.TransactionClient) => {
      const history = await tx.pageComment.findMany({ where: { reviewId: id, OR: [{ id: c.id }, { parentId: c.id }] } });
      await captureReviewFeedback(tx, id, history, "baseline", { id: meId, name: meName, verified: true });
      await captureReviewFeedback(tx, id, history, "deleted", { id: meId, name: meName, verified: true });
      await tx.pageComment.deleteMany({ where: { reviewId: id, parentId: c.id } });
      await tx.pageComment.delete({ where: { id: c.id } });
    };
    await remove(db);
    await touch(id, db);
    return NextResponse.json({ ok: true, ...(await load(id, db)) });
  }

  // ── resolve / wontfix ────────────────────────────────────────
  if (action === "setStatus") {
    const p = StatusSchema.safeParse(body);
    if (!p.success) return NextResponse.json({ error: "Bad request." }, { status: 400 });
    const c = await db.pageComment.findFirst({
      where: { id: p.data.commentId, reviewId: id },
      select: { id: true },
    });
    if (!c) return NextResponse.json({ error: "No such comment." }, { status: 404 });
    await db.pageComment.update({ where: { id: c.id }, data: { status: p.data.status } });
    await touch(id, db);
    return NextResponse.json({ ok: true, ...(await load(id, db)) });
  }

  // ── reopen a single settled comment ──────────────────────────
  // When a page revision is rolled back, the feedback it addressed applies
  // again. Reopening leaves the comment in the round it was raised in — that
  // is a fact about its history, not its state — and "open" is what marks it
  // outstanding. The brief exports every open item regardless of round.
  if (action === "reopenComment") {
    const p = ReopenSchema.safeParse(body);
    if (!p.success) return NextResponse.json({ error: "Bad request." }, { status: 400 });
    const c = await db.pageComment.findFirst({
      where: { id: p.data.commentId, reviewId: id },
      select: { id: true, status: true },
    });
    if (!c) return NextResponse.json({ error: "No such comment." }, { status: 404 });
    if (c.status === "open") {
      return NextResponse.json({ error: "That comment is already open." }, { status: 409 });
    }
    await db.pageComment.update({ where: { id: c.id }, data: { status: "open" } });
    await touch(id, db);
    return NextResponse.json({ ok: true, ...(await load(id, db)) });
  }

  // ── reopen a whole round ─────────────────────────────────────
  // The bulk case: a revision round was reverted on the live page, so every
  // item it settled is outstanding again.
  if (action === "reopenRound") {
    if (!isAdmin) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    const p = ReopenRoundSchema.safeParse(body);
    if (!p.success) return NextResponse.json({ error: "Bad request." }, { status: 400 });
    const r = await db.pageComment.updateMany({
      where: { reviewId: id, round: p.data.round, status: { not: "open" } },
      data: { status: "open" },
    });
    if (r.count === 0) {
      return NextResponse.json({ error: `Round ${p.data.round} has nothing settled to reopen.` }, { status: 409 });
    }
    await touch(id, db);
    return NextResponse.json({ ok: true, reopened: r.count, ...(await load(id, db)) });
  }

  // ── start the next revision round ────────────────────────────
  if (action === "startNextRound") {
    if (!isAdmin) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    if (id.startsWith("newsletter-")) return NextResponse.json({ error: "Use Open next team review in Newsletter Review." }, { status: 409 });
    const p = NextRoundSchema.safeParse(body);
    if (!p.success) return NextResponse.json({ error: "Bad request." }, { status: 400 });

    // Anything filed this round, plus anything outstanding from an earlier
    // one: a round holding only carried-over items still has work to settle.
    const currentCount = await db.pageComment.count({
      where: { reviewId: id, OR: [{ round: review.round }, { status: "open" }] },
    });
    if (currentCount === 0) {
      return NextResponse.json(
        { error: `Round ${review.round} has no feedback yet.` },
        { status: 409 },
      );
    }

    const advanced = await prisma.$transaction(async (tx) => {
      const content = await tx.pageReview.findUnique({ where: { id, round: review.round }, select: { kind: true, pastedHtml: true } });
      if (!content) return false;
      const updated = await tx.pageReview.updateMany({
        where: { id, round: review.round }, data: { round: { increment: 1 }, status: "open" },
      });
      if (!updated.count) return false;
      if (content.kind === "paste" && content.pastedHtml) {
        await tx.pageReviewVersion.upsert({
          where: { reviewId_round: { reviewId: id, round: review.round } },
          create: { reviewId: id, round: review.round, html: content.pastedHtml }, update: {},
        });
      }
      // Every open item, not just ones raised in this round: a comment
      // carried back from an earlier round is outstanding work too, and
      // leaving it open would carry it forward for ever.
      await tx.pageComment.updateMany({
        where: { reviewId: id, status: "open" },
        data: { status: "resolved" },
      });
      return true;
    });
    if (!advanced) return NextResponse.json({ error: "The review changed. Reload before starting another round." }, { status: 409 });
    return NextResponse.json({ ok: true, ...(await load(id, db)) });
  }

  // ── export the brief ─────────────────────────────────────────
  if (action === "export") {
    if (!isAdmin) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    const comments = await db.pageComment.findMany({
      where: { reviewId: id },
      orderBy: { createdAt: "asc" },
      take: PAGE_REVIEW_COMMENT_LIMIT,
    });
    const brief = buildBrief({
      url: review.url, title: review.title, round: review.round, teamRound: visibleTeamRound(review), comments,
    });
    await db.pageReview.update({
      where: { id },
      data: { status: "exported" },
    });
    return NextResponse.json({ ok: true, brief, ...(await load(id, db)) });
  }

  return NextResponse.json({ error: "Unknown action." }, { status: 400 });
}

export async function DELETE(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const session = await requireRole("admin").catch(() => null);
  if (!session) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const actorId = (session.user as { id?: string }).id;
  if (!actorId) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const { id } = await ctx.params;
  if (id === REPORT_ID) return NextResponse.json({ error: "The event report cannot be deleted here." }, { status: 409 });
  const review = await prisma.pageReview.findUnique({
    where: { id },
    select: {
      id: true,
      title: true,
      url: true,
      _count: { select: { comments: true } },
    },
  });
  if (!review) return NextResponse.json({ error: "No such review." }, { status: 404 });

  await reportTransaction(async tx => {
    const history = await tx.pageComment.findMany({ where: { reviewId: review.id } });
    const actor = { id: actorId, name: session.user?.name ?? 'Administrator', verified: true };
    await captureReviewFeedback(tx, review.id, history, "baseline", actor);
    await captureReviewFeedback(tx, review.id, history, "deleted", actor);
    await tx.auditLog.create({ data: { actorId, action: "pageReview.delete", targetType: "pageReview", targetId: review.id,
      detail: JSON.stringify({ title: review.title, url: review.url, commentCount: review._count.comments }) } });
    await tx.pageReview.delete({ where: { id: review.id } });
  });

  return NextResponse.json({ ok: true });
}

function touch(id: string, db: Prisma.TransactionClient) {
  return db.pageReview.update({ where: { id }, data: { updatedAt: new Date() } });
}

async function load(id: string, db: Prisma.TransactionClient) {
  const review = await db.pageReview.findUnique({
    where: { id },
    include: {
      comments: {
        orderBy: { createdAt: "asc" },
        take: PAGE_REVIEW_COMMENT_LIMIT,
      },
    },
  });
  return { review };
}
