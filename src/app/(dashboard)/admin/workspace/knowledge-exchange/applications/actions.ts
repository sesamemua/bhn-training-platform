"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { actor } from "@/lib/experience/access";
import { adminPath, isStream, streams } from "@/lib/experience/applications";
import { applicationsPage, recordReview } from "@/lib/experience/review-store";
import { deliveryReady, intake } from "@/lib/experience/intake";
import { roundSchema, ScheduleError, setRounds } from "@/lib/experience/rounds";
import { removeApplication } from "@/lib/experience/retention";

function refreshRounds() {
  revalidatePath(adminPath);
  revalidatePath("/admin/workspace/knowledge-exchange/intake");
  for (const stream of streams) revalidatePath("/apply/experience/" + stream);
}

export async function saveExperienceRounds(_: string, form: FormData) {
  const user = await actor();
  if (!user?.superadmin) return "Only a superadmin can change rounds.";
  const chosen = form.getAll("streams").map(String).filter(isStream);
  if (!chosen.length) return "Choose at least one application.";
  try {
    await prisma.$transaction(async (tx) => {
      for (const s of chosen) {
        const gate = await intake(s, tx);
        if (gate.unavailable || (!gate.schedule && gate.enabled))
          throw new ScheduleError(
            "A window is unavailable or still enabled. Check the schedule before editing.",
          );
      }
      await setRounds(tx, user, {
        streams: chosen,
        versions: Object.fromEntries(chosen.map((s) => [s, form.get("version-" + s) || null])),
        round: Number(form.get("round")),
        start: form.get("start"),
        end: form.get("end"),
        confirmNext: form.get("confirmNext") === "yes",
      });
    });
  } catch (error) {
    return error instanceof ScheduleError ? error.message : "Schedule not saved. Refresh and try again.";
  }
  refreshRounds();
  return "Schedule saved.";
}

export async function toggleExperienceIntake(form: FormData) {
  const user = await actor();
  const stream = String(form.get("stream"));
  if (!user?.superadmin || !isStream(stream)) throw new Error("Forbidden");
  await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT 1::int FROM pg_advisory_xact_lock(hashtextextended('experience.round.v1',0))`;
    const gate = await intake(stream, tx);
    const action = form.get("action");
    const enabled = action === "open";
    if (
      !gate.key ||
      gate.key !== form.get("key") ||
      (gate.schedule?.version ?? "") !== (form.get("version") ?? "") ||
      (!enabled && action !== "closed") ||
      gate.enabled === enabled ||
      (enabled &&
        (form.get("confirm") !== "yes" ||
          !deliveryReady() ||
          (gate.schedule ? Date.parse(gate.schedule.endsAt) <= Date.now() : !gate.ready)))
    ) {
      throw new Error("Intake is unavailable. Refresh to check the configured window.");
    }
    const value = gate.schedule
      ? JSON.stringify(
          roundSchema.parse({
            round: gate.schedule.round,
            startsAt: gate.schedule.startsAt,
            endsAt: gate.schedule.endsAt,
            enabled,
            ...(gate.schedule.testing && { testing: true }),
          }),
        )
      : enabled
        ? "open"
        : "closed";
    await tx.platformSetting.upsert({
      where: { key: gate.key },
      create: { key: gate.key, value },
      update: { value },
    });
    await tx.auditLog.create({
      data: {
        actorId: user.id,
        action: "experience.intake",
        targetType: "PlatformSetting",
        targetId: gate.key,
        detail: JSON.stringify({ stream, cycle: gate.cycle, action }),
      },
    });
  });
  refreshRounds();
}

/** Staff testing: open through the hidden test link only, while the public form stays closed. */
export async function toggleExperienceTesting(form: FormData) {
  const user = await actor();
  const stream = String(form.get("stream"));
  if (!user?.superadmin || !isStream(stream)) throw new Error("Forbidden");
  const testing = form.get("action") === "on";
  await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT 1::int FROM pg_advisory_xact_lock(hashtextextended('experience.round.v1',0))`;
    const gate = await intake(stream, tx);
    if (!gate.schedule || gate.schedule.version !== form.get("version") || gate.testing === testing)
      throw new Error("Intake is unavailable. Refresh to check the configured window.");
    const { round, startsAt, endsAt, enabled } = gate.schedule;
    const value = JSON.stringify(
      roundSchema.parse({ round, startsAt, endsAt, enabled, ...(testing && { testing: true }) }),
    );
    await tx.platformSetting.update({ where: { key: gate.key }, data: { value } });
    await tx.auditLog.create({
      data: {
        actorId: user.id,
        action: "experience.intake.testing",
        targetType: "PlatformSetting",
        targetId: gate.key,
        detail: JSON.stringify({ stream, cycle: gate.cycle, testing }),
      },
    });
  });
  refreshRounds();
}

export async function completeExperienceReview(form: FormData) {
  const user = await actor();
  if (!user?.admin) throw new Error("Forbidden");
  await recordReview(user, form);
  revalidatePath(adminPath);
}

export async function loadExperiencePage(filters: unknown) {
  const user = await actor();
  if (!user?.admin) throw new Error("Forbidden");
  return applicationsPage(user, filters);
}

// Any admin may delete any application, drafts included, as on VentureConnect (R, 2026-12-18).
export async function deleteExperienceApplication(id: string) {
  const user = await actor();
  if (!user?.admin) return "Only staff can delete applications.";
  if (typeof id !== "string" || !id || id.length > 64) return "Application not found.";
  const removed = await prisma.$transaction(async (tx) => {
    const gone = await removeApplication(tx, id);
    if (gone)
      await tx.auditLog.create({
        data: {
          actorId: user.id,
          action: "experience.application.delete",
          targetType: "ExperienceApplication",
          targetId: id,
          detail: JSON.stringify(gone),
        },
      });
    return gone;
  });
  if (!removed) return "Application not found. It may already be deleted.";
  revalidatePath(adminPath);
  return "";
}
