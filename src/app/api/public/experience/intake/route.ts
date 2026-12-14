import { publicStatus } from "@/lib/experience/intake";

export const dynamic = "force-dynamic";

export async function GET() {
  const headers = { "Cache-Control": "no-store", "Access-Control-Allow-Origin": "*" };
  try {
    return Response.json(await publicStatus(), { headers });
  } catch {
    return Response.json({ error: "Intake status unavailable." }, { status: 503, headers });
  }
}
