import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { absolute } from "@/lib/notify/email";

export const dynamic = "force-dynamic";

// Like print-job links, enter outside the dashboard layout to preserve the
// destination through sign-in. Only the existing review page authorizes access.
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(id)) return new NextResponse("Not found", { status: 404 });
  const path = "/admin/equip/" + id;
  const destination = await getSession() ? path : "/login?callbackUrl=" + encodeURIComponent(path);
  const response = NextResponse.redirect(absolute(destination));
  response.headers.set("Cache-Control", "private, no-store");
  response.headers.set("Vary", "Cookie");
  response.headers.set("Referrer-Policy", "no-referrer");
  return response;
}
