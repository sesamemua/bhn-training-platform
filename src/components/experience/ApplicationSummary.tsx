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

export function Funding({ stream, answers }: { stream: Stream; answers: Answers }) {
  const { stipend, travel, housing, total } = amounts(stream, answers);
  return (
    <dl className="flex flex-wrap items-center gap-x-6 gap-y-2 rounded-lg bg-brand-50 p-4 text-sm text-brand-800">
      {stream === "long-term" && (
        <div>
          <dt>Main award</dt>
          <dd className="font-semibold">{formatCAD(stipend)}</dd>
        </div>
      )}
      {(stream !== "long-term" || answers.mobility === "Yes") && (
        <>
          <div>
            <dt>Travel</dt>
            <dd className="font-semibold">{formatCAD(travel)}</dd>
          </div>
          <div>
            <dt>Accommodation</dt>
            <dd className="font-semibold">{formatCAD(housing)}</dd>
          </div>
        </>
      )}
      <div className="ml-auto">
        <dt>Total requested (CAD)</dt>
        <dd className="text-xl font-bold">{formatCAD(total)}</dd>
      </div>
    </dl>
  );
}

export function ApplicationSummary({
  id,
  sample,
  stream,
  answers,
  files,
}: {
  id: string;
  sample?: boolean;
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
                  className={f.type === "textarea" || f.type === "check" ? "sm:col-span-2" : ""}
                >
                  <dt className="text-xs text-muted">{f.label}</dt>
                  <dd className="whitespace-pre-line text-sm">{answers[f.id]}</dd>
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
      {files.length > 0 && (
        <section>
          <h3 className="font-bold">Documents</h3>
          {documents(stream, answers).map(({ slot, label }) => (
            <div key={slot} className="mt-2 text-sm">
              {label}:{" "}
              {sample ? (
                <span>{files.find((f) => f.slot === slot)?.name}</span>
              ) : (
                <a
                  className="font-medium text-brand-700 underline"
                  href={"/api/experience-applications/files/" + id + "/" + slot}
                >
                  <Download size={15} className="inline" /> {files.find((f) => f.slot === slot)?.name}
                </a>
              )}
            </div>
          ))}
        </section>
      )}
    </div>
  );
}
