import assert from "node:assert/strict";
import { test } from "node:test";
import { Artists } from "../../src/library/artists.ts";
import { YouTubeMusic } from "../../src/library/youtube-music.ts";
import { MemoryStore } from "../memory-store.ts";
import { PretendYouTube } from "../pretend/pretend-youtube.ts";

const DAY_MS = 86_400_000;

function setUp() {
  const youtube = new PretendYouTube();
  const store = new MemoryStore();
  const clock = { time: 1_000 * DAY_MS };
  const start = (language = "en") =>
    new Artists(new YouTubeMusic(youtube, language), store, "account", () => clock.time);
  const { artists, albums } = youtube.music;
  const releasesOf = (id: string) => albums.filter(({ artist }) => artist.id === id);
  const made = artists.find(({ id }) => releasesOf(id).filter(({ type }) => type === "Album").length > 3);
  assert.ok(made, "an artist has more albums than the page shows");
  return { youtube, clock, start, id: made.id, releases: releasesOf(made.id) };
}

test("an artist has each release once, with its kind", async () => {
  const { start, id, releases } = setUp();
  const artists = start();
  await artists.open(id);
  const { artist, isComplete } = artists.artist(id).value;
  assert.equal(isComplete, true);
  const kinds = artist?.releases.map((release) => [release.id, release.kind]).toSorted();
  const singles = releases.filter(({ type }) => type !== "Album");
  assert.equal(artist?.releases.length, releases.length);
  assert.ok(singles.every(({ id: single, type }) => kinds?.some(([is, kind]) => is === single && kind === type)));
});

test("the page shows before the full lists of releases are there", async () => {
  const { start, id } = setUp();
  const artists = start();
  const seen: boolean[] = [];
  artists.artist(id).subscribe(({ artist, isComplete }) => {
    if (artist) seen.push(isComplete);
  });
  await artists.open(id);
  assert.deepEqual(seen, [false, true]);
});

for (const [age, isAsked] of [
  [DAY_MS - 1, false],
  [DAY_MS, true],
] as const) {
  test(`a stored artist ${age} ms old is ${isAsked ? "" : "not "}read again after a second start`, async () => {
    const { youtube, clock, start, id } = setUp();
    await start().open(id);
    const before = youtube.requests.length;
    clock.time += age;
    const second = start();
    await second.open(id);
    assert.equal(youtube.requests.length > before, isAsked);
    assert.equal(second.artist(id).value.artist?.id, id);
  });
}

test("an artist stored in another language is read again", async () => {
  const { youtube, start, id } = setUp();
  await start("en").open(id);
  const before = youtube.requests.length;
  await start("ru-RU").open(id);
  assert.ok(youtube.requests.slice(before).some(({ body }) => body.browseId === id));
});

test("a refused artist is asked for again when it is opened again", async () => {
  const { youtube, start, id } = setUp();
  const artists = start();
  youtube.failNext("/browse", "refuse");
  await artists.open(id);
  assert.deepEqual(artists.artist(id).value, { artist: null, isComplete: false, problem: "unreachable" });
  await artists.open(id);
  assert.equal(artists.artist(id).value.problem, null);
  assert.equal(artists.artist(id).value.artist?.id, id);
});
