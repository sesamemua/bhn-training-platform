import test from "node:test";
import assert from "node:assert/strict";
import { renderToStaticMarkup } from "react-dom/server";
import { NextRequest } from "next/server";
import { GET } from "@/app/api/public/experience/intake/route";
import ExperienceApplyPage from "@/app/apply/experience/[stream]/page";
import { POST } from "@/app/api/experience-applications/[stream]/route";
import { intake } from "@/lib/experience/intake";
import { streams } from "@/lib/experience/applications";
import { validExperienceOrigin } from "@/lib/experience/mailbox";

test("production trusts only the public portal Origin behind the loopback proxy", () => {
  const previous = process.env.NODE_ENV;
  try {
    Object.assign(process.env, { NODE_ENV: "production" });
    const allowed = (origin: string, marker = "v7") =>
      validExperienceOrigin(
        new NextRequest("http://127.0.0.1:3000/api/experience-applications/access", {
          method: "POST",
          headers: { origin, "x-bhn-application": marker, "x-forwarded-host": "elsewhere.example.org" },
        }),
      );
    assert.ok(allowed("https://portal.biohubnet.ca"));
    for (const origin of [
      "https://elsewhere.example.org",
      "null",
      "http://127.0.0.1:3000",
      "http://portal.biohubnet.ca",
      "https://portal.biohubnet.ca.example.org",
    ])
      assert.ok(!allowed(origin));
    assert.ok(!allowed("https://portal.biohubnet.ca", ""));
  } finally {
    if (previous === undefined) Reflect.deleteProperty(process.env, "NODE_ENV");
    else Object.assign(process.env, { NODE_ENV: previous });
  }
});

test("closed portal: no form, no intake controls, no cache, no untrusted writes", async () => {
  const prev = process.env.BHN_EXPERIENCE_WINDOWS;
  delete process.env.BHN_EXPERIENCE_WINDOWS;
  try {
    const response = await GET();
    assert.equal(response.headers.get("cache-control"), "no-store");
    const payload = await response.json();
    for (const stream of streams) {
      const ctx = { params: Promise.resolve({ stream }) };
      assert.equal((await intake(stream)).ready, false);
      assert.equal(payload.streams[stream].open, false);
      const html = renderToStaticMarkup(await ExperienceApplyPage(ctx));
      assert.match(html, /Applications are closed/);
      assert.doesNotMatch(html, /<form/);
      const req = new NextRequest("http://localhost/api/experience-applications/" + stream, {
        method: "POST",
      });
      assert.equal((await POST(req, ctx)).status, 403);
    }
  } finally {
    if (prev !== undefined) process.env.BHN_EXPERIENCE_WINDOWS = prev;
  }
});
