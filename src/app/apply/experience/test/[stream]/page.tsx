import { notFound } from "next/navigation";
import { Logo } from "@/components/ui/Logo";
import { ApplicantPreview } from "@/components/experience/ApplicantPreview";
import { isStream, titles } from "@/lib/experience/applications";
import { intake } from "@/lib/experience/intake";
import { displayDate, within } from "@/lib/experience/rounds";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "EXPERIENCE test application",
  robots: { index: false, follow: false },
};

export default async function ExperiencePreviewPage({ params }: { params: Promise<{ stream: string }> }) {
  const { stream } = await params;
  if (!isStream(stream)) notFound();
  const { schedule, checkedAt: now } = await intake(stream);
  return (
    <main className="flat-ui mx-auto min-h-screen w-full max-w-6xl px-4 py-4 text-fg sm:px-10 sm:py-8">
      <Logo />
      <p className="mb-1 mt-4 text-sm font-semibold text-brand-700 sm:mt-8">
        EXPERIENCE · Test{schedule && " · Round " + schedule.round}
      </p>
      <h1 className="mb-3 text-2xl font-bold sm:text-3xl">{titles[stream]}</h1>
      {schedule && (
        <p className="mb-3 flex flex-wrap gap-x-6 text-sm font-semibold">
          <span>Opens {displayDate(schedule.startsAt)}</span>
          <span>Closes {displayDate(schedule.endsAt)}</span>
        </p>
      )}
      {schedule && within(schedule, now) ? (
        <>
          <p className="mb-3 bg-elevated px-3 py-2 text-sm">
            Test only. Only the listing link is sent for automatic capture. Test drafts reset on refresh.
          </p>
          <ApplicantPreview key={stream + schedule.round} stream={stream} round={schedule.round} />
        </>
      ) : (
        <p className="mt-5 font-medium">
          {schedule && now < Date.parse(schedule.startsAt)
            ? "This test round has not opened yet."
            : "Test applications are closed."}
        </p>
      )}
    </main>
  );
}
