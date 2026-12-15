import { requireRole } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { designOutput, outputPages } from "@/lib/design-review/output";

export const runtime = "nodejs";
const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!await requireRole("instructor").catch(() => null)) return new Response(null, { status: 403, headers });
  const { id } = await params;
  const value = new URL(request.url).searchParams.get("round");
  if (!value || !/^[1-9]\d{0,8}$/.test(value)) return new Response(null, { status: 400, headers });
  const round = Number(value);
  const art = await prisma.designArtwork.findUnique({
    where: { id }, select: { id: true, title: true, pages: true, versions: true, round: true },
  });
  const pages = art && outputPages(art, round);
  if (!pages) return new Response(null, { status: 404, headers });

  try {
    const { bytes, kind } = await designOutput(id, round, pages);
    const title = art.title.replace(/[^a-zA-Z0-9_-]+/g, "-").slice(0, 90).replace(/^-+|-+$/g, "") || "Artwork";
    const name = `${title}-R${round}${kind === "proof" ? "-proof" : ""}.pdf`;
    return new Response(new Uint8Array(bytes), { headers: {
      ...headers, "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="${name}"`,
      "X-Review-Output": kind,
    } });
  } catch {
    return new Response(null, { status: 502, headers });
  }
}
