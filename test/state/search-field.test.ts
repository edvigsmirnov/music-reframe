import assert from "node:assert/strict";
import { afterEach, mock, test } from "node:test";
import { SearchField } from "../../src/state/search-field.ts";
import type { Suggestions } from "../../src/youtube/search.ts";

afterEach(() => mock.timers.reset());

function setUp() {
  mock.timers.enable({ apis: ["setTimeout"] });
  const asked: { typed: string; answer: (phrases: string[]) => Promise<void> }[] = [];
  const searched: string[] = [];
  const chosen: string[] = [];
  const field = new SearchField({
    suggest: (typed) =>
      new Promise<Suggestions>((resolve) => {
        const answer = async (phrases: string[]) => {
          resolve({ phrases, results: [] });
          await new Promise((settled) => setImmediate(settled));
        };
        asked.push({ typed, answer });
      }),
    ownPlaylists: (typed) =>
      typed.startsWith("ra") ? [{ id: "PLrain", title: "Rain", cover: null, songCount: null }] : [],
    search: (typed) => searched.push(typed),
    choose: (suggestion) => chosen.push(suggestion.kind),
  });
  const pause = () => mock.timers.tick(1000);
  return { field, asked, searched, chosen, pause };
}

test("a pause in typing asks once, for the last text", () => {
  const { field, asked, pause } = setUp();
  field.type("r");
  field.type("ra");
  pause();
  assert.deepEqual(
    asked.map(({ typed }) => typed),
    ["ra"],
  );
});

test("own playlists stand before the phrases of YouTube Music", async () => {
  const { field, asked, pause } = setUp();
  field.type("ra");
  pause();
  await asked[0]?.answer(["rainbow"]);
  assert.deepEqual(
    field.suggestions.value.map(({ kind }) => kind),
    ["own playlist", "phrase"],
  );
});

test("an answer for an earlier text is left out", async () => {
  const { field, asked, pause } = setUp();
  field.type("x");
  pause();
  field.type("xy");
  pause();
  await asked[1]?.answer(["xylophone"]);
  await asked[0]?.answer(["xerox"]);
  assert.deepEqual(field.suggestions.value, [{ kind: "phrase", phrase: "xylophone" }]);
});

test("the arrows go round through the suggestions and the field", async () => {
  const { field, asked, pause } = setUp();
  field.type("x");
  pause();
  await asked[0]?.answer(["one", "two"]);
  const places = [1, 1, 1, -1].map((step) => {
    field.move(step as 1 | -1);
    return field.marked.value;
  });
  assert.deepEqual(places, [0, 1, -1, 1]);
});

test("confirming searches for the text, or for the marked phrase, and closes the suggestions", async () => {
  const { field, asked, searched, pause } = setUp();
  field.type(" x ");
  pause();
  await asked[0]?.answer(["one"]);
  field.confirm();
  assert.equal(field.isOpen.value, false);
  field.move(1);
  field.confirm();
  assert.deepEqual(searched, ["x", "one"]);
  assert.equal(field.typed.value, "one");
});

test("confirming a marked playlist opens it instead of searching", () => {
  const { field, searched, chosen } = setUp();
  field.type("ra");
  field.move(1);
  field.confirm();
  assert.deepEqual([searched, chosen], [[], ["own playlist"]]);
});

test("a marked playlist stays marked when the answer arrives", async () => {
  const { field, asked, searched, chosen, pause } = setUp();
  field.type("ra");
  pause();
  field.move(1);
  await asked[0]?.answer(["rainbow"]);
  field.confirm();
  assert.deepEqual([searched, chosen], [[], ["own playlist"]]);
});

test("a marked phrase loses its mark when the answer replaces it", async () => {
  const { field, asked, pause } = setUp();
  field.type("x");
  pause();
  await asked[0]?.answer(["xerox"]);
  field.type("xy");
  pause();
  field.move(1);
  await asked[1]?.answer(["xylophone"]);
  assert.equal(field.marked.value, -1);
});

test("an empty field searches for nothing", () => {
  const { field, searched } = setUp();
  field.type("  ");
  assert.equal(field.confirm(), false);
  assert.deepEqual(searched, []);
});
