/**
 * Ice-fishing game on the staff home page — each staff member's own record.
 *
 *   GET  /api/ice-fishing   → { player, board, rank, now }
 *   POST /api/ice-fishing   body: { type: "catch", species } | { type: "ship" } | { type: "upgrade", kind }
 *
 * The browser plays the scene; this route owns the money. Every action goes
 * through the same reducer as the browser (src/lib/ice-fishing/game.ts), with
 * the server's clock and the stored row, so bucket space, snowmobile trips,
 * upgrade costs and the market price at sale are all decided here.
 * Game money only: User.credits is never read or written.
 */
import { NextResponse } from "next/server";
import { requireSession, isStaff } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { apply, catchCount, fromStored, parseAction, toStored } from "@/lib/ice-fishing/game";

export const dynamic = "force-dynamic";

async function staffId(): Promise<string | null> {
  const session = await requireSession().catch(() => null);
  const user = session?.user as { id?: string; role?: string } | undefined;
  return user?.id && isStaff(user.role ?? "") ? user.id : null;
}

const record = (userId: string) => prisma.iceFishingPlayer.upsert({ where: { userId }, create: { userId }, update: {} });

async function board(userId: string, earned: number) {
  const [rows, ahead] = await Promise.all([
    prisma.iceFishingPlayer.findMany({
      orderBy: { earnedCents: "desc" },
      take: 6,
      select: { userId: true, earnedCents: true, caught: true, user: { select: { preferredName: true, name: true } } },
    }),
    prisma.iceFishingPlayer.count({ where: { earnedCents: { gt: earned } } }),
  ]);
  return {
    rank: ahead + 1,
    board: rows.map((r) => ({
      name: r.user.preferredName || r.user.name || "Teammate",
      earned: r.earnedCents,
      catches: catchCount(fromStored({ ...emptyRow, caught: r.caught }).caught),
      you: r.userId === userId,
    })),
  };
}
const emptyRow = { balanceCents: 0, earnedCents: 0, bestHaulCents: 0, deliveries: 0, caught: {}, bucket: [], holes: 1, snowmobile: 1, shack: 1, tripUntil: null, lastCatchAt: null };

export async function GET() {
  const userId = await staffId();
  if (!userId) return NextResponse.json({ error: "Staff only" }, { status: 401 });
  const row = await record(userId);
  return NextResponse.json({ player: fromStored(row), ...(await board(userId, row.earnedCents)), now: Date.now() });
}

export async function POST(req: Request) {
  const userId = await staffId();
  if (!userId) return NextResponse.json({ error: "Staff only" }, { status: 401 });
  let body: unknown;
  try { body = await req.json(); } catch { return NextResponse.json({ error: "Invalid JSON" }, { status: 400 }); }
  const action = parseAction(body);
  if (!action) return NextResponse.json({ error: "Unknown action" }, { status: 400 });

  // Optimistic concurrency: two open tabs re-read and retry instead of overwriting each other.
  for (let attempt = 0; attempt < 3; attempt++) {
    const row = await record(userId);
    const now = Date.now();
    const result = apply(fromStored(row), action, now);
    if (!result.ok) return NextResponse.json({ error: result.reason, player: fromStored(row), now }, { status: 409 });
    const { count } = await prisma.iceFishingPlayer.updateMany({
      where: { id: row.id, version: row.version },
      data: { ...toStored(result.player), version: { increment: 1 } },
    });
    if (count === 1) {
      const extra = (action.type === "catch" && result.bail === undefined) || action.type === "lose_lure" ? {} : await board(userId, result.player.earned);
      return NextResponse.json({ player: result.player, sale: result.sale ?? null, bail: result.bail ?? null, grant: result.grant ?? null, ...extra, now });
    }
  }
  return NextResponse.json({ error: "Busy — try again." }, { status: 409 });
}
