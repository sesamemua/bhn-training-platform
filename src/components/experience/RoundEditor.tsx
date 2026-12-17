"use client";

import { useActionState, useState } from "react";
import { Save } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Field, Input } from "@/components/ui/Field";
import { dateTimeBounds } from "@/lib/calendar-input";
import type { Stream } from "@/lib/experience/applications";

export function RoundEditor({
  stream,
  round,
  start,
  end,
  versions,
  action,
}: {
  stream: Stream;
  round: number;
  start: string;
  end: string;
  versions: Record<string, string>;
  action: (prev: string, data: FormData) => Promise<string>;
}) {
  const [result, submit, pending] = useActionState(action, "");
  const [draft, setDraft] = useState({ round: String(round), start, end, all: false, confirm: false });
  const next = !!versions[stream] && Number(draft.round) > round;
  return (
    <form action={submit} className="@container space-y-3">
      <input type="hidden" name="stream" value={stream} />
      {Object.entries(versions).map(([s, version]) => (
        <input key={s} type="hidden" name={"version-" + s} value={version} />
      ))}
      <div className="grid items-end gap-3 @min-[44rem]:grid-cols-[6rem_1fr_1fr_auto]">
        <Field label="Round">
          <Input
            name="round"
            type="number"
            min={round}
            max={9999}
            required
            value={draft.round}
            onChange={(e) => setDraft({ ...draft, round: e.target.value, confirm: false })}
          />
        </Field>
        <Field label="Opens · Toronto">
          <Input
            {...dateTimeBounds}
            name="start"
            type="datetime-local"
            required
            value={draft.start}
            onChange={(e) => setDraft({ ...draft, start: e.target.value })}
          />
        </Field>
        <Field label="Closes · Toronto">
          <Input
            {...dateTimeBounds}
            name="end"
            type="datetime-local"
            required
            value={draft.end}
            onChange={(e) => setDraft({ ...draft, end: e.target.value })}
          />
        </Field>
        <Button type="submit" loading={pending} variant="outline">
          <Save size={16} /> Save dates
        </Button>
      </div>
      <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            name="all"
            value="yes"
            checked={draft.all}
            onChange={(e) => setDraft({ ...draft, all: e.target.checked, confirm: false })}
          />{" "}
          Apply to all three applications
        </label>
        {(next || draft.all) && (
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              name="confirmNext"
              value="yes"
              checked={draft.confirm}
              onChange={(e) => setDraft({ ...draft, confirm: e.target.checked })}
            />{" "}
            Confirm any new round. Previous drafts stay in their original round.
          </label>
        )}
      </div>
      {result && (
        <p role="status" className="text-sm font-medium">
          {result}
        </p>
      )}
    </form>
  );
}
