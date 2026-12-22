import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { Logo } from "@/components/ui/Logo";
import Image from "next/image";
import { LOGO_WHITE } from "@/components/forms/SiteChrome";
import { ExperienceForm } from "@/components/experience/ExperienceForm";
import { RestrictedDownload } from "@/components/experience/Attestation";
import { vaultReady, uploadScope } from "@/lib/experience/attestation";
import { ApplicationSummary } from "@/components/experience/ApplicationSummary";
import { mailbox, mailboxCookie, ownerKey, AccessError } from "@/lib/experience/mailbox";
import { signingView } from "@/lib/experience/signing";
import { MailboxActions } from "@/components/experience/MailboxActions";
import { isStream, titles, type Answers } from "@/lib/experience/applications";
import { intake, testerCookie } from "@/lib/experience/intake";
import { displayDate } from "@/lib/experience/rounds";
import { draftDeadline, draftExpired, draftInstructions } from "@/lib/experience/draft-policy";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export default async function ExperienceApplyPage({ params }: { params: Promise<{ stream: string }> }) {
  const { stream } = await params;
  if (!isStream(stream)) notFound();
  const gate = await intake(stream);
  // A closed page reads no cookies, so it stays static and cacheable.
  const jar = gate.open ? await cookies() : null;
  // While staff testing is on, the form shows only to browsers that came through the hidden test link,
  // and to signers who already hold a private session (supervisors arrive by emailed link).
  const allowed = gate.listed || (gate.open && !!(jar?.has(testerCookie) || jar?.has(mailboxCookie(stream))));
  const session = allowed ? jar?.get(mailboxCookie(stream))?.value : undefined;
  const pass = allowed ? await mailbox(stream, session) : null;
  const user =
    pass?.scope === "applicant"
      ? { id: ownerKey(stream, gate.cycle, pass.email), name: pass.name, email: pass.email }
      : null;
  const application = user
    ? await prisma.experienceApplication.findUnique({
        where: { userId_stream_cycle: { userId: user.id, stream, cycle: gate.cycle } },
        select: {
          id: true,
          revision: true,
          answers: true,
          status: true,
          submittedAt: true,
          draftExpiresAt: true,
          attestation: { select: { revision: true } },
          files: { select: { slot: true, name: true } },
        },
      })
    : null;
  if (application && draftExpired(application)) {
    return (
      <main className="flat-ui mx-auto max-w-xl p-8">
        This draft has expired. Request a new private link.
      </main>
    );
  }
  const expires = application?.draftExpiresAt?.toISOString();
  const hasAttestation =
    !!application?.attestation && application.revision === application.attestation.revision;
  const protectedScope = stream !== "mobility" && user && pass && vaultReady() ? uploadScope(pass.id) : "";
  const download =
    hasAttestation && protectedScope && application ? (
      <RestrictedDownload
        stream={stream}
        access={{ scope: protectedScope, revision: application.revision }}
      />
    ) : null;
  if (pass && session && (!user || application?.status === "signing")) {
    const view = await signingView(stream, session).catch((err) => {
      if (err instanceof AccessError) return null;
      throw err;
    });
    if (!view)
      return (
        <main className="flat-ui mx-auto max-w-xl p-8">
          This signing request is expired, completed or no longer current.
        </main>
      );
    const { full, placement, ...details } = view;
    return (
      <main className="flat-ui mx-auto max-w-3xl space-y-6 px-5 py-8 text-fg">
        <ApplicationBrand stream={stream} />
        <h1 className="text-2xl font-bold">{titles[stream]}</h1>
        {full && expires && <p className="text-sm font-medium">{draftDeadline(expires)}</p>}
        {full ? (
          <ApplicationSummary {...full} stream={stream} />
        ) : (
          <dl className="space-y-3 [overflow-wrap:anywhere]">
            {placement.map(([label, value]) => (
              <div key={label}>
                <dt className="font-semibold">{label}</dt>
                <dd className="whitespace-pre-line">{value}</dd>
              </div>
            ))}
          </dl>
        )}
        {full && download}
        <MailboxActions stream={stream} details={details} />
      </main>
    );
  }
  return (
    <main className="flat-ui mx-auto min-h-screen w-full max-w-6xl px-5 py-8 text-fg sm:px-10">
      <ApplicationBrand stream={stream} />
      <p className="mb-1 mt-10 text-sm font-semibold text-brand-700">EXPERIENCE</p>
      <h1 className="mb-6 text-3xl font-bold">{titles[stream]}</h1>
      {gate.schedule && allowed && (
        <p className="mb-4 text-sm font-medium">
          Round {gate.schedule.round} · {displayDate(gate.schedule.startsAt)} to{" "}
          {displayDate(gate.schedule.endsAt)}
        </p>
      )}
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
          {download}
        </>
      ) : !allowed ? (
        <>
          <h2 className="text-lg font-semibold">Applications are closed</h2>
          <a href="https://biohubnet.ca/experience/" className="mt-4 inline-block text-brand-700 underline">
            EXPERIENCE program information
          </a>
        </>
      ) : !user ? (
        <>
          <p className="mb-4 max-w-2xl text-sm">{draftInstructions(stream)}</p>
          <MailboxActions stream={stream} />
        </>
      ) : (
        <ExperienceForm
          applicationId={application?.id}
          stream={stream}
          cycle={gate.cycle}
          expansion={gate.expansion}
          revision={application?.revision ?? 0}
          draftExpiresAt={expires}
          initial={
            (application?.answers as Answers | undefined) ?? { name: user.name ?? "", email: user.email }
          }
          protectedScope={protectedScope}
          hasAttestation={hasAttestation}
          files={application?.files ?? []}
        />
      )}
    </main>
  );
}

function ApplicationBrand({ stream }: { stream: string }) {
  return stream === "short-term"
    // Public forms are always dark, so the official white lockup sits straight on the page.
    ? <Image src={LOGO_WHITE.src} alt="BioHubNet" width={LOGO_WHITE.width} height={LOGO_WHITE.height}
        className="h-auto w-56 max-w-full" priority unoptimized />
    : <Logo />;
}
