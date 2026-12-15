import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { intakeCloseKey, parseIntakeClose } from "./intake-close";
import { LIFT_WINDOW } from "./lift-prescreen";

export async function liftWindow(db: Pick<Prisma.TransactionClient, "equipDeadline" | "platformSetting"> = prisma) {
  const [windows, stop] = await Promise.all([
    db.equipDeadline.findMany({
      where: { stream: "venture_lift", cycleLabel: LIFT_WINDOW },
      select: { id: true, deadlineAt: true, status: true, closedAt: true }, take: 2,
    }),
    db.platformSetting.findUnique({ where: { key: intakeCloseKey("venture_lift") }, select: { value: true } }),
  ]);
  const close = parseIntakeClose(stop?.value);
  if (windows.length !== 1 || (stop && !close)) return null;
  const [row] = windows;
  if (row.closedAt || !["open", "extended"].includes(row.status)) return null;
  return { id: row.id, until: close && close.closesAt < row.deadlineAt ? close.closesAt : row.deadlineAt };
}

export function acceptingLift(window: Awaited<ReturnType<typeof liftWindow>>, now: Date) {
  return !!window && now.getTime() < window.until.getTime();
}
