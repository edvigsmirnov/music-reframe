import assert from "node:assert/strict";
import { test } from "node:test";
import { UnreadableAnswer } from "../../src/youtube/answer.ts";
import { readLibraryPlaces } from "../../src/youtube/library.ts";
import { readLibrarySongs, readMoreSongs } from "../../src/youtube/playlist.ts";
import { recordedAnswer, without } from "../answers.ts";

test("the library's songs are read without the row that shuffles them, and a token leads on", () => {
  const { items, next } = readLibrarySongs(recordedAnswer("signed-in-librarySongs")).songs;
  assert.deepEqual(
    items.map(({ entryId, song }) => [entryId, song.title, song.album?.id, song.seconds]),
    [
      ["id264#0", "text265", "MPREb_id269", 176],
      ["id274#1", "text275", "MPREb_id269", 248],
      ["id279#2", "text280", "MPREb_id269", 244],
    ],
  );
  assert.equal(next, "id355");
});

test("the next part of the library's songs goes on counting", () => {
  const { items, next } = readMoreSongs(recordedAnswer("signed-in-librarySongsNext"), 25);
  assert.deepEqual(
    items.map(({ entryId }) => entryId.replace(/^.*#/, "#")),
    ["#25", "#26", "#27", "#28"],
  );
  assert.equal(next, "id422");
});

test("a next part of the library's songs without its rows is reported, not read as the end", () => {
  assert.throws(
    () => readMoreSongs(without(recordedAnswer("signed-in-librarySongsNext"), "contents"), 25),
    UnreadableAnswer,
  );
});

test("the history gives the songs of all its days in one list", () => {
  const { items, next } = readLibrarySongs(recordedAnswer("signed-in-history")).songs;
  assert.deepEqual([items.length, items[0]?.song.title, items[4]?.song.title], [12, "text532", "text565"]);
  assert.equal(next, null);
});

test("an artist of the library is named by the id of the artist's own page", () => {
  const { items, next } = readLibraryPlaces(recordedAnswer("signed-in-libraryArtists"));
  const [first] = items;
  assert.ok(first && first.kind !== "album");
  assert.deepEqual(
    [first.kind, first.item.id, first.item.name, first.item.facts],
    ["artist", "id433", "text428", "11 word"],
  );
  assert.deepEqual([items.length, next], [4, "id457"]);
});

test("the next part of the library's artists is read the same way", () => {
  const { items, next } = readLibraryPlaces(recordedAnswer("signed-in-libraryArtistsNext"));
  assert.deepEqual([items.length, next], [4, "id500"]);
});

test("the followed artists are all there in one part", () => {
  const { items, next } = readLibraryPlaces(recordedAnswer("signed-in-followedArtists"));
  assert.deepEqual(
    items.map((each) => each.kind !== "album" && each.item.id),
    ["UCid267", "UCid504", "UCid508", "UCid512"],
  );
  assert.equal(next, null);
});

test("a library without albums has a message, and reads as empty", () => {
  assert.deepEqual(readLibraryPlaces(recordedAnswer("signed-in-libraryAlbums")), { items: [], next: null });
});

test("artists of the library that lead nowhere are reported, not read as empty", () => {
  const broken = without(recordedAnswer("signed-in-libraryArtists"), "pageType");
  assert.throws(() => readLibraryPlaces(broken), UnreadableAnswer);
});

for (const [name, read] of [
  ["librarySongs", readLibrarySongs],
  ["libraryArtists", readLibraryPlaces],
] as const) {
  for (const part of ["musicShelfRenderer", "sectionListRenderer", "flexColumns"]) {
    test(`the answer ${name} without ${part} is reported, not read as empty`, () => {
      assert.throws(() => read(without(recordedAnswer(`signed-in-${name}`), part)), UnreadableAnswer);
    });
  }
}
