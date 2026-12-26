import assert from "node:assert/strict";
import { test } from "node:test";
import { widthInDigits } from "../../src/rules/text-width.ts";

for (const [text, width] of [
  ["", 0],
  ["Björk 7", 7],
  ["米津玄師", 8],
  ["ずっと。", 8],
  ["방탄 BTS", 8],
  ["𠮷野", 4],
  ["🎵", 2],
] as const) {
  test(`"${text}" is as wide as ${width} digits`, () => {
    assert.equal(widthInDigits(text), width);
  });
}
