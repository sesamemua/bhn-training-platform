import Link from "next/link";
import { notFound } from "next/navigation";
import { Logo } from "@/components/ui/Logo";
import { ExperienceForm } from "@/components/experience/ExperienceForm";
import { ApplicationSummary } from "@/components/experience/ApplicationSummary";
import { actor } from "@/lib/experience/access";
import { isStream, pathFor, titles, type Answers } from "@/lib/experience/applications";
import { intake } from "@/lib/experience/intake";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export default async function ExperienceApplyPage({ params }: { params: Promise<{ stream: string }> }) {
  const { stream } = await params;
  if (!isStream(stream)) notFound();
  const gate = await intake(stream);
  const user = gate.cycle ? await actor() : null;
  const application = user
    ? await prisma.experienceApplication.findUnique({
        where: { userId_stream_cycle: { userId: user.id, stream, cycle: gate.cycle } },
        select: {
          id: true,
          revision: true,
          answers: true,
          submittedAt: true,
          files: { select: { slot: true, name: true } },
        },
      })
    : null;
  return (
    <main className="mx-auto min-h-screen w-full max-w-4xl px-5 py-8 text-fg sm:px-10">
      <Logo />
      <p className="mb-1 mt-10 text-sm font-semibold text-brand-700">EXPERIENCE</p>
      <h1 className="mb-6 text-3xl font-bold">{titles[stream]}</h1>
      {application?.submittedAt ? (
        <>
          <p className="mb-6 font-medium">
            Submitted {application.submittedAt.toLocaleDateString("en-CA", { timeZone: "America/Toronto" })}
          </p>
          <ApplicationSummary
            id={application.id}
            stream={stream}
            answers={application.answers as Answers}
            files={application.files}
          />
        </>
      ) : !gate.open ? (
        <>
          <h2 className="text-lg font-semibold">Applications are closed</h2>
          <a href="https://biohubnet.ca/experience/" className="mt-4 inline-block text-brand-700 underline">
            EXPERIENCE program information
          </a>
        </>
      ) : !user ? (
        <Link
          className="inline-block rounded-lg bg-brand-600 px-5 py-3 font-semibold text-white"
          href={"/login?callbackUrl=" + encodeURIComponent(pathFor(stream))}
        >
          Sign in to start or resume
        </Link>
      ) : (
        <ExperienceForm
          stream={stream}
          cycle={gate.cycle}
          expansion={gate.expansion}
          revision={application?.revision ?? 0}
          initial={
            (application?.answers as Answers | undefined) ?? { name: user.name ?? "", email: user.email }
          }
          files={application?.files ?? []}
        />
      )}
    </main>
  );
}
