import Link from "next/link";
import { redirect } from "next/navigation";
import { deniedRedirect } from "@/lib/auth";
import { actor } from "@/lib/experience/access";
import { restrictedStaff } from "@/lib/experience/attestation";
import { RestrictedDownload } from "@/components/experience/Attestation";
import { adminPath, isStream, type Answers } from "@/lib/experience/applications";
import { initialFilters, parseReview, queueStages, reviewAccess, type Stage } from "@/lib/experience/queue";
import { applicationsPage, pipeline } from "@/lib/experience/review-store";
import { AdminDashboard } from "@/components/experience/AdminDashboard";
import { prisma } from "@/lib/prisma";
import { Calendar, FlaskConical } from "lucide-react";
import { ReviewSheet } from "@/components/experience/ReviewSheet";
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
    const current = item.signoffs.filter((row) => row.revision === item.revision && row.signedAt);
    const stage = item.status as Stage;
    return (
      <main className="flat-ui mx-auto max-w-6xl space-y-4 p-4 sm:p-5">
        <Link className="text-sm text-brand-700 underline" href={adminPath}>
          All applications
        </Link>
        <ReviewSheet
          id={item.id}
          stream={item.stream}
          cycle={item.cycle}
          stage={stage in queueStages ? stage : "submitted"}
          access={access}
          answers={item.answers as Answers}
          files={item.files}
          submittedAt={item.submittedAt!.toISOString()}
          signed={(item.stream === "mobility" ? ["applicant"] : ["applicant", "home", "host"]).map((role) => {
            const row = current.find((r) => r.role === role);
            return {
              role:
                role === "applicant" ? "Applicant" : role === "home" ? "Home supervisor" : "Host supervisor",
              at: row?.signedAt?.toISOString() ?? null,
            };
          })}
          review={parseReview(item.reviewNote)}
          action={completeExperienceReview}
        >
          {restricted && <RestrictedDownload stream={item.stream} access={{ staffApplication: item.id }} />}
          <section className="space-y-2 border-t border-line pt-4">
            <h2 className="text-sm font-bold">Signature evidence · Revision {item.revision}</h2>
            {current.map((row) => (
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
        </ReviewSheet>
      </main>
    );
  }
  const [pipelines, initial] = await Promise.all([pipeline(user), applicationsPage(user, initialFilters)]);
  return (
    <main className="flat-ui mx-auto w-full max-w-6xl space-y-6 p-4 sm:p-6">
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
            Application rounds
          </Link>
          <Link
            href="/admin/workspace/knowledge-exchange/test"
            className="inline-flex items-center gap-2 bg-brand-600 px-4 py-2 text-white"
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
