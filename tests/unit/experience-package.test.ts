import test from "node:test";
import assert from "node:assert/strict";
import { PDFDocument } from "pdf-lib";
import { applicationPackage } from "@/lib/experience/package-pdf";
import type { Answers } from "@/lib/experience/applications";

test("the staff PDF package lists the answers and appends every uploaded PDF", async () => {
  const cv = await PDFDocument.create();
  cv.addPage();
  cv.addPage();
  const base = {
    id: "fixture",
    stream: "long-term" as const,
    cycle: "Round 7",
    status: "signing",
    revision: 2,
    submittedAt: null,
    updatedAt: new Date(),
    answers: {
      name: "Ruilin Yuán 袁",
      email: "a@example.org",
      title: "A long project title ".repeat(40),
      destination: "Within Canada",
    } as Answers,
    signoffs: [
      { role: "applicant", email: "a@example.org", signedName: "R Y", signedAt: new Date(), revision: 2 },
    ],
    attestation: false,
  };
  const withCv = await PDFDocument.load(
    await applicationPackage({ ...base, files: [{ slot: "cv", name: "cv.pdf", content: await cv.save() }] }),
  );
  const bare = await PDFDocument.load(await applicationPackage({ ...base, files: [] }));
  assert.equal(withCv.getPageCount() - bare.getPageCount(), 2);
  // A broken upload becomes a note page instead of failing the whole package.
  const broken = await PDFDocument.load(
    await applicationPackage({
      ...base,
      files: [{ slot: "cv", name: "cv.pdf", content: new Uint8Array(9) }],
    }),
  );
  assert.equal(broken.getPageCount() - bare.getPageCount(), 1);
});
