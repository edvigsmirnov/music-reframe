import assert from "node:assert/strict";
import { test } from "node:test";
import { LANGUAGES } from "../../src/texts/choose.ts";
import type { Language } from "../../src/texts/language.ts";
import { en } from "../../src/texts/languages/en.ts";

/** Whole numbers whose forms differ in some language. */
const COUNTS = [...Array(201).keys(), 1_000, 1_000_000];

type Tree = { readonly [key: string]: string | Tree };

/** Each text by its path, such as "kinds.album"; a text with plural forms has a path for each form. */
function textsByPath(tree: Tree, above = ""): Map<string, string> {
  return new Map(
    Object.entries(tree).flatMap(([key, value]) =>
      typeof value === "string" ? [[above + key, value] as const] : [...textsByPath(value, `${above}${key}.`)],
    ),
  );
}

const namesIn = (text: string) => [...new Set(text.match(/\{\w+\}/g))].sort();

const english = textsByPath(en);
const isPlural = (path: string) => english.has(`${path}.other`);

/** The path of the English text that a text of another language stands for. */
function englishPath(path: string): string {
  const parent = path.slice(0, path.lastIndexOf("."));
  return isPlural(parent) ? `${parent}.other` : path;
}

/** The paths that a language needs: those of the English list, with the plural forms of its own numbers. */
function neededPaths(code: string): Set<string> {
  const plurals = new Intl.PluralRules(code);
  const forms = [...new Set(COUNTS.map((count) => plurals.select(count)))];
  return new Set(
    [...english.keys()].flatMap((path) => {
      const parent = path.slice(0, path.lastIndexOf("."));
      return isPlural(parent) ? forms.map((form) => `${parent}.${form}`) : [path];
    }),
  );
}

for (const [code, language] of Object.entries<Language>(LANGUAGES)) {
  const texts = textsByPath(language as Tree);

  test(`the list "${code}" has every text, in each plural form its numbers need`, () => {
    assert.deepEqual(new Set(texts.keys()), neededPaths(code));
  });

  test(`no text of the list "${code}" is empty`, () => {
    assert.deepEqual(
      [...texts].filter(([, text]) => !text.trim()).map(([path]) => path),
      [],
    );
  });

  test(`the texts of the list "${code}" name the same values as the English ones`, () => {
    assert.deepEqual(
      [...texts].map(([path, text]) => [path, namesIn(text)]),
      [...texts.keys()].map((path) => [path, namesIn(english.get(englishPath(path)) ?? "")]),
    );
  });
}
