import assert from "node:assert/strict";
import { test } from "node:test";
import type { LeftOutCounts } from "../../src/rules/edit-steps.ts";
import { texts } from "../../src/texts/texts.ts";

for (const [name, text, shown] of [
  ["one album", texts.places("album", 1), "1 album"],
  ["several albums", texts.places("album", 2), "2 albums"],
  ["a thousand artists", texts.places("artist", 1_000), "1,000 artists"],
  ["a length below an hour", texts.duration(59 * 60), "59 min"],
  ["a length of an hour and more", texts.duration(61 * 60), "1 h 1 min"],
  ["a queue that comes from a list", texts.queueFacts(3, 600, "Rain"), " · 3 next, 10 min · from Rain"],
  ["a queue without a source", texts.queueFacts(3, 600, null), " · 3 next, 10 min"],
  ["added songs", texts.addedSongs(2, "Rain", 0, 0), "Added 2 songs to Rain"],
  [
    "added songs beside others",
    texts.addedSongs(1, "Rain", 3, 1),
    "Added 1 song to Rain, 3 already there, 1 not available",
  ],
  ["duplicates removed from one playlist", texts.removedDuplicates(1, "Rain", 1), "Removed 1 duplicate from Rain"],
  ["duplicates removed from several", texts.removedDuplicates(3, null, 2), "Removed 3 duplicates from 2 playlists"],
  ["an order", texts.savedSorting("Rain", { column: "year", isDescending: false }), "Saved Rain sorted by year"],
  [
    "a descending order",
    texts.savedSorting("Rain", { column: "year", isDescending: true }),
    "Saved Rain sorted by year, descending",
  ],
  ["a new playlist without songs", texts.createdPlaylist("Rain", 0), "Created Rain"],
  ["a new playlist with songs", texts.createdPlaylist("Rain", 2), "Created Rain with 2 songs"],
  ["playlists saved to a file", texts.savedAllToFile(1, 0), "Saved 1 playlist to a file"],
  ["playlists missing from a file", texts.savedAllToFile(4, 2), "Saved 4 playlists to a file; 2 could not be read"],
] as const) {
  test(`${name} reads "${shown}"`, () => {
    assert.equal(text, shown);
  });
}

test("what is left out of an edit stands behind its name", () => {
  const counts: LeftOutCounts = { refused: 1, staying: 2, keptPlaylists: 1 };
  assert.equal(
    texts.editWithLeftOut("Moved 9 songs from Rain to Sun", counts),
    "Moved 9 songs from Rain to Sun: 1 song not taken by YouTube Music, 2 songs not moved, because the other playlist no longer has them, the playlist stays, because it has songs",
  );
});

test("a title with braces, a dollar sign or a number shows as it is", () => {
  assert.equal(texts.renamedPlaylist("{title} $&", "1000"), "Renamed {title} $& to 1000");
});

test("no text without values holds the name of one", () => {
  const plain = Object.entries(texts).filter(([, text]) => typeof text !== "function");
  assert.deepEqual(
    plain.filter(([, text]) => /\{\w+\}/.test(JSON.stringify(text))).map(([key]) => key),
    [],
  );
});
