import Link from "next/link";
import { redirect } from "next/navigation";
import { deniedRedirect } from "@/lib/auth";
import { actor } from "@/lib/experience/access";
import { restrictedStaff } from "@/lib/experience/attestation";
import { RestrictedDownload } from "@/components/experience/Attestation";
import { adminPath, isStream, titles, type Answers } from "@/lib/experience/applications";
import { initialFilters, parseReview, queueStages, reviewAccess, type Stage } from "@/lib/experience/queue";
import { applicationsPage, draftList, pipeline } from "@/lib/experience/review-store";
import { AdminDashboard } from "@/components/experience/AdminDashboard";
import { prisma } from "@/lib/prisma";
import { draftExpired } from "@/lib/experience/draft-policy";
import { Calendar, PencilLine } from "lucide-react";
import { ReviewSheet } from "@/components/experience/ReviewSheet";
import { completeExperienceReview, deleteExperienceApplication, loadExperiencePage } from "./actions";
import { ApplicationActions } from "@/components/experience/ApplicationActions";

export const dynamic = "force-dynamic";

export default async function ExperienceQueue({ searchParams }: { searchParams: Promise<{ id?: string }> }) {
  const user = await actor();
  if (!user?.admin) redirect(await deniedRedirect(adminPath));
  const query = await searchParams;
  if (query.id) {
    const item = await prisma.experienceApplication.findFirst({
      where: {
        id: query.id,
        OR: [{ submittedAt: { not: null } }, { submittedAt: null, status: { in: ["draft", "signing"] } }],
      },
      include: { files: { select: { slot: true, name: true } }, signoffs: { orderBy: { signedAt: "asc" } } },
    });
    if (!item || !isStream(item.stream) || draftExpired(item)) redirect(adminPath);
    const draft = item.submittedAt ? undefined : item.status === "signing" ? "Signing" : "Draft";
    const access = reviewAccess(item, user);
    const restricted =
      !draft &&
      restrictedStaff(user) &&
      item.stream !== "mobility" &&
      (await prisma.experienceAttestation.findFirst({
        where: { applicationId: item.id, revision: item.revision },
        select: { revision: true },
      }));
    const current = item.signoffs.filter((row) => row.revision === item.revision && row.signedAt);
    const stage = item.status as Stage;
    return (
      <main className="flat-ui mx-auto max-w-6xl space-y-4 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link className="text-sm text-brand-700 underline" href={adminPath}>
            All applications
          </Link>
          <ApplicationActions
            id={item.id}
            name={(item.answers as Answers).name || "this applicant"}
            deleteAction={deleteExperienceApplication}
            leave
          />
        </div>
        <ReviewSheet
          id={item.id}
          stream={item.stream}
          cycle={item.cycle}
          stage={stage in queueStages ? stage : "submitted"}
          access={access}
          answers={item.answers as Answers}
          files={item.files}
          submittedAt={(item.submittedAt ?? item.updatedAt).toISOString()}
          draft={draft}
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
                <p className="text-xs">Private mailbox link + typed name · SHA-256 {row.digest}</p>
              </details>
            ))}
          </section>
        </ReviewSheet>
      </main>
    );
  }
  const [pipelines, initial, drafts] = await Promise.all([
    pipeline(user),
    applicationsPage(user, initialFilters),
    draftList(user),
  ]);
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
            Intake windows
          </Link>
        </div>
      </header>
      <AdminDashboard
        pipelines={pipelines}
        initial={initial}
        loadAction={loadExperiencePage}
        deleteAction={deleteExperienceApplication}
      />
      <section className="space-y-3">
        <h2 className="flex items-center gap-2 text-lg font-bold">
          <PencilLine size={16} className="text-amber-600" aria-hidden />
          Drafts <span className="text-muted">({drafts.length})</span>
          <span className="bg-elevated px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-muted">
            Started, not submitted · last change first
          </span>
        </h2>
        <div className="divide-y divide-line border-y border-line">
          <div className="hidden grid-cols-[1fr_11rem] gap-3 bg-linear-to-r from-elevated to-transparent text-[10px] font-bold uppercase tracking-[0.22em] text-muted lg:grid">
            <div className="grid grid-cols-[1.3fr_1.25fr_1fr_1fr_1fr] gap-3 px-3 py-2">
              <span>Applicant</span>
              <span>Stream</span>
              <span>Last changed</span>
              <span>Removed</span>
              <span>Status</span>
            </div>
            <span className="px-3 py-2 text-right">Actions</span>
          </div>
          {drafts.map((d) => (
            <div
              key={d.id}
              className="grid grid-cols-1 items-center hover:bg-raised lg:grid-cols-[1fr_11rem] lg:gap-3"
            >
              <Link
                href={adminPath + "?id=" + encodeURIComponent(d.id)}
                className="grid grid-cols-2 items-center gap-2 px-3 py-3 text-sm [overflow-wrap:anywhere] lg:grid-cols-[1.3fr_1.25fr_1fr_1fr_1fr] lg:gap-3"
              >
                <span className="min-w-0">
                  <strong className="text-brand-700">{d.name}</strong>
                  <span className="block text-xs text-muted">{d.email}</span>
                </span>
                <span>{titles[d.stream]}</span>
                <span className="text-xs">
                  {day(d.updatedAt)}
                  <span className="block text-muted">Started {day(d.createdAt)}</span>
                </span>
                <span className="text-xs text-muted">{d.expiresAt ? day(d.expiresAt) : "Kept"}</span>
                <span>
                  <span className="bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-amber-900">
                    {d.signing ? "Signing " + d.signed + "/" + d.signers : "Draft"}
                  </span>
                </span>
              </Link>
              <span className="flex justify-end px-3 pb-3 lg:pb-0">
                <ApplicationActions id={d.id} name={d.name} deleteAction={deleteExperienceApplication} />
              </span>
            </div>
          ))}
          {!drafts.length && <p className="py-6 text-center text-sm text-muted">No drafts in progress.</p>}
        </div>
      </section>
    </main>
  );
}

const day = (d: Date) =>
  d.toLocaleDateString("en-CA", {
    timeZone: "America/Toronto",
    month: "short",
    day: "numeric",
    year: "numeric",
  });
