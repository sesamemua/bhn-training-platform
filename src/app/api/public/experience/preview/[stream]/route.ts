import { isStream } from "@/lib/experience/applications";
import { intake } from "@/lib/experience/intake";
import { within } from "@/lib/experience/rounds";

export const dynamic = "force-dynamic";

export async function GET(_request: Request, ctx: { params: Promise<{ stream: string }> }) {
  const { stream } = await ctx.params;
  if (!isStream(stream)) return new Response(null, { status: 404 });
  const { schedule, unavailable } = await intake(stream);
  const headers = { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex" };
  if (unavailable) return Response.json({ active: false }, { status: 503, headers });
  return Response.json(
    { round: schedule?.round ?? null, active: !!schedule && within(schedule, Date.now()) },
    { headers },
  );
}
