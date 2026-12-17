import { notFound } from "next/navigation";
import { Logo } from "@/components/ui/Logo";
import { ApplicantPreview } from "@/components/experience/ApplicantPreview";
import { isStream, titles } from "@/lib/experience/applications";

export const metadata = {
  title: "EXPERIENCE application preview",
  robots: { index: false, follow: false },
};

export default async function ExperiencePreviewPage({ params }: { params: Promise<{ stream: string }> }) {
  const { stream } = await params;
  if (!isStream(stream)) notFound();
  return (
    <main className="flat-ui mx-auto min-h-screen w-full max-w-6xl px-5 py-8 text-fg sm:px-10">
      <Logo />
      <p className="mb-1 mt-8 text-sm font-semibold text-brand-700">EXPERIENCE · Applicant preview</p>
      <h1 className="mb-4 text-3xl font-bold">{titles[stream]}</h1>
      <p className="mb-6 bg-elevated px-4 py-3 text-sm">
        Test only. Use fictional details. Nothing is sent or uploaded. Refreshing clears this preview.
      </p>
      <ApplicantPreview key={stream} stream={stream} />
    </main>
  );
}
