import assert from "node:assert/strict";
import { test } from "node:test";
import { Albums } from "../../src/library/albums.ts";
import { YouTubeMusic } from "../../src/library/youtube-music.ts";
import { MemoryStore } from "../memory-store.ts";
import { ALL_SONGS } from "../pretend/answers.ts";
import { PretendYouTube, pageAskedBy, SONGS_PER_ANSWER } from "../pretend/pretend-youtube.ts";

function setUp() {
  const youtube = new PretendYouTube();
  const store = new MemoryStore();
  const clock = { time: 0 };
  const start = (language = "en") =>
    new Albums(new YouTubeMusic(youtube, language), store, "account", () => clock.time);
  return { youtube, clock, start, ids: youtube.music.albums.slice(0, 10).map(({ id }) => id) };
}

test("an album gives its year and its tracks in order", async () => {
  const { youtube, start, ids } = setUp();
  const [id] = ids as [string];
  const albums = start();
  await albums.need([id]);
  await youtube.settled();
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
  await youtube.settled();
  const second = start();
  await second.need(ids);
  await youtube.settled();
  const pages = youtube.requests.map(({ body }) => body.browseId).filter((asked) => ids.some((id) => id === asked));
  assert.deepEqual(pages.toSorted(), ids.toSorted());
  assert.ok(ids.every((id) => second.album(id).value.album));
});

test("at most four albums are asked for at the same time", async () => {
  const { youtube, start, ids } = setUp();
  youtube.delayMs = 5;
  await start().need(ids);
  assert.equal(youtube.requests.length, 4);
});

test("an album that is opened while it waits to be read is asked for once", async () => {
  const { youtube, start, ids } = setUp();
  const last = ids.at(-1);
  assert.ok(last, "there is an album");
  const albums = start();
  const { pages, answer } = youtube.holdAnswers();
  await albums.need(ids);
  assert.equal(pages.includes(last), false);
  const opening = albums.open(last);
  answer();
  await opening;
  await youtube.settled();
  assert.equal(pages.filter((page) => page === last).length, 1);
});

test("an album stored in another language has the word for its kind in the new one once it is opened", async () => {
  const { youtube, start, ids } = setUp();
  const [id] = ids as [string];
  await start("en").open(id);
  const made = youtube.music.albums.find((album) => album.id === id);
  assert.ok(made, "the album is there");
  Object.assign(made, { type: "Альбом" });
  const second = start("ru-RU");
  await second.open(id);
  assert.equal(second.album(id).value.album?.kind, "Альбом");
});

test("an album read again after a change of language is not asked for a third time", async () => {
  const { youtube, start, ids } = setUp();
  const [id] = ids as [string];
  const timesAsked = () => youtube.requests.filter(({ body }) => body.browseId === id).length;
  await start("en").open(id);
  const second = start("ru-RU");
  await second.open(id);
  await second.open(id);
  assert.equal(timesAsked(), 2);
  await start("ru-RU").open(id);
  assert.equal(timesAsked(), 2);
});

test("an album that is opened a second time is not asked for again", async () => {
  const { youtube, start, ids } = setUp();
  const [id] = ids as [string];
  const albums = start();
  await albums.open(id);
  await albums.open(id);
  assert.equal(youtube.requests.filter(({ body }) => body.browseId === id).length, 1);
});

test("an album read before its release day has all its songs once it is opened after that day", async () => {
  const { youtube, start } = setUp();
  const made = youtube.music.albums.find(({ songs }) => songs.length > 2);
  assert.ok(made, "an album has three songs");
  youtube.music.videos.length = 0;
  for (const [place, song] of made.songs.entries()) song.isAvailable = place === 0;
  const playable = (albums: Albums) => albums.album(made.id).value.album?.songs.filter((song) => song.isAvailable);
  const before = start();
  await before.open(made.id);
  assert.equal(playable(before)?.length, 1);
  for (const song of made.songs) song.isAvailable = true;
  const after = start();
  await after.open(made.id);
  assert.equal(playable(after)?.length, made.songs.length);
});

test("a refused album is asked for again after a minute, not before", async () => {
  const { youtube, clock, start, ids } = setUp();
  const [id] = ids as [string];
  const albums = start();
  youtube.failNext("/browse", "refuse");
  await albums.need([id]);
  await youtube.settled();
  clock.time = 59_999;
  await albums.need([id]);
  await youtube.settled();
  assert.equal(youtube.requests.length, 1);
  assert.deepEqual(albums.album(id).value, { album: null, problem: "unreachable" });
  clock.time = 60_000;
  await albums.need([id]);
  await youtube.settled();
  assert.equal(albums.album(id).value.album?.year, youtube.music.albums[0]?.year);
});

test("a refused album is asked for again at once when the user opens it", async () => {
  const { youtube, start, ids } = setUp();
  const [id] = ids as [string];
  const albums = start();
  youtube.failNext("/browse", "refuse");
  await albums.need([id]);
  await youtube.settled();
  await albums.open(id);
  assert.equal(albums.album(id).value.album?.id, id);
});

/** An album whose page names a video for one of its songs. */
function albumWithVideo({ music }: PretendYouTube) {
  const album = music.albums.find(({ songs }) =>
    songs.some(({ id, isAvailable }) => isAvailable && music.videos.some((video) => video.id === `${id}-video`)),
  );
  assert.ok(album, "a song of an album has a video");
  return album;
}

test("an album holds its recordings where its page names videos", async () => {
  const { youtube, start } = setUp();
  const made = albumWithVideo(youtube);
  const albums = start();
  await albums.open(made.id);
  assert.deepEqual(
    albums.album(made.id).value.album?.songs.map(({ videoId }) => videoId),
    made.songs.map(({ id }) => id),
  );
});

test("an album longer than one answer of its playlist holds all its recordings", async () => {
  const { youtube, start } = setUp();
  const { music } = youtube;
  const [made] = music.albums;
  const [song] = made?.songs ?? [];
  assert.ok(made && song, "an album has a song");
  made.songs = Array.from({ length: SONGS_PER_ANSWER + 20 }, (_, place) => ({ ...song, id: `long-${place}` }));
  music.songs.push(...made.songs);
  music.videos.push(...made.songs.map((each) => ({ ...each, id: `${each.id}-video` })));
  const albums = start();
  await albums.open(made.id);
  assert.deepEqual(
    albums.album(made.id).value.album?.songs.map(({ videoId }) => videoId),
    made.songs.map(({ id }) => id),
  );
});

test("an album opened with its playlist asks for its page and its recordings before either answer", async () => {
  const { youtube, start } = setUp();
  const made = albumWithVideo(youtube);
  const playlistId = ALL_SONGS + made.id;
  const albums = start();
  const { pages, answer } = youtube.holdAnswers();
  const opening = albums.open(made.id, playlistId);
  await new Promise(setImmediate);
  assert.deepEqual(pages.toSorted(), [made.id, `VL${playlistId}`].toSorted());
  answer();
  await opening;
  assert.equal(youtube.requests.length, 2);
  assert.deepEqual(
    albums.album(made.id).value.album?.songs.map(({ videoId }) => videoId),
    made.songs.map(({ id }) => id),
  );
});

test("an album opened with the playlist of another album still holds its own recordings", async () => {
  const { youtube, start } = setUp();
  const made = albumWithVideo(youtube);
  const other = youtube.music.albums.find((album) => album !== made);
  assert.ok(other, "there is another album");
  const albums = start();
  await albums.open(made.id, ALL_SONGS + other.id);
  assert.deepEqual(
    albums.album(made.id).value.album?.songs.map(({ videoId }) => videoId),
    made.songs.map(({ id }) => id),
  );
});

test("an album without videos opens although the answer for its playlist fails", async () => {
  const { youtube, start, ids } = setUp();
  const [id] = ids as [string];
  youtube.music.videos.length = 0;
  const { call } = youtube;
  youtube.call = async (name, send) => {
    const browseId = pageAskedBy(send);
    if (browseId?.startsWith("VL")) throw new Error("refused");
    return call(name, send);
  };
  const albums = start();
  await albums.open(id, ALL_SONGS + id);
  const { album, problem } = albums.album(id).value;
  assert.deepEqual([album?.id, problem], [id, null]);
});

test("an album whose recordings do not arrive is asked for again at the next opening", async () => {
  const { youtube, start } = setUp();
  const made = albumWithVideo(youtube);
  const albums = start();
  const { call } = youtube;
  let isRefusing = true;
  youtube.call = async (name, send) => {
    const browseId = pageAskedBy(send);
    if (isRefusing && browseId?.startsWith("VL")) throw new Error("refused");
    return call(name, send);
  };
  await albums.open(made.id);
  assert.deepEqual(albums.album(made.id).value, { album: null, problem: "unreachable" });
  isRefusing = false;
  await albums.open(made.id);
  assert.equal(albums.album(made.id).value.album?.songs[0]?.videoId, made.songs[0]?.id);
});

test("an album whose list of recordings has an unknown form opens with the videos of its page", async () => {
  const { youtube, start } = setUp();
  const made = albumWithVideo(youtube);
  const albums = start();
  const { call } = youtube;
  youtube.call = async (name, send) => {
    const browseId = pageAskedBy(send);
    const answer = await call(name, send);
    return browseId?.startsWith("VL") ? ("{}" as typeof answer) : answer;
  };
  await albums.open(made.id);
  const { album, problem } = albums.album(made.id).value;
  const videoIds = new Set(youtube.music.videos.map(({ id }) => id));
  const onPage = made.songs.map(({ id }) => (videoIds.has(`${id}-video`) ? `${id}-video` : id));
  assert.deepEqual([problem, album?.songs.map(({ videoId }) => videoId)], [null, onPage]);
});
