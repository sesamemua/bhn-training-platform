"use client";

import { useState } from "react";
import { RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/Button";
import type { Answers, FileInfo, Stream } from "@/lib/experience/applications";
import { ApplicationSummary } from "./ApplicationSummary";
import { ExperienceForm } from "./ExperienceForm";

type Draft = { answers: Answers; revision: number; files: FileInfo[]; attestation: File | null };
const empty = (): Draft => ({ answers: {}, revision: 0, files: [], attestation: null });

export function ApplicantPreview({ stream, round }: { stream: Stream; round: number }) {
  const [saved, setSaved] = useState(empty);
  const [stage, setStage] = useState<"draft" | "review" | "done">("draft");
  const [confirmed, setConfirmed] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  function reset() {
    setSaved(empty());
    setConfirmed(false);
    setError("");
    setStage("draft");
  }

  async function finish() {
    if (!confirmed || pending) return;
    setPending(true);
    setError("");
    try {
      // Only check the current round. Test answers and attachments never leave the tab.
      const response = await fetch("/api/public/experience/preview/" + stream, {
        cache: "no-store",
        credentials: "omit",
      });
      if (!response.ok) throw new Error();
      const status = await response.json();
      if (status.round !== round || status.active !== true) {
        setError("This test round has closed or changed. Your answers are still here for review.");
        return;
      }
      setSaved(previous => ({ ...previous, attestation: null }));
      setStage("done");
      window.scrollTo(0, 0);
    } catch {
      setError("Could not verify the test deadline. Please try again.");
    } finally {
      setPending(false);
    }
  }
  if (stage === "draft")
    return (
      <ExperienceForm
        stream={stream}
        cycle={"new-round-" + round}
        expansion={false}
        initial={saved.answers}
        revision={saved.revision}
        files={saved.files}
        initialTestPdf={saved.attestation}
        onTestSave={(answers, prepare, revision, files, attestation) => {
          setSaved({ answers, revision, files, attestation });
          if (prepare) {
            setStage("review");
            window.scrollTo(0, 0);
          }
        }}
      />
    );
  return (
    <section className="space-y-5">
      <h2 className="text-xl font-semibold">
        {stage === "done" ? "Test application complete" : "Review your application"}
      </h2>
      {stage === "done" && (
        <p role="status">Round {round} · No application was filed and no one was contacted.</p>
      )}
      <ApplicationSummary sample stream={stream} id="preview" answers={saved.answers} files={saved.files} />
      {stage === "done" ? (
        <Button type="button" variant="outline" onClick={reset}>
          <RotateCcw size={16} /> Start another test
        </Button>
      ) : (
        <>
          <label className="flex items-start gap-2 text-sm">
            <input
              type="checkbox"
              className="mt-1"
              disabled={pending}
              checked={confirmed}
              onChange={(e) => setConfirmed(e.target.checked)}
            />
            {stream === "mobility"
              ? "Simulate my signature for this test."
              : "Simulate my signature and the home and host supervisor signatures for this test."}
          </label>
          {error && <p role="alert">{error}</p>}
          <div className="flex flex-wrap gap-3">
            <Button
              type="button"
              variant="outline"
              disabled={pending}
              onClick={() => {
                setConfirmed(false);
                setStage("draft");
              }}
            >
              Edit answers
            </Button>
            <Button type="button" disabled={!confirmed} loading={pending} onClick={finish}>
              Submit test application
            </Button>
          </div>
        </>
      )}
    </section>
  );
}
