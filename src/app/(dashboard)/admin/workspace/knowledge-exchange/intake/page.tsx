import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { deniedRedirect } from "@/lib/auth";
import { actor } from "@/lib/experience/access";
import { adminPath, streams, titles, pathFor } from "@/lib/experience/applications";
import { deliveryReady, intake, windowFor } from "@/lib/experience/intake";
import { torontoInput } from "@/lib/experience/rounds";
import { IntakeWindows, type WindowRow } from "@/components/experience/IntakeWindows";
import { RoundEditor } from "@/components/experience/RoundEditor";
import {
  saveExperienceRounds,
  toggleExperienceIntake,
  toggleExperienceTesting,
} from "../applications/actions";

export const dynamic = "force-dynamic";

export default async function IntakeWindowsPage() {
  const user = await actor();
  if (!user?.admin) redirect(await deniedRedirect("/admin/workspace/knowledge-exchange/intake"));
  const windows = await Promise.all(streams.map(async (stream) => ({ stream, ...(await intake(stream)) })));
  const versions = Object.fromEntries(windows.map((w) => [w.stream, w.schedule?.version ?? ""]));
  const delivery = deliveryReady();

  const rows: WindowRow[] = windows.map((w) => {
    const range = w.schedule ?? windowFor(w.stream);
    const now = w.checkedAt;
    const state: WindowRow["state"] = w.unavailable
      ? "unavailable"
      : !range
        ? "none"
        : now >= Date.parse(range.endsAt)
          ? "ended"
          : w.listed
            ? "open"
            : w.open
              ? "testing"
              : w.enabled && delivery
                ? "scheduled"
                : "off";
    const canToggle =
      user.superadmin &&
      !w.unavailable &&
      (w.enabled || (delivery && (w.schedule ? now < Date.parse(w.schedule.endsAt) : w.ready)));
    return {
      stream: w.stream,
      title: titles[w.stream],
      state,
      round: w.schedule?.round ?? null,
      startsAt: range?.startsAt ?? null,
      endsAt: range?.endsAt ?? null,
      now,
      publicPath: pathFor(w.stream),
      toggle: canToggle ? { key: w.key, version: w.schedule?.version ?? "", enabled: w.enabled } : null,
      testing:
        user.superadmin && w.schedule && !w.enabled && delivery && now < Date.parse(w.schedule.endsAt)
          ? { version: w.schedule.version, on: w.testing }
          : null,
    };
  });

  // The editor starts from the first saved round; applications on the same dates start ticked.
  const first = windows.find((w) => w.schedule)?.schedule;
  const same = (w: (typeof windows)[number]) =>
    !w.schedule ||
    (!!first &&
      w.schedule.round === first.round &&
      w.schedule.startsAt === first.startsAt &&
      w.schedule.endsAt === first.endsAt);
  const editable = windows.filter((w) => !w.unavailable && (w.schedule || !w.enabled));

  return (
    <main className="flat-ui mx-auto w-full max-w-6xl space-y-6 p-4 sm:p-6">
      <Link href={adminPath} className="inline-flex items-center gap-2 text-sm text-brand-700">
        <ArrowLeft size={15} /> Application dashboard
      </Link>
      <header className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <p className="text-xs font-semibold text-brand-700">EXPERIENCE</p>
          <h1 className="text-2xl font-bold">Intake windows</h1>
        </div>
        <p className="text-xs text-muted">All times are Toronto time.</p>
      </header>
      {!delivery && (
        <p className="border-y border-rose-300 bg-linear-to-r from-rose-50 to-transparent px-3 py-2 text-sm text-rose-950">
          Applications can&apos;t open yet: the portal can&apos;t send the sign-in and signing emails. Ask a
          developer to turn on EXPERIENCE email delivery.
        </p>
      )}
      <IntakeWindows
        rows={rows}
        toggleAction={toggleExperienceIntake}
        testingAction={toggleExperienceTesting}
      />
      {user.superadmin && editable.length > 0 && (
        <section className="space-y-3 border-b border-line-strong pb-5">
          <h2 className="border-t border-line-strong bg-linear-to-r from-elevated to-transparent px-2 py-1.5 text-sm font-bold">
            Dates
          </h2>
          <RoundEditor
            key={Object.values(versions).join()}
            options={editable.map((w) => ({
              stream: w.stream,
              title: titles[w.stream],
              round: w.schedule?.round ?? null,
              checked: same(w),
            }))}
            round={first?.round ?? 7}
            start={torontoInput(first?.startsAt ?? new Date(windows[0].checkedAt).toISOString())}
            end={first ? torontoInput(first.endsAt) : ""}
            versions={versions}
            action={saveExperienceRounds}
          />
        </section>
      )}
    </main>
  );
}
