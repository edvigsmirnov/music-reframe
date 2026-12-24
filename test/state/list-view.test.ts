import assert from "node:assert/strict";
import { test } from "node:test";
import { signal } from "@preact/signals";
import { Albums } from "../../src/library/albums.ts";
import type { PlaylistState } from "../../src/library/playlists.ts";
import { YouTubeMusic } from "../../src/library/youtube-music.ts";
import { ListView } from "../../src/state/list-view.ts";
import type { Entry, Song } from "../../src/youtube/types.ts";
import { entry } from "../made-songs.ts";
import { MemoryStore } from "../memory-store.ts";
import { PretendYouTube } from "../pretend/pretend-youtube.ts";

function open(ids: string[], facts: Partial<Song> = {}) {
  const stateOf = (entries: Entry[]): PlaylistState => ({
    playlist: {
      id: "PL",
      title: "",
      cover: null,
      isOwn: true,
      privacy: null,
      description: "",
      collaborators: null,
      songCount: null,
      entries,
    },
    isComplete: true,
    problem: null,
  });
  const content = signal(stateOf(ids.map((id) => entry(id, facts))));
  const albums = new Albums(new YouTubeMusic(new PretendYouTube()), new MemoryStore(), "account");
  const read = async () => {};
  const list = { content, open: read, openStart: read, read };
  const view = new ListView({ kind: "playlist", id: "PL" }, list, albums);
  const arrive = (more: string[]) => {
    content.value = stateOf([...ids, ...more].map((id) => entry(id)));
  };
  return { view, arrive, albums };
}

const idsOf = (rows: { entry: Entry }[]) => rows.map(({ entry: { entryId } }) => entryId);

test("the filter keeps the matching songs with their numbers in the list", () => {
  const { view } = open(["red", "blue", "dark red"]);
  view.filter.value = " RED ";
  assert.deepEqual(
    view.rows.value.map(({ entry: { entryId }, number }) => [entryId, number]),
    [
      ["red", 1],
      ["dark red", 3],
    ],
  );
});

test("a kept arrangement takes in new songs and leaves out later changes of filter and order", () => {
  const { view, arrive } = open(["c", "a"]);
  view.sortBy("title");
  const rows = view.keepArrangement();
  view.filter.value = "c";
  view.sortBy("title");
  arrive(["b"]);
  assert.deepEqual(idsOf(rows()), ["a", "b", "c"]);
  assert.deepEqual(idsOf(view.rows.value), ["c"]);
});

test("the sorting to save has all rows, also those the filter hides", () => {
  const { view } = open(["c", "a", "b"]);
  assert.equal(view.sortedIds(), null);
  view.filter.value = "b";
  view.sortBy("title");
  assert.deepEqual(view.sortedIds(), ["a", "b", "c"]);
});

test("an album that cannot be read does not hold up the order by year", async () => {
  const album = { id: "MPREb_unknown", name: "Lost" };
  const { view, albums } = open(["a"], { album });
  await albums.read(album.id);
  assert.notEqual(albums.album(album.id).value.problem, null);
  view.sortBy("year");
  assert.equal(view.yearProgress.value, null);
});

test("a selection extends from the last chosen row, in both directions", () => {
  const { view } = open(["a", "b", "c", "d"]);
  view.select(2);
  view.select(3, { extend: true });
  assert.deepEqual(view.selected.value, new Set(["c", "d"]));
  view.select(1, { extend: true });
  assert.deepEqual(view.selected.value, new Set(["b", "c"]));
});

test("a toggled row joins the selection and leaves it again", () => {
  const { view } = open(["a", "b", "c"]);
  view.select(0);
  view.select(2, { toggle: true });
  assert.deepEqual(view.selected.value, new Set(["a", "c"]));
  view.select(0, { toggle: true });
  assert.deepEqual(view.selected.value, new Set(["c"]));
});

for (const [id, songs] of [
  ["a", ["a", "c"]],
  ["b", ["b"]],
] as const) {
  test(`with the rows a and c selected, the row ${id} stands for the songs ${songs}`, () => {
    const { view } = open(["a", "b", "c"]);
    view.select(0);
    view.select(2, { toggle: true });
    assert.deepEqual(
      view.entriesWith(entry(id)).map(({ song }) => song.videoId),
      songs,
    );
  });
}

for (const [removed, marked] of [
  [[1], "c"],
  [[1, 2], "d"],
  [[1, 2, 3], "a"],
  [[2, 3], "b"],
] as const) {
  test(`with the mark on b, it stands on ${marked} once the rows ${removed} leave`, () => {
    const ids = ["a", "b", "c", "d"];
    const { view } = open(ids);
    view.select(1);
    view.leave(removed.map((index) => entry(ids[index] as string)));
    assert.equal(view.focusedId.value, marked);
  });
}

test("rows that leave are not selected any more, the others stay selected", () => {
  const { view } = open(["a", "b", "c"]);
  view.selectAll();
  view.leave([entry("b")]);
  assert.deepEqual([...view.selected.value], ["a", "c"]);
});

const moves: [from: number | null, offset: number, to: number][] = [
  [null, 1, 0],
  [1, 1, 2],
  [2, 1, 2],
  [0, -1, 0],
];
for (const [from, offset, to] of moves) {
  test(`the mark moves by ${offset} from ${from === null ? "nowhere" : `row ${from}`} to row ${to}`, () => {
    const { view } = open(["a", "b", "c"]);
    if (from !== null) view.select(from);
    view.moveFocus(offset, false);
    assert.equal(view.focusedIndex(), to);
  });
}
