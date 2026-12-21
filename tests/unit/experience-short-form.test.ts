import assert from "node:assert/strict";
import test from "node:test";
import { sections } from "@/lib/experience/applications";
import { errorsFor } from "@/lib/experience/validation";
import { INSTITUTIONS } from "@/lib/equip/institutions";

test("short placements list and validate all 41 partners; long placements still use 14", () => {
  const home = (stream: "short-term" | "long-term") =>
    sections(stream, {}, false).flatMap(g => g.fields).find(f => f.id === "home")!.options!;
  assert.equal(home("long-term").length, 14);
  assert.equal(new Set(home("short-term")).size, 41);
  for (const { name } of INSTITUTIONS) {
    assert.equal(errorsFor("short-term", { home: name }, [], false).home, undefined);
  }
  assert.ok(errorsFor("short-term", { home: "Unknown" }, [], false).home);
});

test("short placements require a valid end after the start and within one month", () => {
  const check = (end: string) => errorsFor("short-term", { start: "2027-02-03", end }, [], false).end;
  for (const end of ["2027-02-02", "2027-02-03", "2027-02-29", "2027-03-04"]) assert.ok(check(end));
  assert.equal(check("2027-03-03"), undefined);
});
