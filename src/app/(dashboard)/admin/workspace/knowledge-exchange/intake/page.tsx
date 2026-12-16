import Link from "next/link";
import { redirect } from "next/navigation";
import { deniedRedirect } from "@/lib/auth";
import { actor } from "@/lib/experience/access";
import { adminPath, streams, titles, pathFor } from "@/lib/experience/applications";
import { intake, windowFor } from "@/lib/experience/intake";
import { Button } from "@/components/ui/Button";
import { toggleExperienceIntake } from "../applications/actions";

export const dynamic = "force-dynamic";

export default async function IntakeWindows() {
  const user = await actor();
  if (!user?.admin) redirect(await deniedRedirect("/admin/workspace/knowledge-exchange/intake"));
  const windows = await Promise.all(
    streams.map(async (stream) => ({ stream, range: windowFor(stream), ...(await intake(stream)) })),
  );
  return (
    <main className="flat-ui mx-auto max-w-4xl space-y-4 p-5">
      <Link href={adminPath} className="text-sm text-brand-700 underline">
        EXPERIENCE dashboard
      </Link>
      <h1 className="text-2xl font-bold">Intake windows</h1>
      <p className="text-sm text-muted">
        Only superadmins can change intake during a configured window. Testing does not open intake.
      </p>
      {windows.map((w) => (
        <div key={w.stream} className="flex flex-wrap items-center gap-3 border-b border-line py-3">
          <Link href={pathFor(w.stream)} className="mr-auto font-medium text-brand-700 underline">
            {titles[w.stream]}
          </Link>
          <span className="text-sm">{w.cycle || "No intake configured"}</span>
          {w.range && (
            <span className="text-xs">
              {w.range.startsAt} to {w.range.endsAt}
            </span>
          )}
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
    </main>
  );
}
