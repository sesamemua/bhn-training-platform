import { test } from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Attestation } from "@/components/experience/Attestation";
import { requiresAttestation, attestationOnly, otherSecurityHold } from "@/lib/experience/applications";

const formPath = "/templates/knowledge-exchange-attestation.pdf";

test("a verified applicant can select an attestation on an unsaved draft", () => {
  const html = renderToStaticMarkup(
    createElement(Attestation, {
      stream: "short-term",
      scope: "fixture",
      revision: 0,
      dirty: true,
      received: false,
      setBusy: () => {},
      onUploaded: () => {},
      ensureDraft: async () => 1,
    }),
  );
  assert.match(html, /id="protected-pdf" type="file"/);
  assert.match(html, /Upload signed attestation/);
  assert.doesNotMatch(html, /Save your draft|on hold|sample attestation/i);
});
test("without a secure scope the upload stays closed; the private intake and other security holds stay separate", () => {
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
    const live = renderToStaticMarkup(createElement(Attestation, props));
    assert.doesNotMatch(live, /type="file"/);
    assert.match(live, /Secure upload is unavailable/);
    assert.ok(live.includes('href="' + formPath + '"'));
    assert.equal(requiresAttestation(stream, { destination: "Within Canada" }), false);
    assert.equal(
      requiresAttestation(stream, { destination: "International", securityRisk: attestationOnly }),
      true,
    );
  }
  assert.equal(requiresAttestation("mobility", { destination: "International" }), false);
  assert.equal(otherSecurityHold("long-term", { destination: "International", securityRisk: "Yes" }), true);
});
