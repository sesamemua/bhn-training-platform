"use client";

import { useActionState, useState } from "react";
import { Save } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Field, Input } from "@/components/ui/Field";
import { dateTimeBounds } from "@/lib/calendar-input";

/** One set of dates for any of the three applications; they usually share a round. */
export function RoundEditor({
  options,
  round,
  start,
  end,
  versions,
  action,
}: {
  options: { stream: string; title: string; round: number | null; checked: boolean }[];
  round: number;
  start: string;
  end: string;
  versions: Record<string, string>;
  action: (prev: string, data: FormData) => Promise<string>;
}) {
  const [result, submit, pending] = useActionState(action, "");
  const [draft, setDraft] = useState({ round: String(round), start, end, confirm: false });
  const [chosen, setChosen] = useState(() => options.filter((o) => o.checked).map((o) => o.stream));
  const next = options.some(
    (o) => chosen.includes(o.stream) && o.round !== null && Number(draft.round) > o.round,
  );
  return (
    <form action={submit} className="@container space-y-3">
      {Object.entries(versions).map(([s, version]) => (
        <input key={s} type="hidden" name={"version-" + s} value={version} />
      ))}
      <div className="grid items-end gap-x-5 gap-y-3 @min-[44rem]:grid-cols-[5rem_1fr_1fr]">
        <Field label="Round">
          <Input
            name="round"
            type="number"
            min={7}
            max={9999}
            required
            value={draft.round}
            onChange={(e) => setDraft({ ...draft, round: e.target.value, confirm: false })}
          />
        </Field>
        <Field label="Opens · Toronto time">
          <Input
            {...dateTimeBounds}
            name="start"
            type="datetime-local"
            required
            value={draft.start}
            onChange={(e) => setDraft({ ...draft, start: e.target.value })}
          />
        </Field>
        <Field label="Closes · Toronto time">
          <Input
            {...dateTimeBounds}
            name="end"
            type="datetime-local"
            required
            value={draft.end}
            onChange={(e) => setDraft({ ...draft, end: e.target.value })}
          />
        </Field>
      </div>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
        <span className="text-[10px] font-bold uppercase tracking-[0.18em] text-muted">Use for</span>
        {options.map((o) => (
          <label key={o.stream} className="flex items-center gap-2">
            <input
              type="checkbox"
              name="streams"
              value={o.stream}
              checked={chosen.includes(o.stream)}
              onChange={(e) =>
                setChosen(e.target.checked ? [...chosen, o.stream] : chosen.filter((s) => s !== o.stream))
              }
            />
            {o.title}
          </label>
        ))}
        <Button
          type="submit"
          loading={pending}
          disabled={!chosen.length}
          variant="outline"
          className="ml-auto"
        >
          <Save size={16} /> Save dates
        </Button>
      </div>
      {next && (
        <label className="flex items-center gap-2 bg-amber-50 px-3 py-2 text-sm text-amber-950">
          <input
            type="checkbox"
            name="confirmNext"
            value="yes"
            checked={draft.confirm}
            onChange={(e) => setDraft({ ...draft, confirm: e.target.checked })}
          />
          Start a new round. Unfinished drafts stay in their original round.
        </label>
      )}
      {result && (
        <p role="status" className="text-sm font-medium">
          {result}
        </p>
      )}
    </form>
  );
}
