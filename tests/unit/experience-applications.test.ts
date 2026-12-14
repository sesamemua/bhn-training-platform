import test from "node:test";
import assert from "node:assert/strict";
import { amounts, sections, documents, streams, type Answers } from "@/lib/experience/applications";
import { windowFor, publicStatus } from "@/lib/experience/intake";
import { errorsFor, cleanAnswers } from "@/lib/experience/validation";

test("closed unless explicitly configured, never reuse Round 6", async () => {
  const prev = process.env.BHN_EXPERIENCE_WINDOWS;
  delete process.env.BHN_EXPERIENCE_WINDOWS;
  try {
    const status = await publicStatus();
    for (const s of streams) {
      assert.deepEqual(status.streams[s], {
        open: false,
        url: "https://portal.biohubnet.ca/apply/experience/" + s,
      });
      for (const raw of [
        "",
        "{",
        "{}",
        JSON.stringify({
          [s]: { cycle: "new-round6", startsAt: "2020-01-01T00:00:00Z", endsAt: "2030-01-01T00:00:00Z" },
        }),
      ])
        assert.equal(windowFor(s, raw), null);
    }
  } finally {
    if (prev !== undefined) process.env.BHN_EXPERIENCE_WINDOWS = prev;
  }
});

test("same fields survive draft transport, including the vehicle rental expense", () => {
  for (const stream of streams) {
    const a = {
      mobility: "Yes",
      housing: "Yes",
      travel: "Yes",
      VehicleRental: "101.05",
      Taxi: "11.02",
      kind: "Other",
      lease: "Other",
      shared: "Yes",
    };
    const questions = sections(stream, a, true).flatMap((g) => g.fields);
    for (const q of questions) assert.match(q.id, /^[a-zA-Z][a-zA-Z0-9]{0,39}$/);
    assert.equal(questions.find((q) => q.id === "VehicleRental")?.label, "Vehicle rental (CAD)");
    assert.equal(amounts(stream, cleanAnswers(stream, a, true)).travel, 112.07);
  }
});

test("conditional data, international holds and supervisor and reviewer requirements", () => {
  const base: Answers = {
    destination: "International",
    mobility: "No",
    housing: "Yes",
    housingAmount: "500",
    keywords: "1,2,3,4,5,6",
    summary: "example\n".repeat(51),
    reviewEmail1: "test@example.org",
    reviewEmail2: "TEST@example.org",
    home: "University of Toronto",
    host: "University of Toronto",
  };
  const e = errorsFor("long-term", base, [], true);
  for (const id of [
    "destination",
    "keywords",
    "summary",
    "reviewEmail2",
    "homeLetter",
    "hostLetter",
    "cv",
    "host",
    "compliance",
    "return",
  ])
    assert.ok(e[id], id);
  assert.equal(e.mobilitySignature, undefined);
  assert.equal(cleanAnswers("long-term", base, true).housingAmount, undefined);
  assert.equal(errorsFor("long-term", { ...base, securityRisk: "No" }, [], true).destination, undefined);
  assert.match(errorsFor("short-term", base, [], true).destination, /Protected B/);
  assert.equal(documents("short-term", base).length, 3);
  assert.deepEqual(documents("mobility", base), []);
  assert.deepEqual(
    documents("long-term", base).map((d) => d.slot),
    ["homeLetter", "hostLetter", "cv"],
  );
  assert.equal(
    errorsFor("short-term", { ...base, destination: "Within Canada" }, [], true).transfer,
    undefined,
  );
});

test("check duration, travel and accommodation independently", () => {
  const base = {
    months: "4",
    start: "2027-01-01",
    end: "2027-04-30",
    travel: "Yes",
    Rail: "2000",
    housing: "Yes",
    housingAmount: "8000",
    mobility: "Yes",
  };
  const errors = (more: Answers) => errorsFor("long-term", { ...base, ...more }, [], false);
  for (const key of ["travel", "housingAmount", "end"]) assert.equal(errors({})[key], undefined);
  assert.ok(errors({ Rail: "2000.01" }).travel);
  assert.ok(errors({ housingAmount: "8001" }).housingAmount);
  assert.ok(errors({ end: "2027-01-15" }).end);
  assert.ok(errors({ Rail: "-2" }).Rail);
  assert.ok(
    errorsFor("short-term", { ...base, checkIn: "2027-01-01", checkOut: "2027-02-02" }, [], true).checkOut,
  );
  assert.equal(amounts("long-term", { ...base, position: "Postdoctoral fellow" }).total, 26700);
});
