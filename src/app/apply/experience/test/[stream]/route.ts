import { NextResponse } from "next/server";
import { isStream, pathFor } from "@/lib/experience/applications";
import { testerCookie } from "@/lib/experience/intake";

// The hidden test entrance on biohubnet.ca (Alt key). It marks this browser as a tester for a day,
// then opens the real application. While staff testing is on, that browser gets the form even though
// the public page reads closed; with testing off the cookie does nothing.
export async function GET(_req: Request, ctx: { params: Promise<{ stream: string }> }) {
  const { stream } = await ctx.params;
  if (!isStream(stream)) return new NextResponse(null, { status: 404 });
  // Relative Location: behind the proxy the request URL is the loopback address.
  const res = new NextResponse(null, {
    status: 307,
    headers: { Location: pathFor(stream), "Cache-Control": "no-store", "X-Robots-Tag": "noindex" },
  });
  res.cookies.set(testerCookie, "1", {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    path: "/",
    maxAge: 86400,
  });
  return res;
}
