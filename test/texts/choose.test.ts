import assert from "node:assert/strict";
import { test } from "node:test";
import { chooseLanguage } from "../../src/texts/choose.ts";
import { en } from "../../src/texts/languages/en.ts";

/** A list for each of these codes; only the brand tells them apart. */
const LISTS = Object.fromEntries(
  ["en", "es", "es-419", "no", "sr", "sr-Latn", "zh-CN", "zh-HK", "zh-TW"].map((code) => [
    code,
    { ...en, brand: code },
  ]),
);

for (const [pageTag, code] of [
  ["es-ES", "es"],
  ["es-419", "es-419"],
  ["es-US", "es-419"],
  ["nb-NO", "no"],
  ["sr-Cyrl-RS", "sr"],
  ["sr-Latn-RS", "sr-Latn"],
  ["zh-Hans-CN", "zh-CN"],
  ["zh-Hant-HK", "zh-HK"],
  ["zh-Hant-TW", "zh-TW"],
] as const) {
  test(`a page in ${pageTag} gets the list "${code}" with its own numbers and dates`, () => {
    assert.deepEqual(chooseLanguage(pageTag, LISTS), { language: LISTS[code], tag: pageTag });
  });
}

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
