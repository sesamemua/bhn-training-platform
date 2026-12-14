import test from "node:test";
import assert from "node:assert/strict";
import { renderToStaticMarkup } from "react-dom/server";
import { NextRequest } from "next/server";
import { GET } from "@/app/api/public/experience/intake/route";
import ExperienceApplyPage from "@/app/apply/experience/[stream]/page";
import { POST } from "@/app/api/experience-applications/[stream]/route";
import { intake } from "@/lib/experience/intake";
import { streams } from "@/lib/experience/applications";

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
