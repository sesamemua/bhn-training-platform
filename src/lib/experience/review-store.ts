import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { streams, isStream, type Answers } from "./applications";
import { intake } from "./intake";
import { cycleName } from "./rounds";
import {
  emptyCounts,
  queueRow,
  pageSize,
  reviewAccess,
  queueStages,
  encodeReview,
  parseReview,
  type Stage,
  type Pipeline,
  type QueuePage,
} from "./queue";

const query = z.object({
  stream: z.union([z.enum(streams), z.literal("")]),
  stage: z.union([z.enum(Object.keys(queueStages) as Stage[]), z.literal("")]),
  page: z.number().int().min(0).max(100000),
  search: z.string().trim().max(120),
});
type Reviewer = { id: string; email: string; admin: boolean };

export async function pipeline(user: Reviewer): Promise<Pipeline[]> {
  if (!user.admin) throw new Error("Forbidden");
  const groups = await prisma.experienceApplication.groupBy({
    by: ["stream", "status"],
    where: {
      OR: [
        {
          submittedAt: null,
          status: { in: ["draft", "signing"] },
          OR: [{ draftExpiresAt: null }, { draftExpiresAt: { gt: new Date() } }],
        },
        { submittedAt: { not: null }, status: { in: Object.keys(queueStages) } },
      ],
    },
    _count: { _all: true },
  });
  return Promise.all(
    streams.map(async (stream) => {
      const { listed: open, cycle } = await intake(stream);
      const counts = emptyCounts();
      for (const g of groups)
        if (g.stream === stream && Object.hasOwn(counts, g.status))
          counts[g.status as keyof typeof counts] = g._count._all;
      return { stream, open, cycle: cycleName(cycle), counts };
    }),
  );
}

// Drafts sit outside the review queue, last change first, as on VentureConnect (R, 2026-12-18).
// ponytail: newest 200 only; page it if drafts ever pile up past that.
export async function draftList(user: Reviewer) {
  if (!user.admin) throw new Error("Forbidden");
  const rows = await prisma.experienceApplication.findMany({
    where: {
      submittedAt: null,
      status: { in: ["draft", "signing"] },
      OR: [{ draftExpiresAt: null }, { draftExpiresAt: { gt: new Date() } }],
    },
    orderBy: { updatedAt: "desc" },
    take: 200,
    select: {
      id: true,
      stream: true,
      status: true,
      revision: true,
      answers: true,
      createdAt: true,
      updatedAt: true,
      draftExpiresAt: true,
      signoffs: { select: { revision: true, signedAt: true } },
    },
  });
  return rows.flatMap((r) => {
    if (!isStream(r.stream)) return [];
    const a = r.answers as Answers;
    const current = r.signoffs.filter((x) => x.revision === r.revision);
    return [
      {
        id: r.id,
        stream: r.stream,
        name: a.name || "—",
        email: a.email || "",
        signing: r.status === "signing",
        signed: current.filter((x) => x.signedAt).length,
        signers: r.stream === "mobility" ? 1 : 3,
        createdAt: r.createdAt,
        updatedAt: r.updatedAt,
        expiresAt: r.draftExpiresAt,
      },
    ];
  });
}

export async function applicationsPage(user: Reviewer, filters: unknown): Promise<QueuePage> {
  if (!user.admin) throw new Error("Forbidden");
  const { stream, stage, page, search } = query.parse(filters);
  const where = {
    stream: stream || { in: [...streams] },
    status: stage || { in: Object.keys(queueStages) },
    submittedAt: { not: null },
    ...(search && {
      OR: ["name", "home", "site"].map((field) => ({
        answers: { path: [field], string_contains: search, mode: "insensitive" as const },
      })),
    }),
  };
  const [total, records] = await prisma.$transaction([
    prisma.experienceApplication.count({ where }),
    prisma.experienceApplication.findMany({
      where,
      orderBy: [{ submittedAt: "desc" }, { id: "asc" }],
      take: pageSize,
      skip: pageSize * page,
      select: {
        id: true,
        stream: true,
        cycle: true,
        status: true,
        submittedAt: true,
        answers: true,
        reviewedBy: true,
        reviewNote: true,
      },
    }),
  ]);
  return {
    total,
    rows: records.flatMap((r) =>
      isStream(r.stream) && r.submittedAt
        ? [
            queueRow(
              r.id,
              r.stream,
              r.cycle,
              r.status as Stage,
              r.submittedAt,
              r.answers as Answers,
              r.reviewedBy === user.id,
              !!parseReview(r.reviewNote).test,
            ),
          ]
        : [],
    ),
  };
}

// Allow one owner at a time. Recheck both status and ownership on write to handle racing reviewers.
export async function recordReview(user: Reviewer, form: FormData) {
  if (!user.admin) throw new Error("Forbidden");
  const id = String(form.get("id"));
  const op = z.enum(["claim", "release", "save", "complete", "test", "real"]).parse(form.get("action"));
  if (op === "test" || op === "real") return markTest(user, id, op === "test");
  const assessment = String(form.get("note") ?? "").trim();
  if (assessment.length > 4000 || (op === "complete" && !assessment))
    throw new Error("Enter a review note of up to 4,000 characters.");
  const notes = z
    .array(z.object({ field: z.string().max(80), text: z.string().trim().min(1).max(1000) }))
    .max(40)
    .parse(JSON.parse(String(form.get("notes") || "[]")));
  await prisma.$transaction(async (tx) => {
    const where = {
      id,
      submittedAt: { not: null },
      status: op === "claim" ? "submitted" : "under_review",
      reviewedBy: op === "claim" ? null : user.id,
    };
    const item = await tx.experienceApplication.findFirst({
      where,
      select: { userId: true, reviewedBy: true, status: true, answers: true, reviewNote: true },
    });
    if (!item || reviewAccess(item, user) !== (op === "claim" ? "available" : "mine"))
      throw new Error("Review unavailable.");
    const note = encodeReview({ assessment, notes, test: parseReview(item.reviewNote).test });
    const result = await tx.experienceApplication.updateMany({
      where,
      data:
        op === "claim"
          ? { status: "under_review", reviewedBy: user.id }
          : op === "release"
            ? { status: "submitted", reviewedBy: null }
            : op === "save"
              ? { reviewNote: note }
              : { status: "reviewed", reviewNote: note, reviewedAt: new Date() },
    });
    if (result.count !== 1) throw new Error("Review unavailable. Reload the application.");
    await tx.auditLog.create({
      data: {
        actorId: user.id,
        action: "experience.review." + op,
        targetType: "ExperienceApplication",
        targetId: id,
        detail: JSON.stringify({ previous: item.status }),
      },
    });
  });
}

// Any staff member may flag a submitted application as a test, their own included (it is not a review).
async function markTest(user: Reviewer, id: string, test: boolean) {
  await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "ExperienceApplication" WHERE "id"=${id} FOR UPDATE`;
    const item = await tx.experienceApplication.findFirst({
      where: { id, submittedAt: { not: null } },
      select: { reviewNote: true },
    });
    if (!item) throw new Error("Application unavailable.");
    await tx.experienceApplication.update({
      where: { id },
      data: { reviewNote: encodeReview({ ...parseReview(item.reviewNote), test }) },
    });
    await tx.auditLog.create({
      data: {
        actorId: user.id,
        action: "experience.review." + (test ? "test" : "real"),
        targetType: "ExperienceApplication",
        targetId: id,
        detail: "{}",
      },
    });
  });
}
