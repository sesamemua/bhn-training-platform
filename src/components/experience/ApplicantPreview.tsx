"use client";

import { useState } from "react";
import { ArrowRight, Mail, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Field, Input } from "@/components/ui/Field";
import type { Stream } from "@/lib/experience/applications";
import { exampleDraft } from "@/lib/experience/example";
import { draftLifetime, draftNotice, draftDeadline } from "@/lib/experience/draft-policy";
import { ApplicationSummary } from "./ApplicationSummary";
import { ExperienceForm } from "./ExperienceForm";

type Stage = "start" | "inbox" | "draft" | "review" | "done";

// No token, network request or persistent storage. The mock link exists only
// while the inbox is mounted; requesting another resumes the last test save.
export function ApplicantPreview({ stream }: { stream: Stream }) {
  const fresh = () => ({ ...exampleDraft(stream), revision: 0, attested: false, deadline: "" });
  const [saved, setSaved] = useState(fresh);
  const [stage, setStage] = useState<Stage>("start");
  const [signed, setSigned] = useState(false);
  const [linkUntil, setLinkUntil] = useState(0);
  const [expired, setExpired] = useState(false);
  const mailbox = saved.answers.email;

  function reset() {
    setSaved(fresh());
    setExpired(false);
    setSigned(false);
    setStage("start");
  }

  return (
    <div className="space-y-4 [overflow-wrap:anywhere]">
      {stage === "start" ? (
        <section className="max-w-lg space-y-4">
          <h2 className="text-lg font-semibold">Start or resume an application</h2>
          <p className="text-sm">{draftNotice}</p>
          {expired && <p role="status">The test link expired. Request another to continue.</p>}
          <Field label="Full name"><Input value={saved.answers.name} readOnly /></Field>
          <Field label="Email"><Input value={mailbox} readOnly /></Field>
          <Button type="button" onClick={() => {
            setExpired(false);
            setLinkUntil(Date.now() + 20 * 60_000);
            setStage("inbox");
          }}>
            <Mail size={16} /> Request test link
          </Button>
        </section>
      ) : stage === "inbox" ? (
        <section className="max-w-lg space-y-3">
          <h2 className="text-lg font-semibold">Simulated inbox</h2>
          <p>To: {mailbox}</p>
          <p className="text-sm">This one-use test link expires in 20 minutes.</p>
          <Button type="button" onClick={() => {
            if (Date.now() >= linkUntil) {
              setExpired(true);
              setStage("start");
            } else {
              setStage("draft");
            }
            setLinkUntil(0);
          }}>
            {saved.revision ? "Resume test draft" : "Open test application"} <ArrowRight size={16} />
          </Button>
        </section>
      ) : stage === "done" ? (
        <section className="space-y-3">
          <h2 className="text-lg font-semibold">Preview complete</h2>
          <p role="status">No application was submitted and no supervisors were contacted.</p>
          <Button type="button" variant="outline" onClick={reset}><RotateCcw size={16} /> Start over</Button>
        </section>
      ) : (
        <>
          {saved.deadline && <p className="text-sm">Example deadline: {draftDeadline(saved.deadline)}</p>}
          {stage === "draft" ? (
            <>
              <Button variant="outline" type="button" onClick={() => setStage("start")}>
                <Mail size={16} /> {saved.revision ? "Try resuming a saved draft" : "Back to start"}
              </Button>
              <ExperienceForm
                stream={stream}
                cycle="Preview"
                expansion={false}
                initial={saved.answers}
                revision={saved.revision}
                files={saved.files}
                hasAttestation={saved.attested}
                onTestSave={(answers, prepare, revision, files, attested) => {
                  setSaved({
                    answers, revision, files, attested,
                    deadline: saved.deadline || new Date(Date.now() + draftLifetime).toISOString(),
                  });
                  if (prepare) setStage("review");
                }}
              />
            </>
          ) : (
            <section className="space-y-4">
              <h2 className="text-lg font-semibold">Review your test application</h2>
              <ApplicationSummary sample stream={stream} id="preview" answers={saved.answers} files={saved.files} />
              <p>{stream === "mobility" ? "Only the applicant signs." :
                "The applicant signs first. The home and host supervisors then countersign separately."}</p>
              <div className="flex flex-wrap gap-3">
                <Button type="button" variant="outline" onClick={() => {
                  setSigned(false);
                  setStage("draft");
                }}>Edit test draft</Button>
                <Button type="button" onClick={() => signed ? setStage("done") : setSigned(true)}>
                  {signed ? "Simulate submission" : "Simulate signatures"}
                </Button>
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
}
