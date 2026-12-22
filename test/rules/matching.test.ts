import assert from "node:assert/strict";
import { test } from "node:test";
import { findOwnSongs, matches, matchesWords } from "../../src/rules/matching.ts";
import { entry, named } from "../made-songs.ts";

test("a filter finds the typed text whatever its case and accents, but only as it stands", () => {
  assert.equal(matches("elodie m", "Élodie Marchand"), true);
  assert.equal(matches("marchand elodie", "Élodie Marchand"), false);
  assert.equal(matches("", "anything"), true);
});

test("a search finds the typed words in any order, and only when each is there", () => {
  assert.equal(matchesWords("creep  radiohead", "Radiohead Creep"), true);
  assert.equal(matchesWords("creep live", "Radiohead Creep"), false);
});

test("an own song is found once, with each playlist it is in", () => {
  const rain = entry("rain", { title: "Rain" });
  const playlists = [
    { id: "PL1", title: "Morning", entries: [rain, rain] },
    { id: "PL2", title: "Evening", entries: [entry("sun", { title: "Sun" }), rain] },
  ];
  const found = findOwnSongs("rain", playlists);
  assert.deepEqual(
    found.map(({ song, playlistTitles }) => [song.videoId, playlistTitles]),
    [["rain", ["Morning", "Evening"]]],
  );
});

test("songs that have the words in their title stand before songs by an artist of that name", () => {
  const byArtist = entry("by", { title: "Other", artists: [named("Rain")] });
  const inTitle = entry("in", { title: "Rain" });
  const found = findOwnSongs("rain", [{ id: "PL", title: "Mix", entries: [byArtist, inTitle] }]);
  assert.deepEqual(
    found.map(({ song }) => song.videoId),
    ["in", "by"],
  );
});
