import assert from "node:assert/strict";
import test from "node:test";
import { intakeCloseKey, isIntakeClosed, parseIntakeClose } from "../../src/lib/equip/intake-close";

// The VentureConnect December 2026 window: closes Thursday Dec 11 at
// 12:00 PM Eastern. Eastern Standard Time is UTC-5 in December.
const ROW = JSON.stringify({ closesAt: "2026-12-11T17:00:00.000Z", note: "December 4–11, 2026 window" });
const NOON_EASTERN = new Date("2026-12-11T12:00:00-05:00");

test("noon Eastern on Dec 11 is 17:00 UTC", () => {
  assert.equal(NOON_EASTERN.toISOString(), "2026-12-11T17:00:00.000Z");
  assert.equal(parseIntakeClose(ROW)?.closesAt.getTime(), NOON_EASTERN.getTime());
});

test("open before noon Eastern, closed at noon and after", () => {
  const close = parseIntakeClose(ROW);
  assert.equal(isIntakeClosed(close, new Date("2026-12-04T15:00:00.000Z")), false, "opening day");
  assert.equal(isIntakeClosed(close, new Date("2026-12-11T16:59:59.999Z")), false, "1 ms before noon ET");
  assert.equal(isIntakeClosed(close, new Date("2026-12-11T17:00:00.000Z")), true, "exactly noon ET");
  assert.equal(isIntakeClosed(close, new Date("2026-12-11T17:00:00.001Z")), true, "1 ms after");
  assert.equal(isIntakeClosed(close, new Date("2026-12-28T16:00:00.000Z")), true, "stays closed through the next scheduled round");
});

test("no row, or a row that can't be read, closes nothing", () => {
  const after = new Date("2026-12-12T00:00:00.000Z");
  for (const bad of [null, undefined, "", "not json", "{}", '{"closesAt":42}', '{"closesAt":"someday"}']) {
    assert.equal(parseIntakeClose(bad), null, String(bad));
    assert.equal(isIntakeClosed(parseIntakeClose(bad), after), false, String(bad));
  }
});

test("each stream has its own row, so closing VentureConnect leaves the others alone", () => {
  assert.equal(intakeCloseKey("venture_connect"), "equip.intakeClose.venture_connect");
  assert.notEqual(intakeCloseKey("venture_lift"), intakeCloseKey("venture_connect"));
  assert.notEqual(intakeCloseKey("innovation_fellowship"), intakeCloseKey("venture_connect"));
});
