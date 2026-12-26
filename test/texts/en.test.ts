import assert from "node:assert/strict";
import { test } from "node:test";
import { texts } from "../../src/texts/en.ts";

for (const [kind, count, shown] of [
  ["album", 1, "1 album"],
  ["album", 2, "2 albums"],
  ["artist", 1_000, "1,000 artists"],
] as const) {
  test(`${count} of the kind ${kind} show as "${shown}"`, () => {
    assert.equal(texts.places(kind, count), shown);
  });
}
