import assert from "node:assert/strict";
import { test } from "node:test";
import { Albums } from "../../src/library/albums.ts";
import { YouTubeMusic } from "../../src/library/youtube-music.ts";
import { MemoryStore } from "../memory-store.ts";
import { PretendYouTube } from "../pretend/pretend-youtube.ts";

function setUp() {
  const youtube = new PretendYouTube();
  const store = new MemoryStore();
  const clock = { time: 0 };
  const start = () => new Albums(new YouTubeMusic(youtube), store, "account", () => clock.time);
  return { youtube, clock, start, ids: youtube.music.albums.slice(0, 10).map(({ id }) => id) };
}

/** Resolves when no request is under way and none follows. */
async function settled(youtube: PretendYouTube) {
  let count = -1;
  while (count !== youtube.requests.length) {
    count = youtube.requests.length;
    await new Promise((resolve) => setImmediate(resolve));
  }
}

test("an album gives its year and its tracks in order", async () => {
  const { youtube, start, ids } = setUp();
  const [id] = ids as [string];
  const albums = start();
  await albums.need([id]);
  await settled(youtube);
  const made = youtube.music.albums.find((album) => album.id === id);
  assert.ok(made);
  const { album, problem } = albums.album(id).value;
  assert.equal(problem, null);
  assert.deepEqual([album?.title, album?.kind, album?.year], [made.title, made.type, made.year]);
  assert.deepEqual(
    album?.songs.map(({ videoId, title }) => [videoId, title]),
    made.songs.map((song) => [song.id, song.title]),
  );
});

test("albums needed twice, and again after a second start, are asked for once", async () => {
  const { youtube, start, ids } = setUp();
  const first = start();
  await Promise.all([first.need(ids), first.need(ids)]);
  await settled(youtube);
  const second = start();
  await second.need(ids);
  await settled(youtube);
  assert.equal(youtube.requests.length, 10);
  assert.ok(ids.every((id) => second.album(id).value.album));
});

test("at most four albums are asked for at the same time", async () => {
  const { youtube, start, ids } = setUp();
  youtube.delayMs = 5;
  await start().need(ids);
  assert.equal(youtube.requests.length, 4);
});

test("a refused album is asked for again after a minute, not before", async () => {
  const { youtube, clock, start, ids } = setUp();
  const [id] = ids as [string];
  const albums = start();
  youtube.failNext("/browse", "refuse");
  await albums.need([id]);
  await settled(youtube);
  clock.time = 59_999;
  await albums.need([id]);
  await settled(youtube);
  assert.equal(youtube.requests.length, 1);
  assert.deepEqual(albums.album(id).value, { album: null, problem: "unreachable" });
  clock.time = 60_000;
  await albums.need([id]);
  await settled(youtube);
  assert.equal(albums.album(id).value.album?.year, youtube.music.albums[0]?.year);
});

test("a refused album is asked for again at once when the user opens it", async () => {
  const { youtube, start, ids } = setUp();
  const [id] = ids as [string];
  const albums = start();
  youtube.failNext("/browse", "refuse");
  await albums.need([id]);
  await settled(youtube);
  await albums.open(id);
  assert.equal(albums.album(id).value.album?.id, id);
});
