import assert from "node:assert/strict";
import { test } from "node:test";
import { HeardSongs } from "../../src/player/heard-songs.ts";
import { MemoryStore } from "../memory-store.ts";

const songs = (...ids: string[]) => ids.map((videoId) => ({ videoId }));

test("the songs heard last count, up to half of the songs to order", () => {
  const heard = new HeardSongs(new MemoryStore(), "account");
  for (const id of ["a", "b", "c", "elsewhere"]) heard.add(id);
  assert.deepEqual(heard.forOrderOf(songs("a", "b", "c", "d")), new Set(["c", "b"]));
});

test("heard songs are still known after a restart", async () => {
  const store = new MemoryStore();
  new HeardSongs(store, "account").add("a");
  const later = new HeardSongs(store, "account");
  await later.load();
  assert.deepEqual(later.forOrderOf(songs("a", "b")), new Set(["a"]));
});

test("a song that starts before the stored ones are there counts together with them", async () => {
  const store = new MemoryStore();
  new HeardSongs(store, "account").add("a");
  const later = new HeardSongs(store, "account");
  const loading = later.load();
  later.add("b");
  await loading;
  assert.deepEqual(later.forOrderOf(songs("a", "b", "c", "d")), new Set(["b", "a"]));
});
