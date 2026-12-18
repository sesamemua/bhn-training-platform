import { Download } from "lucide-react";
import {
  amounts,
  documents,
  formatCAD,
  sections,
  type Stream,
  type Answers,
  type FileInfo,
} from "@/lib/experience/applications";
import { nights } from "@/lib/experience/validation";
import { ListingQuote, ListingValue } from "./ListingQuote";
import { listingSlot } from "@/lib/experience/listing";

export function Funding({ stream, answers }: { stream: Stream; answers: Answers }) {
  const { stipend, travel, housing, total } = amounts(stream, answers);
  const parts = [
    ...(stream === "long-term" ? [{ label: "Main award", value: stipend, color: "bg-brand-600" }] : []),
    ...(stream !== "long-term" || answers.mobility === "Yes"
      ? [
          { label: "Accommodation", value: housing, color: "bg-brand-300" },
          { label: "Travel", value: travel, color: "bg-amber-400" },
        ]
      : []),
  ];
  return (
    <section
      className="space-y-2 border-t-2 border-brand-600 bg-linear-to-b from-brand-50 to-transparent px-3 pb-3 pt-2.5"
      aria-label="Funding requested"
    >
      <div className="flex items-baseline justify-between gap-3">
        <h3>
          <span className="text-[10px] font-bold uppercase text-muted">Total requested (CAD)</span>
        </h3>
        <p className="ml-2 shrink-0 whitespace-nowrap text-xl font-bold tabular-nums">{formatCAD(total)}</p>
      </div>
      <div className="flex h-1.5 gap-px overflow-hidden bg-elevated" aria-hidden>
        {parts.map((p) =>
          p.value > 0 ? (
            <span key={p.label} className={p.color} style={{ width: (p.value / total) * 100 + "%" }} />
          ) : null,
        )}
      </div>
      <dl className="space-y-1 text-xs">
        {parts.map((p) => (
          <div key={p.label} className="flex items-center gap-2">
            <span className={"h-0.5 w-3 shrink-0 " + p.color} aria-hidden />
            <dt className="text-muted">{p.label}</dt>
            <dd className="ml-auto font-semibold tabular-nums">{formatCAD(p.value)}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

export function ApplicationSummary({
  id,
  stream,
  answers,
  files,
}: {
  id: string;
  stream: Stream;
  answers: Answers;
  files: FileInfo[];
}) {
  return (
    <div className="min-w-0 space-y-5 [overflow-wrap:anywhere]">
      <Funding stream={stream} answers={answers} />
      {sections(stream, answers, true).map(({ title, fields }) => (
        <section key={title}>
          <h3 className="mb-2 font-bold">{title}</h3>
          <dl className="grid gap-2 sm:grid-cols-2">
            {fields
              .filter((f) => answers[f.id])
              .map((f) => (
                <div
                  key={f.id}
                  className={
                    f.type === "textarea" || f.type === "check" || f.type === "url"
                      ? "min-w-0 sm:col-span-2"
                      : ""
                  }
                >
                  <dt className="text-xs text-muted">{f.label}</dt>
                  <dd className="whitespace-pre-line text-sm">
                    {f.type === "url" ? (
                      <>
                        <ListingValue value={answers[f.id]} />
                        <ListingQuote file={files.find((file) => file.slot === listingSlot)} id={id} />
                      </>
                    ) : (
                      answers[f.id]
                    )}
                  </dd>
                </div>
              ))}
            {title === "Stay details" && (
              <div>
                <dt>Nights requested</dt>
                <dd>{nights(answers)}</dd>
              </div>
            )}
          </dl>
        </section>
      ))}
      {files.some((file) => file.slot !== listingSlot) && (
        <section>
          <h3 className="font-bold">Documents</h3>
          {documents(stream, answers).map(({ slot, label }) => (
            <div key={slot} className="mt-2 text-sm">
              {label}:{" "}
              <a
                className="font-medium text-brand-700 underline"
                href={"/api/experience-applications/files/" + id + "/" + slot}
              >
                <Download size={15} className="inline" /> {files.find((f) => f.slot === slot)?.name}
              </a>
            </div>
          ))}
        </section>
      )}
    </div>
  );
}
