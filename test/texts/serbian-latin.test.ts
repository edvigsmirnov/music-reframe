import assert from "node:assert/strict";
import { test } from "node:test";
import { LANGUAGES } from "../../src/texts/choose.ts";
import { sr } from "../../src/texts/languages/sr.ts";
import { serbianInLatin } from "../../src/texts/serbian-latin.ts";

for (const [cyrillic, latin] of [
  ["Следећа песма: {title}", "Sledeća pesma: {title}"],
  ["Љубав, Његош и Џез", "Ljubav, Njegoš i Džez"],
  ["љубав, коњ и џез", "ljubav, konj i džez"],
  ["Ђорђе чува жуту шољу", "Đorđe čuva žutu šolju"],
  ["YouTube Music-у", "YouTube Music-u"],
] as const) {
  test(`"${cyrillic}" in Latin letters is "${latin}"`, () => {
    assert.equal(serbianInLatin({ ...sr, brand: cyrillic }).brand, latin);
  });
}

test("the Serbian list in Latin letters has no Cyrillic letter left", () => {
  const texts = JSON.stringify(LANGUAGES["sr-Latn"]);
  assert.deepEqual(texts.match(/\p{Script=Cyrillic}/gu), null);
});
