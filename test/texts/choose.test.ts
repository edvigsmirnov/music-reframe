import assert from "node:assert/strict";
import { test } from "node:test";
import { chooseLanguage } from "../../src/texts/choose.ts";
import { en } from "../../src/texts/languages/en.ts";

for (const [pageTag, tag] of [
  ["en", "en"],
  ["en-GB", "en-GB"],
  ["en-IN", "en-IN"],
] as const) {
  test(`a page in ${pageTag} gets the English list with the numbers and dates of ${tag}`, () => {
    assert.deepEqual(chooseLanguage(pageTag), { language: en, tag });
  });
}

for (const [name, pageTag] of [
  ["in a language without a list", "ar-EG"],
  ["without a language", ""],
] as const) {
  test(`a page ${name} gets English with English numbers and dates`, () => {
    assert.deepEqual(chooseLanguage(pageTag), { language: en, tag: "en" });
  });
}
