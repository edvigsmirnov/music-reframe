import assert from "node:assert/strict";
import { test } from "node:test";
import { randomOrder, spreadOrder } from "../../src/rules/shuffle.ts";
import { entry, named } from "../made-songs.ts";

/** Numbers that look random and are the same in every run. */
function numbers(seed: number) {
  let state = seed;
  return () => {
    state = (state * 1103515245 + 12345) % 2 ** 31;
    return state / 2 ** 31;
  };
}
const NOTHING_HEARD = new Set<string>();
const song = (id: string, artist: string) => entry(id, { artists: [named(artist)] }).song;
const ids = (songs: { videoId: string }[]) => songs.map(({ videoId }) => videoId);

test("a random order has every item once and leaves the given list as it was", () => {
  const items = Array.from({ length: 50 }, (_, index) => index);
  const mixed = randomOrder(items, numbers(3));
  assert.notDeepEqual(mixed, items);
  assert.deepEqual(new Set(mixed), new Set(items));
  assert.equal(mixed.length, 50);
  assert.equal(items[0], 0);
});

test("every item comes first about equally often", () => {
  const random = numbers(11);
  const firsts = Array.from({ length: 4000 }, () => randomOrder([0, 1, 2, 3], random)[0]);
  const counts = [0, 1, 2, 3].map((item) => firsts.filter((first) => first === item).length);
  const strayed = counts.filter((count) => count < 900 || count > 1100);
  assert.deepEqual(strayed, [], `first places: ${counts}`);
});

test("an artist comes again only after three others while enough others are left", () => {
  const artists = ["A", "B", "C", "D", "E"];
  const songs = artists.flatMap((artist) => [0, 1, 2, 3].map((number) => song(`${artist}${number}`, artist)));
  const ordered = spreadOrder(songs, NOTHING_HEARD, numbers(5)).map(({ videoId }) => videoId[0]);
  const close = ordered.slice(0, 12).filter((artist, place) => ordered.slice(place + 1, place + 4).includes(artist));
  assert.deepEqual(close, [], `order: ${ordered.join("")}`);
});

test("songs heard lately come after all others", () => {
  const songs = ["1", "2", "3", "4", "5", "6"].map((id) => song(id, `artist ${id}`));
  const ordered = ids(spreadOrder(songs, new Set(["2", "5"]), numbers(9)));
  assert.deepEqual(new Set(ordered.slice(-2)), new Set(["2", "5"]));
});

test("songs of one artist alone are all kept", () => {
  const songs = ["1", "2", "3", "4"].map((id) => song(id, "A"));
  assert.deepEqual(new Set(ids(spreadOrder(songs, NOTHING_HEARD, numbers(2)))), new Set(["1", "2", "3", "4"]));
});
