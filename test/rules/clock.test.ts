import assert from "node:assert/strict";
import { test } from "node:test";
import { clock } from "../../src/rules/clock.ts";

const lengths: [seconds: number, shown: string][] = [
  [0, "0:00"],
  [185.9, "3:05"],
  [3599, "59:59"],
  [3600, "1:00:00"],
  [3723, "1:02:03"],
];
for (const [seconds, shown] of lengths) {
  test(`${seconds} seconds show as ${shown}`, () => {
    assert.equal(clock(seconds), shown);
  });
}
