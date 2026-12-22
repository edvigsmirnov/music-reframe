import assert from "node:assert/strict";
import { test } from "node:test";
import { UnreadableAnswer } from "../../src/youtube/answer.ts";
import { readMoreSongs, readPlaylist } from "../../src/youtube/playlist.ts";
import { readArtists, readEntry, readSeconds } from "../../src/youtube/song.ts";
import { recordedAnswer, without } from "../answers.ts";

const publicPlaylist = recordedAnswer("signed-out-playlist");

test("a public playlist gives its title, its songs and the way to the next ones", () => {
  const playlist = readPlaylist(publicPlaylist);
  assert.equal(playlist.title, "text89");
  assert.equal(playlist.isOwn, false);
  assert.equal(playlist.privacy, null);
  assert.equal(playlist.songs.items.length, 6);
  assert.equal(playlist.songs.next, "id80");
});

test("a song row gives the entry, the artist with its page and the length", () => {
  const [first] = readPlaylist(publicPlaylist).songs.items;
  assert.deepEqual(first, {
    entryId: "id18",
    song: {
      videoId: "id17",
      title: "text19",
      artists: [{ id: "UCid21", name: "text20" }],
      album: null,
      seconds: 360,
      cover: "https://example.invalid/picture",
      like: "none",
      isAvailable: true,
    },
  });
});

test("the next part of a playlist gives more songs with ids of their own", () => {
  const more = readMoreSongs(recordedAnswer("signed-out-playlistNext"), 100);
  assert.equal(more.items.length, 6);
  assert.equal(new Set(more.items.map(({ entryId }) => entryId)).size, 6);
  assert.notEqual(more.next, null);
});

test("an own playlist can be edited and says who can open it", () => {
  const playlist = readPlaylist(recordedAnswer("signed-in-ownPlaylist"));
  assert.equal(playlist.title, "text34");
  assert.equal(playlist.isOwn, true);
  assert.equal(playlist.privacy, "PUBLIC");
  assert.equal(playlist.songs.items.length, 6);
  assert.deepEqual(playlist.songs.items[0]?.song.album, { id: "MPREb_id84", name: "text83" });
});

test("Liked Music is read like a playlist but cannot be edited, and its songs are liked", () => {
  const playlist = readPlaylist(recordedAnswer("signed-in-likedMusic"));
  assert.equal(playlist.isOwn, false);
  assert.deepEqual(
    playlist.songs.items.map(({ song }) => song.like),
    ["like", "like", "like", "like", "like", "like"],
  );
});

test("a row of a deleted video keeps its entry id and counts as not available", () => {
  const row = {
    musicResponsiveListItemRenderer: {
      flexColumns: [{ musicResponsiveListItemFlexColumnRenderer: { text: { runs: [{ text: "Song deleted" }] } } }],
      playlistItemData: { playlistSetVideoId: "entry1" },
    },
  };
  const { entryId, song } = readEntry(row, 0);
  assert.deepEqual([entryId, song.videoId, song.isAvailable], ["entry1", "missing-entry1", false]);
});

test("rows without an id of their own are named by song and position", () => {
  const answer = without(recordedAnswer("signed-in-ownPlaylist"), "playlistSetVideoId");
  const [first] = readPlaylist(answer).songs.items;
  assert.equal(first?.entryId, "id79#0");
});

for (const missing of ["musicPlaylistShelfRenderer", "musicResponsiveHeaderRenderer", "flexColumns"]) {
  test(`a playlist answer without ${missing} is reported, not read as empty`, () => {
    assert.throws(() => readPlaylist(without(publicPlaylist, missing)), UnreadableAnswer);
  });
}

test("a next part without its songs is reported, not read as the end", () => {
  const answer = without(recordedAnswer("signed-out-playlistNext"), "appendContinuationItemsAction");
  assert.throws(() => readMoreSongs(answer, 100), UnreadableAnswer);
});

const lengths: [string | null, number | null][] = [
  ["3:45", 225],
  ["1:02:03", 3723],
  ["", null],
  [null, null],
  ["Album", null],
];
for (const [clock, seconds] of lengths) {
  test(`the length ${JSON.stringify(clock)} reads as ${seconds} seconds`, () => {
    assert.equal(readSeconds(clock), seconds);
  });
}

test("artists stand between separators and end at the dot before other facts", () => {
  const link = (id: string) => ({ navigationEndpoint: { browseEndpoint: { browseId: id } } });
  const runs = [
    { text: "First", ...link("UC1") },
    { text: " & " },
    { text: "Second" },
    { text: " • " },
    { text: "1M views" },
  ];
  assert.deepEqual(readArtists(runs), [
    { id: "UC1", name: "First" },
    { id: null, name: "Second" },
  ]);
});
