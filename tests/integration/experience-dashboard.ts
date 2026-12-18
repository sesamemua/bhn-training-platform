import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { applicationsPage, pipeline, recordReview } from "@/lib/experience/review-store";
import { initialFilters, pageSize } from "@/lib/experience/queue";
import { publicStatus } from "@/lib/experience/intake";
import { removeApplication } from "@/lib/experience/retention";

test("EXPERIENCE dashboard: submitted only, paginated, one independent reviewer and auditable transitions", async () => {
  assert.match(
    process.env.DATABASE_URL ?? "",
    /^postgresql:\/\/\w+@localhost:59438\/exp_baseline\?host=\/tmp\/bhn-exp-test\.[a-zA-Z0-9]+$/,
  );
  assert.equal(process.env.DIRECT_URL, process.env.DATABASE_URL);
  delete process.env.BHN_EXPERIENCE_WINDOWS;
  const run = randomUUID();
  const users = await Promise.all(
    ["one", "two"].map(async (label) => {
      const u = await prisma.user.create({
        data: { role: "admin", email: label + run + "@example.org" },
        select: { id: true, email: true },
      });
      return { ...u, admin: true };
    }),
  );
  const [one, two] = users;
  const trainee = { ...one, admin: false };
  const cycle = "new-test-" + run;
  const form = (id: string, action: string, note = "") => {
    const f = new FormData();
    f.set("id", id);
    f.set("action", action);
    f.set("note", note);
    return f;
  };
  try {
    const before = await pipeline(one);
    await prisma.experienceApplication.createMany({
      data: Array.from({ length: pageSize + 3 }, (_, i) => ({
        userId: run + i,
        stream: "short-term",
        cycle,
        status: i === 0 ? "draft" : i === 1 ? "signing" : "submitted",
        submittedAt: i < 2 ? null : new Date(),
        answers: {
          name: run + " case " + i,
          home: "Sample Institute",
          hostEmail: two.email,
          email: one.email.toUpperCase(),
          travel: "Yes",
          Rail: "25.50",
          private: "do not show",
        },
      })),
    });
    const after = await pipeline(one);
    assert.equal(after[0].counts.submitted - before[0].counts.submitted, pageSize + 1);
    assert.equal(after[0].counts.draft - before[0].counts.draft, 1);
    assert.equal(after[0].counts.signing - before[0].counts.signing, 1);
    assert.equal(
      after.some((w) => w.open),
      false,
    );
    const filters = { ...initialFilters, stream: "short-term", search: run.toUpperCase() };
    const page = await applicationsPage(one, filters);
    assert.equal(page.total, pageSize + 1);
    assert.equal(page.rows.length, pageSize);
    assert.equal((await applicationsPage(one, { ...filters, page: 1 })).rows.length, 1);
    assert.equal(page.rows[0].requested, 25.5);
    assert.doesNotMatch(JSON.stringify(page), /do not show|example.org/);
    await assert.rejects(pipeline(trainee), /Forbidden/);
    await assert.rejects(applicationsPage(trainee, filters), /Forbidden/);
    await assert.rejects(applicationsPage(one, { ...filters, stage: "draft" }));
    const { id } = page.rows[0];
    const draft = await prisma.experienceApplication.findFirstOrThrow({ where: { cycle, status: "draft" } });
    await assert.rejects(recordReview(one, form(draft.id, "claim")), /unavailable/);
    await assert.rejects(recordReview(trainee, form(id, "claim")), /Forbidden/);
    // Staff named in an application may still review it: every application is real (R, 2026-12-18).
    const attempts = await Promise.allSettled(users.map((user) => recordReview(user, form(id, "claim"))));
    assert.equal(attempts.filter((a) => a.status === "fulfilled").length, 1);
    const [owner, other] = attempts[0].status === "fulfilled" ? users : [two, one];
    await assert.rejects(recordReview(other, form(id, "complete", "competing review")), /unavailable/);
    await assert.rejects(recordReview(owner, form(id, "complete", "  ")), /review note/);
    await recordReview(owner, form(id, "release"));
    await recordReview(other, form(id, "claim"));
    await recordReview(other, form(id, "complete", "Internal assessment"));
    await assert.rejects(recordReview(other, form(id, "release")), /unavailable/);
    const reviewed = await applicationsPage(other, { ...filters, stage: "reviewed" });
    assert.equal(reviewed.total, 1);
    assert.equal(reviewed.rows[0].mine, true);
    assert.equal(await prisma.auditLog.count({ where: { targetId: id } }), 4);
    assert.ok(Object.values((await publicStatus()).streams).every((s) => !s.open));
    // Staff can delete any application, drafts and reviewed ones alike.
    for (const target of [draft.id, id]) {
      assert.ok(await prisma.$transaction((tx) => removeApplication(tx, target)));
      assert.equal(await prisma.experienceApplication.count({ where: { id: target } }), 0);
    }
    assert.equal(await prisma.$transaction((tx) => removeApplication(tx, id)), false);
  } finally {
    await prisma.experienceApplication.deleteMany({ where: { cycle } });
    await prisma.user.deleteMany({ where: { id: { in: users.map((u) => u.id) } } });
    await prisma.$disconnect();
  }
});
