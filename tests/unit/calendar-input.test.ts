import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import ts from "typescript";
import { calendarBounds, dateBounds, dateTimeBounds, isFourDigitYear, normalizeFourDigitDate, yearDigits } from "../../src/lib/calendar-input";
import { equipDateError } from "../../src/lib/equip/calendar-dates";

test("calendar limits preserve the month, day, time, and empty and normal values", () => {
  assert.equal(calendarBounds("date"), dateBounds);
  assert.equal(dateBounds.max, "9999-12-31");
  assert.equal(calendarBounds("datetime-local"), dateTimeBounds);
  assert.equal(dateTimeBounds.max, "9999-12-31T23:59");
  for (const type of ["text", "number", "email", "time", undefined]) {
    assert.deepEqual(calendarBounds(type), {});
  }
  for (const suffix of ["-02-29", "-02-29T14:09", "-02-29T14:09:09.250"]) {
    for (const year of ["2024", "20245", "202456"]) {
      assert.equal(normalizeFourDigitDate(year + suffix), "2024" + suffix);
    }
  }
  assert.equal(normalizeFourDigitDate(""), "");
});

test("year-only fields accept partial typing but only complete years on save", () => {
  assert.equal(yearDigits("202610"), "2026");
  assert.equal(yearDigits("2a0"), "20");
  assert.equal(yearDigits(""), "");
  assert.ok(isFourDigitYear("2026"));
  for (const year of ["0000", "026", "20267", "202699", "1e03", ""]) assert.ok(!isFourDigitYear(year));
});

test("every native calendar field has a year ceiling, even on new forms", () => {
  const missing: string[] = [];
  for (const path of readdirSync("src", { recursive: true, encoding: "utf8" })) {
    if (!path.endsWith(".tsx")) continue;
    const source = readFileSync(resolve("src", path), "utf8");
    if (!/["']date(time-local)?["']/.test(source)) continue;
    const file = ts.createSourceFile(path, source, ts.ScriptTarget.Latest, false);
    function visit(node: ts.Node) {
      if (ts.isJsxSelfClosingElement(node) || ts.isJsxOpeningElement(node)) {
        const attributes = node.attributes.getText(file);
        if (node.tagName.getText(file) === "input" &&
          /\btype\s*=\s*["']date(time-local)?["']/.test(attributes) &&
          !/\b(dateBounds|dateTimeBounds)\b|\bmax=/.test(attributes)) {
          missing.push(path + ":" + (file.getLineAndCharacterOfPosition(node.getStart(file)).line + 1));
        }
      }
      ts.forEachChild(node, visit);
    }
    visit(file);
  }
  assert.deepEqual(missing, []);
});

test("EQUIP rejects invalid dates in structured fields, not prose or incomplete drafts", () => {
  assert.equal(equipDateError({ signatureDate: "", ip: {}, planTimeline: [{}], eventDates: "April 1-2, 2027" }), null);
  for (const value of ["202456-01-10", "12027-05-10", "2026-02-29", "2025-13-02", "2026-1-1"]) {
    for (const form of [
      { signatureDate: value }, { ip: { inventionDisclosureDate: value } },
      { ip: { fullPatentDate: value } }, { ip: { provisionalPatentDate: value } },
      { ip: { licensedTechnologyDate: value } }, { companyIncorporationDate: value },
      { planTimeline: [{ completionDate: value }] }, { founderSignatureDate: value },
      { previousFunding: [{ date: value }] }, { fellowshipMilestones: [{ targetDate: value }] },
      { internshipStartDate: value }, { graduationDate: value },
    ]) assert.match(equipDateError(form) ?? "", /four-digit year/);
  }
  assert.equal(equipDateError({ ip: { inventionDisclosureDate: "2024-02-29" } }), null);
});
