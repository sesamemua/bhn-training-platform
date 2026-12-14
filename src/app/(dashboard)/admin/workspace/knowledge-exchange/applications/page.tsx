import Link from "next/link";
import { redirect } from "next/navigation";
import { deniedRedirect } from "@/lib/auth";
import { actor } from "@/lib/experience/access";
import { adminPath, isStream, streams, titles, pathFor, type Answers } from "@/lib/experience/applications";
import { intake } from "@/lib/experience/intake";
import { prisma } from "@/lib/prisma";
import { PageHero } from "@/components/ui/PageHero";
import { Button } from "@/components/ui/Button";
import { Textarea } from "@/components/ui/Field";
import { ApplicationSummary } from "@/components/experience/ApplicationSummary";
import { completeExperienceReview, toggleExperienceIntake } from "./actions";

export const dynamic = "force-dynamic";

export default async function ExperienceQueue({
  searchParams,
}: {
  searchParams: Promise<{ id?: string; page?: string }>;
}) {
  const user = await actor();
  if (!user?.admin) redirect(await deniedRedirect(adminPath));
  const query = await searchParams;
  if (query.id) {
    const item = await prisma.experienceApplication.findFirst({
      where: { id: query.id, submittedAt: { not: null } },
      include: { files: { select: { slot: true, name: true } }, signoffs: { orderBy: { signedAt: "asc" } } },
    });
    if (!item || !isStream(item.stream)) redirect(adminPath);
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
        ) : (
          item.userId !== user.id && (
            <form className="space-y-3" action={completeExperienceReview}>
              <input type="hidden" name="id" value={item.id} />
              <label className="block" htmlFor="note">
                Internal assessment
              </label>
              <Textarea name="note" id="note" required maxLength={4000} />
              <Button>Mark reviewed</Button>
            </form>
          )
        )}
      </main>
    );
  }
  const page = /^\d{1,5}$/.test(query.page ?? "") ? Number(query.page) : 0;
  const [windows, rows] = await Promise.all([
    Promise.all(streams.map(async (stream) => ({ stream, ...(await intake(stream)) }))),
    prisma.experienceApplication.findMany({
      where: { submittedAt: { not: null } },
      orderBy: [{ submittedAt: "desc" }, { id: "asc" }],
      take: 31,
      skip: page * 30,
      select: { id: true, stream: true, cycle: true, status: true, answers: true, submittedAt: true },
    }),
  ]);
  return (
    <>
      <PageHero eyebrow="Workspace · Knowledge Exchange" title="EXPERIENCE applications" />
      <div className="mx-auto max-w-4xl space-y-6 pb-12">
        <section>
          <h2 className="mb-2 text-lg font-semibold">Intake</h2>
          {windows.map((w) => (
            <div key={w.stream} className="flex flex-wrap items-center gap-3 border-b border-line py-3">
              <Link href={pathFor(w.stream)} className="mr-auto font-medium text-brand-700 underline">
                {titles[w.stream]}
              </Link>
              <span className="text-sm">{w.cycle || "No intake configured"}</span>
              <strong>{w.open ? "Open" : "Closed"}</strong>
              {user.superadmin && w.ready && (
                <form className="flex flex-wrap items-center gap-3" action={toggleExperienceIntake}>
                  <input type="hidden" name="stream" value={w.stream} />
                  <input type="hidden" name="key" value={w.key} />
                  {!w.open && (
                    <label className="text-sm">
                      <input type="checkbox" name="confirm" value="yes" required /> Confirm opening
                    </label>
                  )}
                  <Button size="sm" name="action" value={w.open ? "closed" : "open"}>
                    {w.open ? "Close intake" : "Open intake"}
                  </Button>
                </form>
              )}
            </div>
          ))}
        </section>
        <section>
          <h2 className="mb-2 text-lg font-semibold">Submitted applications</h2>
          {rows.length === 0 && <p className="text-muted">No submissions.</p>}
          {rows.slice(0, 30).map(
            (r) =>
              isStream(r.stream) && (
                <Link
                  key={r.id}
                  href={adminPath + "?id=" + r.id}
                  className="flex flex-wrap items-baseline gap-2 border-b border-line py-3 text-sm hover:bg-raised"
                >
                  <strong className="mr-auto text-brand-700 [overflow-wrap:anywhere]">
                    {(r.answers as Answers).name}
                  </strong>
                  <span>
                    {titles[r.stream]} · {r.cycle}
                  </span>
                  <span>{r.submittedAt?.toLocaleDateString("en-CA", { timeZone: "America/Toronto" })}</span>
                  <span className="capitalize">{r.status}</span>
                </Link>
              ),
          )}
          <nav className="flex gap-3 py-4 text-brand-700 underline">
            {page > 0 && <Link href={adminPath + "?page=" + (page - 1)}>Previous</Link>}
            {rows.length > 30 && <Link href={adminPath + "?page=" + (page + 1)}>Next</Link>}
          </nav>
        </section>
      </div>
    </>
  );
}
