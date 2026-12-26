import assert from "node:assert/strict";
import { test } from "node:test";
import { readAlbum } from "../../src/youtube/album.ts";
import { findPart, UnreadableAnswer } from "../../src/youtube/answer.ts";
import { readLibrarySongs, readMoreSongs, readPlaylist } from "../../src/youtube/playlist.ts";
import { readSearchOfKind } from "../../src/youtube/search.ts";
import { readArtists, readEntry, readSeconds } from "../../src/youtube/song.ts";
import { recordedAnswer, without } from "../answers.ts";
import { column, pageRun, peoplePart, runs } from "../pretend/answers.ts";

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

test("a playlist shared with other people names them", () => {
  assert.equal(readPlaylist(playlistHeadedBy("PAplaylist_collaborate")).collaborators, "by Anna and 1 other");
});

test("people who lead to another panel than the collaborators do not make a playlist shared", () => {
  assert.equal(readPlaylist(playlistHeadedBy("PAsomething_else")).collaborators, null);
});

for (const name of ["signed-out-playlist", "signed-in-ownPlaylist", "signed-in-likedMusic"]) {
  test(`the one profile in the head of ${name} does not make it shared`, () => {
    assert.equal(readPlaylist(recordedAnswer(name)).collaborators, null);
  });
}

/** The recorded own playlist with other people in its head. */
function playlistHeadedBy(panel: string) {
  const answer = recordedAnswer("signed-in-ownPlaylist");
  const head = findPart(answer, "musicResponsiveHeaderRenderer") as Record<string, unknown> | undefined;
  assert.ok(head?.facepile, "the recorded playlist names the people in its head");
  head.facepile = peoplePart("by Anna and 1 other", panel);
  return answer;
}

for (const { album, length, seconds } of [
  { album: "Pablo Honey", length: "3:34", seconds: 214 },
  { album: "4:44", length: "3:34", seconds: 214 },
  { album: "4:44", length: "", seconds: null },
]) {
  test(`a row of a shared playlist with the length "${length}" beside the album "${album}" takes ${seconds} seconds`, () => {
    const row = {
      flexColumns: [
        column(runs({ text: "Creep" })),
        column(runs(pageRun("Radiohead", "UCone"))),
        column(runs({ text: length })),
        column(runs(pageRun(album, "MPREb_one"))),
      ],
      playlistItemData: { playlistSetVideoId: "entry1", videoId: "creep" },
    };
    const { song } = readEntry({ musicResponsiveListItemRenderer: row }, 0);
    assert.deepEqual([song.seconds, song.album?.name], [seconds, album]);
  });
}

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

for (const missing of ["appendContinuationItemsAction", "continuationItems", "token"]) {
  test(`a next part without ${missing} is reported, not read as the end`, () => {
    const answer = without(recordedAnswer("signed-out-playlistNext"), missing);
    assert.throws(() => readMoreSongs(answer, 100), UnreadableAnswer);
  });
}

test("a playlist that has more songs but does not say where is reported, not read as complete", () => {
  assert.throws(() => readPlaylist(without(publicPlaylist, "token")), UnreadableAnswer);
});

/** The list of rows has the same name as other parts of an answer, so it is taken out of its own shelf alone. */
const withoutRowsOf = (shelfName: string, answer: unknown) => {
  const shelf = findPart(answer, shelfName) as { contents?: unknown } | undefined;
  assert.ok(shelf?.contents, `${shelfName} has rows`);
  delete shelf.contents;
  return answer;
};

for (const [name, read] of [
  [
    "a playlist",
    () => readPlaylist(withoutRowsOf("musicPlaylistShelfRenderer", recordedAnswer("signed-out-playlist"))),
  ],
  ["an album", () => readAlbum(withoutRowsOf("musicShelfRenderer", recordedAnswer("signed-out-album")), "MPREone")],
  [
    "the library",
    () => readLibrarySongs(withoutRowsOf("musicShelfRenderer", recordedAnswer("signed-in-librarySongs"))),
  ],
  [
    "a search",
    () => readSearchOfKind(withoutRowsOf("musicShelfRenderer", recordedAnswer("signed-out-searchSongs")), "song"),
  ],
] as const) {
  test(`the songs of ${name} without their rows are reported, not read as an empty list`, () => {
    assert.throws(read, UnreadableAnswer);
  });
}

const lengths: [string | null, number | null][] = [
  ["3:45", 225],
  ["1:02:03", 3723],
  ["3.45", 225],
  ["1.02.03", 3723],
  ["1.234", null],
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
