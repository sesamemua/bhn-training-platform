"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { actor } from "@/lib/experience/access";
import { adminPath, isStream } from "@/lib/experience/applications";
import { intake } from "@/lib/experience/intake";

export async function toggleExperienceIntake(form: FormData) {
  const user = await actor();
  const stream = String(form.get("stream"));
  if (!user?.superadmin || !isStream(stream)) throw new Error("Forbidden");
  const gate = await intake(stream);
  const value = form.get("action");
  if (
    !gate.ready ||
    gate.key !== form.get("key") ||
    (value !== "closed" && !(value === "open" && form.get("confirm") === "yes"))
  ) {
    throw new Error("Intake is unavailable. Refresh to check the configured window.");
  }
  await prisma.$transaction([
    prisma.platformSetting.upsert({
      where: { key: gate.key },
      create: { key: gate.key, value },
      update: { value },
    }),
    prisma.auditLog.create({
      data: {
        actorId: user.id,
        action: "experience.intake",
        targetType: "PlatformSetting",
        targetId: gate.key,
        detail: JSON.stringify({ stream, cycle: gate.cycle, value }),
      },
    }),
  ]);
  revalidatePath(adminPath);
}

export async function completeExperienceReview(form: FormData) {
  const user = await actor();
  if (!user?.admin) throw new Error("Forbidden");
  const note = String(form.get("note") ?? "").trim();
  if (!note || note.length > 4000) throw new Error("Enter a review note of up to 4,000 characters.");
  const result = await prisma.experienceApplication.updateMany({
    where: {
      id: String(form.get("id")),
      status: "submitted",
      submittedAt: { not: null },
      userId: { not: user.id },
    },
    data: { status: "reviewed", reviewNote: note, reviewedBy: user.id, reviewedAt: new Date() },
  });
  if (result.count !== 1) throw new Error("Review unavailable. Reload the application.");
  revalidatePath(adminPath);
}
