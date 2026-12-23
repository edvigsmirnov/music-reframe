import assert from "node:assert/strict";
import { test } from "node:test";
import { ageOf, dayAt, daysBefore, yearBefore } from "../../src/rules/days.ts";

test("the day of a moment is the one where the user is", () => {
  assert.equal(dayAt(new Date(2026, 0, 5, 23, 59).getTime()), "2026-01-05");
});

for (const [day, before] of [
  ["2026-12-23", "2025-12-23"],
  ["2028-02-29", "2027-03-01"],
] as const) {
  test(`one year before ${day} is ${before}`, () => assert.equal(yearBefore(day), before));
}

test("days are counted over the end of a year", () => assert.equal(daysBefore("2027-01-02", "2026-12-30"), 3));

for (const [day, age] of [
  ["2026-12-24", "week"],
  ["2026-12-17", "week"],
  ["2026-12-16", "month"],
  ["2026-11-23", "month"],
  ["2026-11-22", "earlier"],
] as const) {
  test(`${day} counts as "${age}" on 2026-12-23`, () => assert.equal(ageOf(day, "2026-12-23"), age));
}
