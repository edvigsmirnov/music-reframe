import assert from "node:assert/strict";
import { test } from "node:test";
import { playlistTable } from "../../src/rules/playlist-table.ts";
import { isDeletedVideo, readEntry } from "../../src/youtube/song.ts";
import type { Song } from "../../src/youtube/types.ts";
import { entry, named } from "../made-songs.ts";
import { column, runs } from "../pretend/answers.ts";

const HEADS = "Playlist,Title,Artists,Album,Length,Address";
const ADDRESS = "https://music.youtube.com/watch?v=v1";

/** The row of a playlist's only song, as the file holds it. */
function rowOf(title: string, facts: Partial<Song>): string {
  const [, row = "no row"] = playlistTable([{ title, entries: [entry("v1", facts)] }], isDeletedVideo).split("\r\n");
  return row;
}

test("each song of each playlist has a row under the heads, in its order", () => {
  const playlists = [
    { title: "Rain", entries: [entry("a"), entry("b")] },
    { title: "Sun", entries: [entry("a")] },
  ];
  const address = "https://music.youtube.com/watch?v=";
  assert.equal(
    playlistTable(playlists, isDeletedVideo),
    `\uFEFF${HEADS}\r\nRain,a,,,,${address}a\r\nRain,b,,,,${address}b\r\nSun,a,,,,${address}a\r\n`,
  );
});

test("an empty playlist adds no row", () => {
  assert.equal(playlistTable([{ title: "Rain", entries: [] }], isDeletedVideo), `\uFEFF${HEADS}\r\n`);
});

test("a row tells the artists, the album and the length", () => {
  const facts = { title: "Creep", artists: [named("Radiohead")], album: named("Pablo Honey"), seconds: 239 };
  assert.equal(rowOf("Rain", facts), `Rain,Creep,Radiohead,Pablo Honey,3:59,${ADDRESS}`);
});

test("a deleted video has no address", () => {
  const row = { flexColumns: [column(runs({ text: "[Deleted video]" }))] };
  const deleted = readEntry({ musicResponsiveListItemRenderer: row }, 0);
  const [, line] = playlistTable([{ title: "Rain", entries: [deleted] }], isDeletedVideo).split("\r\n");
  assert.equal(line, "Rain,[Deleted video],,,,");
});

for (const [name, title, cell] of [
  ["a comma", "Hello, Goodbye", '"Hello, Goodbye"'],
  ["quotes", 'The "Fun" Song', '"The ""Fun"" Song"'],
  ["a line break", "One\nTwo", '"One\nTwo"'],
  ["another alphabet", "Дощ", "Дощ"],
  ["= first", "=1+1", "'=1+1"],
  ["+ first", "+44", "'+44"],
  ["- first", "-", "'-"],
  ["@ first", "@SUM(1)", "'@SUM(1)"],
  ["= first and a comma", "=A1,B1", `"'=A1,B1"`],
  ["= later", "E=mc2", "E=mc2"],
] as const) {
  test(`a title with ${name} is written as ${JSON.stringify(cell)}`, () => {
    const table = playlistTable([{ title: "Rain", entries: [entry("v1", { title })] }], isDeletedVideo);
    assert.equal(table.split("\r\n")[1], `Rain,${cell},,,,${ADDRESS}`);
  });
}

test("several artists share one cell", () => {
  assert.equal(rowOf("Rain", { artists: [named("A"), named("B")] }), `Rain,v1,"A, B",,,${ADDRESS}`);
});
