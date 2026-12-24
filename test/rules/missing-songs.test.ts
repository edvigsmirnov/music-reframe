import assert from "node:assert/strict";
import { test } from "node:test";
import { missingSongs } from "../../src/rules/missing-songs.ts";
import { presenceIn } from "../../src/rules/same-song.ts";
import type { Song } from "../../src/youtube/types.ts";
import { entry, named } from "../made-songs.ts";

const song = (id: string, title: string, facts: Partial<Song> = {}) =>
  entry(id, { title, artists: [named("Radiohead")], ...facts }).song;
const missingIds = (releases: { songs: Song[] }[], here: Song[] = []) =>
  missingSongs(releases, presenceIn(here)).map(({ videoId }) => videoId);

test("a song the list has in another version is not missing", () => {
  const release = { songs: [song("1", "Airbag"), song("2", "Lucky"), song("3", "Creep (Live)")] };
  assert.deepEqual(missingIds([release], [song("9", "Lucky (Remastered)"), song("8", "Creep")]), ["1", "3"]);
});

test("a song on a single and on an album is added from the album, in the order of the releases", () => {
  const single = { songs: [song("single", "Creep")] };
  const album = { songs: [song("you", "You"), song("album", "Creep")] };
  assert.deepEqual(missingIds([single, album]), ["you", "album"]);
});

test("a song that cannot be played is not offered, its playable version is", () => {
  const album = { songs: [song("gone", "Creep", { isAvailable: false }), song("you", "You")] };
  const single = { songs: [song("single", "Creep")] };
  assert.deepEqual(missingIds([album, single]), ["you", "single"]);
});
