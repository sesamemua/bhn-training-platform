import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft, ExternalLink, FlaskConical } from "lucide-react";
import { deniedRedirect } from "@/lib/auth";
import { actor } from "@/lib/experience/access";
import { adminPath, streams, titles, pathFor } from "@/lib/experience/applications";
import { deliveryReady, intake, windowFor } from "@/lib/experience/intake";
import { displayDate, torontoInput, within } from "@/lib/experience/rounds";
import { Button } from "@/components/ui/Button";
import { RoundEditor } from "@/components/experience/RoundEditor";
import { saveExperienceRounds, toggleExperienceIntake } from "../applications/actions";

export const dynamic = "force-dynamic";

export default async function IntakeWindows() {
  const user = await actor();
  if (!user?.admin) redirect(await deniedRedirect("/admin/workspace/knowledge-exchange/intake"));
  const windows = await Promise.all(streams.map(async (stream) => ({ stream, ...(await intake(stream)) })));
  const versions = Object.fromEntries(windows.map((w) => [w.stream, w.schedule?.version ?? ""]));
  const delivery = deliveryReady();
  return (
    <main className="flat-ui mx-auto max-w-5xl space-y-5 p-4 sm:p-6">
      <Link href={adminPath} className="inline-flex items-center gap-2 text-sm text-brand-700">
        <ArrowLeft size={15} /> Application dashboard
      </Link>
      <header className="space-y-1">
        <p className="text-xs font-semibold text-brand-700">EXPERIENCE</p>
        <h1 className="text-2xl font-bold">Application rounds</h1>
        <p className="text-sm text-muted">
          Dates use Toronto time. Saving a test schedule does not open public registration.
        </p>
        {!delivery && (
          <p className="text-sm font-medium">
            Public intake unavailable: secure email delivery is not configured.
          </p>
        )}
      </header>
      <div className="divide-y divide-line-strong border-y border-line-strong">
        {windows.map((w) => {
          const schedule = w.schedule,
            range = schedule ?? windowFor(w.stream);
          const disabled = w.unavailable || (!schedule && w.enabled);
          const now = w.checkedAt;
          const test = range && within(range, now);
          return (
            <section key={w.stream} className="space-y-4 py-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-lg font-semibold">{titles[w.stream]}</h2>
                <div className="flex flex-wrap gap-3 text-sm">
                  <Link
                    className="inline-flex items-center gap-1.5 font-semibold text-brand-700"
                    target="_blank"
                    href={"/apply/experience/test/" + w.stream}
                  >
                    <FlaskConical size={15} /> Test application
                  </Link>
                  <Link
                    className="inline-flex items-center gap-1.5 text-brand-700"
                    target="_blank"
                    href={pathFor(w.stream)}
                  >
                    Public page <ExternalLink size={14} />
                  </Link>
                </div>
              </div>
              <p className="text-sm">
                {w.unavailable ? (
                  "Schedule unavailable"
                ) : range ? (
                  <>
                    <b>{schedule ? "Round " + schedule.round : w.cycle}</b> · {displayDate(range.startsAt)} to{" "}
                    {displayDate(range.endsAt)} ·{" "}
                    {test ? "In progress" : now < Date.parse(range.startsAt) ? "Upcoming" : "Ended"}
                  </>
                ) : (
                  "Not scheduled"
                )}
              </p>
              {user.superadmin && !disabled && (
                <RoundEditor
                  key={w.schedule?.version ?? "new"}
                  stream={w.stream}
                  round={schedule?.round ?? 7}
                  start={range ? torontoInput(range.startsAt) : torontoInput(new Date(now).toISOString())}
                  end={range ? torontoInput(range.endsAt) : ""}
                  versions={versions}
                  action={saveExperienceRounds}
                />
              )}
              <div className="flex flex-wrap items-center gap-3 text-sm">
                <strong className={w.open ? "text-emerald-700" : "text-muted"}>
                  Public intake:{" "}
                  {w.open
                    ? "Open"
                    : w.enabled && delivery && range && now < Date.parse(range.startsAt)
                      ? "Scheduled"
                      : "Closed"}
                </strong>
                {user.superadmin &&
                  (w.enabled || (delivery && (schedule ? now < Date.parse(schedule.endsAt) : w.ready))) && (
                    <form className="flex flex-wrap items-center gap-3" action={toggleExperienceIntake}>
                      <input type="hidden" name="stream" value={w.stream} />
                      <input type="hidden" name="key" value={w.key} />
                      <input type="hidden" name="version" value={schedule?.version ?? ""} />
                      {!w.enabled && (
                        <label>
                          <input type="checkbox" name="confirm" value="yes" required /> Confirm public
                          applications
                        </label>
                      )}
                      <Button size="sm" name="action" value={w.enabled ? "closed" : "open"}>
                        {w.enabled
                          ? "Disable public intake"
                          : test
                            ? "Open public intake"
                            : "Schedule public intake"}
                      </Button>
                    </form>
                  )}
              </div>
            </section>
          );
        })}
      </div>
    </main>
  );
}
