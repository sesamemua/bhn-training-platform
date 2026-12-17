import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { PDFDocument } from "pdf-lib";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Attestation } from "@/components/experience/Attestation";
import { testAttestation } from "@/lib/experience/test-attestation";
import { requiresAttestation, attestationOnly, otherSecurityHold } from "@/lib/experience/applications";

const formPath = "/templates/knowledge-exchange-attestation.pdf";

test("a verified applicant can select an attestation on an unsaved draft", () => {
  const html = renderToStaticMarkup(createElement(Attestation, {
    stream: "short-term", scope: "fixture", revision: 0, dirty: true, received: false,
    setBusy: () => {}, onUploaded: () => {}, ensureDraft: async () => 1,
  }));
  assert.match(html, /id="protected-pdf" type="file"/);
  assert.match(html, /Upload signed attestation/);
  assert.doesNotMatch(html, /Save your draft|on hold|sample attestation/i);
});
const asFile = (bytes: Uint8Array) =>
  new File([Uint8Array.from(bytes)], "private-name.pdf", { type: "application/pdf" });

test("official attestation: reject blank and incomplete forms, retain the completed file unchanged in memory", async () => {
  const original = await readFile("public" + formPath);
  assert.equal(
    createHash("sha256").update(original).digest("hex"),
    "d1c0bc205e2a5ac0e944a5c0d6b7e86bae5ac1bf674123d617b963a41879161d",
  );
  assert.equal(await testAttestation(asFile(original)), null);
  const doc = await PDFDocument.load(original);
  const form = doc.getForm();
  for (const [field, value] of Object.entries({
    "Date of attestation_af_date": "2026-12-17",
    "First name of researcher": "Test",
    "Last name of researcher": "Researcher",
    "Primary affiliation of researcher": "Test Institute",
    "Email address": "test@example.org",
  }))
    form.getTextField(field).setText(value);
  assert.equal(await testAttestation(asFile(await doc.save())), null);
  form.getCheckBox("Attestation statement").check();
  const bytes = await doc.save();
  const selected = await testAttestation(asFile(bytes));
  assert.ok(selected);
  assert.equal(selected.name, "attestation.pdf");
  assert.deepEqual(new Uint8Array(await selected.arrayBuffer()), bytes);
  await assert.rejects(testAttestation(asFile(new Uint8Array(100))));
  await assert.rejects(testAttestation(asFile(new Uint8Array(5 * 1024 * 1024 + 1))));
});

test("both KE tests use a PDF picker before saving; the private intake and other security holds stay separate", () => {
  for (const stream of ["short-term", "long-term"] as const) {
    const props = {
      stream,
      scope: "",
      revision: 0,
      received: false,
      dirty: true,
      setBusy: () => {},
      onUploaded: () => {},
    };
    const html = renderToStaticMarkup(createElement(Attestation, { ...props, onTestFile: () => {} }));
    assert.ok(html.includes('href="' + formPath + '"'));
    assert.match(html, /download="knowledge-exchange-attestation.pdf"/);
    assert.match(html, /id="protected-pdf" type="file"/);
    assert.doesNotMatch(html, /sample|Save your draft|unavailable/i);
    const live = renderToStaticMarkup(createElement(Attestation, props));
    assert.doesNotMatch(live, /type="file"/);
    assert.match(live, /Secure upload is unavailable/);
    assert.equal(requiresAttestation(stream, { destination: "Within Canada" }), false);
    assert.equal(
      requiresAttestation(stream, { destination: "International", securityRisk: attestationOnly }),
      true,
    );
  }
  assert.equal(requiresAttestation("mobility", { destination: "International" }), false);
  assert.equal(otherSecurityHold("long-term", { destination: "International", securityRisk: "Yes" }), true);
});
