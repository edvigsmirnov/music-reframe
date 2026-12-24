import assert from "node:assert/strict";
import { test } from "node:test";
import { type Copy, duplicateGroups, suggestedFirst } from "../../src/rules/duplicates.ts";
import type { Song } from "../../src/youtube/types.ts";
import { entry, named } from "../made-songs.ts";

const row = (id: string, title: string, facts: Partial<Song> = {}) =>
  entry(id, { title, artists: [named("Radiohead")], ...facts });
const nameOf = ({ playlistId, number }: Copy) => `${playlistId}${number}`;
const found = (...[lists, isAcross]: Parameters<typeof duplicateGroups>) =>
  duplicateGroups(lists, isAcross).map(({ copies }) => copies.map(nameOf));

const lists = [
  { id: "A", entries: [row("1", "Creep"), row("2", "Lucky"), row("3", "Creep (Official Video)")] },
  { id: "B", entries: [row("4", "Lucky"), row("5", "Creep (Live)")] },
];
const copiesOf = (first: Partial<Song>, second: Partial<Song>): Copy[] =>
  [first, second].map((facts, index) => ({
    playlistId: "A",
    entry: row(String(index + 1), "Creep", facts),
    number: index + 1,
  }));

test("inside a playlist, versions of one song form a group", () => {
  assert.deepEqual(found(lists, false), [["A1", "A3"]]);
});

test("across playlists, a song in two of them forms a group too", () => {
  assert.deepEqual(found(lists, true), [
    ["A1", "A3"],
    ["A2", "B1"],
  ]);
});

test("rows without an artist are the same only when they play the same", () => {
  const nameless = (id: string, videoId: string) => entry(id, { title: "Deleted video", videoId });
  const entries = [nameless("1", "x"), nameless("2", "y"), nameless("3", "x")];
  assert.deepEqual(found([{ id: "A", entries }], false), [["A1", "A3"]]);
});

test("the copy from the larger release is suggested to keep", () => {
  const sizes: Record<string, number> = { "1": 1, "2": 12 };
  const ordered = suggestedFirst(copiesOf({}, {}), ({ videoId }) => sizes[videoId] ?? 0);
  assert.deepEqual(ordered.map(nameOf), ["A2", "A1"]);
});

test("a copy that cannot be played is not suggested to keep", () => {
  const ordered = suggestedFirst(copiesOf({ isAvailable: false }, {}), () => 0);
  assert.deepEqual(ordered.map(nameOf), ["A2", "A1"]);
});

test("between equal copies the first one is suggested to keep", () => {
  assert.deepEqual(suggestedFirst(copiesOf({}, {}), () => 5).map(nameOf), ["A1", "A2"]);
});
