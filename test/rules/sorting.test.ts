import assert from "node:assert/strict";
import { test } from "node:test";
import { type FactsOf, nextSort, type Sort, sortEntries } from "../../src/rules/sorting.ts";
import type { Entry } from "../../src/youtube/types.ts";
import { entry, named } from "../made-songs.ts";

const noFacts: FactsOf = () => null;
const sorted = (entries: Entry[], sort: Sort, factsOf = noFacts) =>
  sortEntries(
    entries.map((each, index) => ({ entry: each, number: index + 1 })),
    sort,
    factsOf,
  ).map(({ entry: { entryId } }) => entryId);

test("a column goes from ascending to descending to the list's own order", () => {
  const ascending = nextSort(null, "title");
  const descending = nextSort(ascending, "title");
  assert.deepEqual(ascending, { column: "title", isDescending: false });
  assert.deepEqual(descending, { column: "title", isDescending: true });
  assert.equal(nextSort(descending, "title"), null);
});

test("another column starts ascending", () => {
  assert.deepEqual(nextSort({ column: "title", isDescending: true }, "time"), { column: "time", isDescending: false });
});

test("titles sort without regard to case, and numbers in them by value", () => {
  const entries = ["song 10", "Song 9", "alone"].map((title) => entry(title));
  assert.deepEqual(sorted(entries, { column: "title", isDescending: false }), ["alone", "Song 9", "song 10"]);
});

const timeOrders: [isDescending: boolean, order: string[]][] = [
  [false, ["short", "long", "unknown"]],
  [true, ["long", "short", "unknown"]],
];
for (const [isDescending, order] of timeOrders) {
  test(`a song without a length comes last when times go ${isDescending ? "down" : "up"}`, () => {
    const entries = [entry("unknown"), entry("long", { seconds: 300 }), entry("short", { seconds: 100 })];
    assert.deepEqual(sorted(entries, { column: "time", isDescending }), order);
  });
}

test("songs of one artist stay in the track order of their album when the artists go down", () => {
  const album = { id: "MPREone", name: "One" };
  const entries = [
    entry("a", { artists: [named("Abba")] }),
    entry("second", { artists: [named("Zappa")], album }),
    entry("first", { artists: [named("Zappa")], album }),
  ];
  const factsOf: FactsOf = () => ({
    year: 2001,
    tracks: [
      { videoId: "first", title: "first" },
      { videoId: "second", title: "second" },
    ],
  });
  assert.deepEqual(sorted(entries, { column: "artist", isDescending: true }, factsOf), ["first", "second", "a"]);
});
