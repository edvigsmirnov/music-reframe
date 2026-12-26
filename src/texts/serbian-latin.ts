import type { Language } from "./language.ts";

const LATIN_LETTERS: Readonly<Record<string, string>> = {
  а: "a",
  б: "b",
  в: "v",
  г: "g",
  д: "d",
  ђ: "đ",
  е: "e",
  ж: "ž",
  з: "z",
  и: "i",
  ј: "j",
  к: "k",
  л: "l",
  љ: "lj",
  м: "m",
  н: "n",
  њ: "nj",
  о: "o",
  п: "p",
  р: "r",
  с: "s",
  т: "t",
  ћ: "ć",
  у: "u",
  ф: "f",
  х: "h",
  ц: "c",
  ч: "č",
  џ: "dž",
  ш: "š",
};

function latinLetter(letter: string): string {
  const small = letter.toLowerCase();
  const latin = LATIN_LETTERS[small];
  if (!latin) return letter;
  return letter === small ? latin : latin.charAt(0).toUpperCase() + latin.slice(1);
}

type Tree = { readonly [key: string]: string | Tree };

function treeInLatin(tree: Tree): Tree {
  return Object.fromEntries(
    Object.entries(tree).map(([key, value]) => [
      key,
      typeof value === "string" ? value.replace(/\p{Script=Cyrillic}/gu, latinLetter) : treeInLatin(value),
    ]),
  );
}

/** The Serbian list `serbian`, written in Cyrillic, with the same texts in Latin letters. */
export function serbianInLatin(serbian: Language): Language {
  return treeInLatin(serbian as Tree) as Language;
}
