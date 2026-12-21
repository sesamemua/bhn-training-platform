import { requireRole } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { outputPages, pageImage } from "@/lib/design-review/output";
import { changedAreas } from "@/lib/design-review/changed-areas";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const headers = { "Cache-Control": "private, no-store" };
  const fail = (status: number) => new Response(null, { status, headers });
  if (!await requireRole("instructor").catch(() => null)) return fail(403);
  const query = new URL(request.url).searchParams;
  const [from, to, page] = ["from", "to", "page"].map(key => Number(query.get(key)));
  if (![from,to,page].every(n => Number.isSafeInteger(n) && n > 0) || from >= to) return fail(400);
  const art = await prisma.designArtwork.findUnique({ where: { id: (await params).id },
    select: { id: true, pages: true, versions: true, round: true } });
  if (!art) return fail(404);
  const a = outputPages(art, from)?.[page-1], b = outputPages(art, to)?.[page-1];
  if (!a || !b) return fail(404);
  try {
    const areas = a.key === b.key ? [] : await changedAreas(await pageImage(a), await pageImage(b));
    return Response.json(areas, { headers });
  } catch { return fail(502); }
}
