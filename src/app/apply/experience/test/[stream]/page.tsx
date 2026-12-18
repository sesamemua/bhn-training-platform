import { notFound, permanentRedirect } from "next/navigation";
import { isStream, pathFor } from "@/lib/experience/applications";

// The old hidden test entrance on biohubnet.ca now opens the real application (R, 2026-12-18):
// staff mark a submitted application as a test on the dashboard instead.
export default async function OldTestEntrance({ params }: { params: Promise<{ stream: string }> }) {
  const { stream } = await params;
  if (!isStream(stream)) notFound();
  permanentRedirect(pathFor(stream));
}
