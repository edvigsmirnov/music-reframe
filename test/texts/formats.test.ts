import assert from "node:assert/strict";
import { test } from "node:test";
import { formatsOf } from "../../src/texts/formats.ts";

const EVENING = new Date(2026, 4, 31, 18, 5);
/** A tag that no language has, as the browser sees a language it does not know. */
const UNKNOWN = "xx";

for (const [tag, number] of [
  ["en", "12,345"],
  ["de-DE", "12.345"],
  ["mr-IN", "12,345"],
  [UNKNOWN, "12\u00a0345"],
] as const) {
  test(`12345 in ${tag} is ${number}`, () => {
    assert.equal(formatsOf(tag).number(12_345), number);
  });
}

for (const [tag, date] of [
  ["en", "May 31, 2026"],
  ["de-DE", "31.05.2026"],
  ["th-TH", "31 พ.ค. 2026"],
  [UNKNOWN, "2026-05-31"],
] as const) {
  test(`the last day of May 2026 in ${tag} is ${date}`, () => {
    assert.equal(formatsOf(tag).date(EVENING), date);
  });
}

test("a time in a language the browser does not know has only digits and signs", () => {
  assert.equal(formatsOf(UNKNOWN).dateAndTime(EVENING), "2026-05-31 18:05");
});
