import Link from "next/link";
import { redirect } from "next/navigation";
import { deniedRedirect } from "@/lib/auth";
import { actor } from "@/lib/experience/access";
import { restrictedStaff } from "@/lib/experience/attestation";
import { RestrictedDownload } from "@/components/experience/Attestation";
import { adminPath, isStream, titles, type Answers } from "@/lib/experience/applications";
import { initialFilters, reviewAccess } from "@/lib/experience/queue";
import { applicationsPage, pipeline } from "@/lib/experience/review-store";
import { AdminDashboard } from "@/components/experience/AdminDashboard";
import { prisma } from "@/lib/prisma";
import { Calendar, FlaskConical } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Textarea } from "@/components/ui/Field";
import { ApplicationSummary } from "@/components/experience/ApplicationSummary";
import { completeExperienceReview, loadExperiencePage } from "./actions";

export const dynamic = "force-dynamic";

export default async function ExperienceQueue({ searchParams }: { searchParams: Promise<{ id?: string }> }) {
  const user = await actor();
  if (!user?.admin) redirect(await deniedRedirect(adminPath));
  const query = await searchParams;
  if (query.id) {
    const item = await prisma.experienceApplication.findFirst({
      where: { id: query.id, submittedAt: { not: null } },
      include: { files: { select: { slot: true, name: true } }, signoffs: { orderBy: { signedAt: "asc" } } },
    });
    if (!item || !isStream(item.stream)) redirect(adminPath);
    const access = reviewAccess(item, user);
    const restricted =
      restrictedStaff(user) &&
      access !== "conflict" &&
      item.stream !== "mobility" &&
      (await prisma.experienceAttestation.findFirst({
        where: { applicationId: item.id, revision: item.revision },
        select: { revision: true },
      }));
    return (
      <main className="mx-auto max-w-3xl space-y-5 p-5">
        <Link className="text-brand-700 underline" href={adminPath}>
          All applications
        </Link>
        <h1 className="text-2xl font-semibold">
          {titles[item.stream]} · {item.cycle}
        </h1>
        <ApplicationSummary
          stream={item.stream}
          id={item.id}
          files={item.files}
          answers={item.answers as Answers}
        />
        {restricted && <RestrictedDownload stream={item.stream} access={{ staffApplication: item.id }} />}
        <section className="space-y-3 [overflow-wrap:anywhere]">
          <h2 className="text-lg font-semibold">Signature evidence · Revision {item.revision}</h2>
          {item.signoffs
            .filter((row) => row.revision === item.revision && row.signedAt)
            .map((row) => (
              <details key={row.id}>
                <summary className="cursor-pointer text-sm">
                  <strong>
                    {row.role}: {row.signedName}
                  </strong>{" "}
                  · {row.email} · {row.signedAt?.toISOString()}
                </summary>
                <p className="my-2 text-sm whitespace-pre-line">{row.declaration}</p>
                <p className="text-xs">Private mailbox link + one-time code · SHA-256 {row.digest}</p>
              </details>
            ))}
        </section>
        {item.reviewedAt ? (
          <section>
            <h2 className="font-semibold">Internal review</h2>
            <p className="whitespace-pre-line [overflow-wrap:anywhere]">{item.reviewNote}</p>
          </section>
        ) : access === "conflict" ? (
          <p>You cannot review a submission you signed.</p>
        ) : access === "unavailable" ? (
          <p>This application is assigned to another reviewer.</p>
        ) : access === "available" ? (
          <form action={completeExperienceReview}>
            <input type="hidden" name="id" value={item.id} />
            <Button name="action" value="claim">
              Claim review
            </Button>
          </form>
        ) : (
          <form className="space-y-3" action={completeExperienceReview}>
            <input type="hidden" name="id" value={item.id} />
            <label className="block" htmlFor="note">
              Internal assessment
            </label>
            <Textarea name="note" id="note" required maxLength={4000} />
            <div className="flex flex-wrap gap-2">
              <Button name="action" value="complete">
                Mark reviewed
              </Button>
              <Button name="action" value="release" variant="outline" formNoValidate>
                Release to queue
              </Button>
            </div>
          </form>
        )}
      </main>
    );
  }
  const [pipelines, initial] = await Promise.all([pipeline(user), applicationsPage(user, initialFilters)]);
  return (
    <main className="mx-auto w-full max-w-6xl space-y-6 p-4 sm:p-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-semibold text-brand-700">EXPERIENCE</p>
          <h1 className="text-2xl font-bold">Application dashboard</h1>
        </div>
        <div className="flex flex-wrap items-center gap-4 text-sm font-medium">
          <Link
            href="/admin/workspace/knowledge-exchange/intake"
            className="inline-flex items-center gap-2 text-brand-700"
          >
            <Calendar size={16} />
            Intake windows
          </Link>
          <Link
            href="/admin/workspace/knowledge-exchange/test"
            className="inline-flex items-center gap-2 rounded-full bg-brand-600 px-4 py-2 text-white"
          >
            <FlaskConical size={16} />
            Test applications
          </Link>
        </div>
      </header>
      <AdminDashboard pipelines={pipelines} initial={initial} loadAction={loadExperiencePage} />
    </main>
  );
}
