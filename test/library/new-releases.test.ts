import assert from "node:assert/strict";
import { test } from "node:test";
import { Albums } from "../../src/library/albums.ts";
import { Artists } from "../../src/library/artists.ts";
import { Follows } from "../../src/library/follows.ts";
import { LibraryPlaces } from "../../src/library/library-places.ts";
import { NewReleases } from "../../src/library/new-releases.ts";
import { YouTubeMusic } from "../../src/library/youtube-music.ts";
import { MemoryStore } from "../memory-store.ts";
import type { DemoAlbum, DemoArtist } from "../pretend/music.ts";
import { PretendYouTube, pageAskedBy } from "../pretend/pretend-youtube.ts";

const DAY_MS = 24 * 60 * 60_000;
const START = new Date(2026, 11, 23, 12).getTime();

/** One followed artist whose albums are old, but for those a test publishes. */
function setUp() {
  const youtube = new PretendYouTube();
  const { artists, albums, library } = youtube.music;
  const [artist, other] = artists;
  assert.ok(artist && other, "there are two artists");
  library.followed = [artist];
  for (const album of albums) Object.assign(album, { year: 2001, releasedOn: "2001-01-01" });
  const own = albums.filter((album) => album.artist === artist);
  const publish = (index: number, releasedOn: string) => {
    const album = own[index];
    assert.ok(album, `the artist has ${index + 1} albums`);
    return Object.assign(album, { year: Number(releasedOn.slice(0, 4)), releasedOn }).id;
  };
  const store = new MemoryStore();
  const clock = { time: START };
  const now = () => clock.time;
  const start = (language = "en") => {
    const music = new YouTubeMusic(youtube, language);
    const places = new LibraryPlaces(music, store, "account", now);
    const follows = new Follows(music, new Artists(music, store, "account", now), places);
    const parts = { youtube: music, albums: new Albums(music, store, "account", now), library: places, follows };
    return { follows, newReleases: new NewReleases(parts, store, "account", now) };
  };
  const pagesRead = () => youtube.requests.filter(({ body }) => body.browseId === artist.id).length;
  return { youtube, artist, other, publish, clock, start, pagesRead };
}

const idsOf = (releases: { album: { id: string } }[]) => releases.map(({ album }) => album.id);

test("the releases of the last twelve months stand by date, the newest first", async () => {
  const { publish, start } = setUp();
  const older = publish(0, "2025-12-23");
  publish(1, "2025-12-22");
  const newest = publish(2, "2026-12-20");
  const { newReleases } = start();
  await newReleases.read();
  assert.deepEqual(
    newReleases.releases.value.map(({ album, day }) => [album.id, day]),
    [
      [newest, "2026-12-20"],
      [older, "2025-12-23"],
    ],
  );
});

test("at the first reading only releases of the last two weeks are new", async () => {
  const { publish, start } = setUp();
  publish(0, "2026-12-08");
  const recent = publish(1, "2026-12-09");
  const { newReleases } = start();
  await newReleases.read();
  assert.deepEqual(idsOf(newReleases.unseen.value), [recent]);
});

/** Publishes nine releases of the artist, of which the page of the artist leaves out the last ones. */
function publishMany({ music }: PretendYouTube, artist: DemoArtist): DemoAlbum[] {
  const { albums, songs } = music;
  const model = albums.find((album) => album.artist === artist);
  const song = model?.songs[0];
  assert.ok(model && song, "the artist has an album with a song");
  const made = Array.from({ length: 9 }, (_, index) => {
    const releasedOn = `2026-0${index + 1}-01`;
    const album = { ...model, id: `MPREb_many${index}`, title: `Many ${index}`, year: 2026, releasedOn };
    album.songs = [{ ...song, id: `many-${index}`, album }];
    return album;
  });
  albums.push(...made);
  songs.push(...made.flatMap((album) => album.songs));
  return made;
}

/** Answers for some pages in a form nobody knows, until the function it gives is called. */
function makeUnreadable(youtube: PretendYouTube, isUnreadable: (pageId: string) => boolean): () => void {
  const { call } = youtube;
  youtube.call = async (name, send) => {
    const answer = await call(name, send);
    return isUnreadable(String(pageAskedBy(send))) ? ("{}" as typeof answer) : answer;
  };
  return () => {
    youtube.call = call;
  };
}

test("the first reading finds the releases that the page of the artist leaves out", async () => {
  const { youtube, artist, start } = setUp();
  const made = publishMany(youtube, artist);
  const { newReleases } = start();
  await newReleases.read();
  assert.deepEqual(new Set(idsOf(newReleases.releases.value)), new Set(made.map(({ id }) => id)));
});

test("a release without a year that the page of the artist leaves out does not count", async () => {
  const { youtube, artist, start } = setUp();
  const made = publishMany(youtube, artist);
  const undated = made.at(-1);
  assert.ok(undated, "there are releases");
  Object.assign(undated, { year: Number.NaN, releasedOn: "undated" });
  const { newReleases } = start();
  await newReleases.read();
  const dated = made.filter((album) => album !== undated).map(({ id }) => id);
  assert.deepEqual(new Set(idsOf(newReleases.releases.value)), new Set(dated));
});

for (const [what, start] of [
  ["page of the artist", "UC"],
  ["full list of releases", "MPAD"],
  ["page of each release", "MPREb_many"],
] as const) {
  test(`all releases of a week are found the day after the ${what} could not be read`, async () => {
    const { youtube, artist, clock, start: open } = setUp();
    const { newReleases } = open();
    await newReleases.read();
    const made = publishMany(youtube, artist);
    clock.time += 7 * DAY_MS;
    const makeReadable = makeUnreadable(youtube, (pageId) => pageId.startsWith(start));
    await newReleases.read();
    makeReadable();
    clock.time += DAY_MS;
    await newReleases.read();
    assert.deepEqual(new Set(idsOf(newReleases.releases.value)), new Set(made.map(({ id }) => id)));
  });
}

test("releases on the page of the artist show while the full lists cannot be read, and the reason is told", async () => {
  const { youtube, publish, clock, start } = setUp();
  const id = publish(0, "2026-12-20");
  makeUnreadable(youtube, (pageId) => pageId.startsWith("MPAD"));
  const { newReleases } = start();
  await newReleases.read();
  assert.deepEqual([idsOf(newReleases.releases.value), newReleases.problem.value], [[id], "changed"]);
  clock.time += DAY_MS;
  await newReleases.read();
  assert.deepEqual([idsOf(newReleases.releases.value), newReleases.problem.value], [[id], "changed"]);
});

test("a full list that cannot be read leaves the releases of the other list", async () => {
  const { youtube, artist, start } = setUp();
  const made = publishMany(youtube, artist);
  for (const [index, album] of made.entries()) album.type = index < 5 ? "Album" : "Single";
  const { call } = youtube;
  const listsAsked: unknown[] = [];
  youtube.call = async (name, send) => {
    const answer = await call(name, send);
    if (!pageAskedBy(send)?.startsWith("MPAD")) return answer;
    const { params } = (send as { body: { params?: unknown } }).body;
    listsAsked.push(params);
    return params === "albums" ? answer : ("{}" as typeof answer);
  };
  const { newReleases } = start();
  await newReleases.read();
  assert.equal(listsAsked.length, 2);
  const albumIds = made.slice(0, 5).map(({ id }) => id);
  const found = new Set(idsOf(newReleases.releases.value));
  assert.deepEqual(
    albumIds.filter((id) => found.has(id)),
    albumIds,
  );
});

test("releases that the page leaves out have the words of the new language the day after a failed reading", async () => {
  const { youtube, artist, clock, start } = setUp();
  const made = publishMany(youtube, artist);
  await start("en").newReleases.read();
  for (const album of made) Object.assign(album, { type: "Альбом" });
  const { newReleases } = start("ru-RU");
  const makeReadable = makeUnreadable(youtube, (pageId) => pageId.startsWith("MPAD"));
  await newReleases.read();
  makeReadable();
  clock.time += DAY_MS;
  await newReleases.read();
  assert.deepEqual(
    newReleases.releases.value.map(({ album }) => album.kind),
    made.map(() => "Альбом"),
  );
});

for (const [days, listsRead] of [
  [6, false],
  [7, true],
] as const) {
  test(`an artist read ${days} days ago is read ${listsRead ? "with" : "without"} the full lists of releases`, async () => {
    const { youtube, artist, clock, start } = setUp();
    const { newReleases } = start();
    await newReleases.read();
    const before = youtube.requests.length;
    clock.time += days * DAY_MS;
    await newReleases.read();
    const pages = youtube.requests.slice(before).map(({ body }) => String(body.browseId));
    assert.ok(pages.includes(artist.id), "the artist is read again");
    assert.equal(
      pages.some((page) => page.startsWith(`MPAD${artist.id}`)),
      listsRead,
    );
  });
}

test("a release found later is new, however long ago it came out", async () => {
  const { publish, clock, start } = setUp();
  const { newReleases } = start();
  await newReleases.read();
  const late = publish(0, "2026-10-01");
  clock.time += DAY_MS;
  await newReleases.read();
  assert.deepEqual(idsOf(newReleases.unseen.value), [late]);
});

for (const unreadable of ["artist", "album"] as const) {
  test(`an old release is not new when the ${unreadable} could not be read at the first reading`, async () => {
    const { youtube, artist, publish, clock, start } = setUp();
    const old = publish(0, "2026-10-01");
    const unreadableId = unreadable === "artist" ? artist.id : old;
    const { newReleases } = start();
    const { call } = youtube;
    const withoutPage: typeof call = async (name, send) => {
      const browseId = pageAskedBy(send);
      const answer = await call(name, send);
      return browseId === unreadableId ? ("{}" as typeof answer) : answer;
    };
    youtube.call = withoutPage;
    await newReleases.read();
    assert.deepEqual(newReleases.releases.value, []);
    youtube.call = call;
    clock.time += DAY_MS;
    await newReleases.read();
    assert.deepEqual([idsOf(newReleases.releases.value), newReleases.unseen.value], [[old], []]);
  });
}

for (const [age, count] of [
  [DAY_MS - 1, 1],
  [DAY_MS, 2],
] as const) {
  test(`an artist read ${age} ms ago has been read ${count} times after a second start`, async () => {
    const { clock, start, pagesRead } = setUp();
    await start().newReleases.read();
    clock.time += age;
    await start().newReleases.read();
    assert.equal(pagesRead(), count);
  });
}

test("seen releases are still there and not new after a second start", async () => {
  const { publish, start } = setUp();
  const id = publish(0, "2026-12-20");
  const { newReleases } = start();
  await newReleases.read();
  await newReleases.markSeen();
  const second = start().newReleases;
  await second.read();
  assert.deepEqual([idsOf(second.releases.value), idsOf(second.unseen.value)], [[id], []]);
});

test("releases seen in one tab stay seen after another tab read its artists again", async () => {
  const { publish, clock, start } = setUp();
  const id = publish(0, "2026-12-20");
  const [one, other] = [start().newReleases, start().newReleases];
  await one.read();
  await other.read();
  await one.markSeen();
  assert.deepEqual(idsOf(other.unseen.value), [id]);
  clock.time += DAY_MS;
  await other.read();
  const later = start().newReleases;
  await later.read();
  assert.deepEqual([idsOf(later.releases.value), other.unseen.value, later.unseen.value], [[id], [], []]);
});

test("after a change of language the releases have its words for their kinds and stay seen", async () => {
  const { youtube, publish, start } = setUp();
  const id = publish(0, "2026-12-20");
  const first = start("en").newReleases;
  await first.read();
  await first.markSeen();
  const album = youtube.music.albums.find((each) => each.id === id);
  assert.ok(album, "the release is there");
  Object.assign(album, { type: "Альбом" });
  const { newReleases } = start("ru-RU");
  await newReleases.read();
  assert.deepEqual(
    newReleases.releases.value.map((release) => [release.album.id, release.album.kind, release.isSeen]),
    [[id, "Альбом", true]],
  );
});

test("a release whose album cannot be read after a change of language has no kind until the next day", async () => {
  const { youtube, publish, clock, start } = setUp();
  const id = publish(0, "2026-12-20");
  await start("en").newReleases.read();
  const album = youtube.music.albums.find((each) => each.id === id);
  assert.ok(album, "the release is there");
  Object.assign(album, { type: "Альбом" });
  const { call } = youtube;
  youtube.call = async (name, send) => {
    const answer = await call(name, send);
    return pageAskedBy(send) === id ? ("{}" as typeof answer) : answer;
  };
  const { newReleases } = start("ru-RU");
  await newReleases.read();
  const kinds = () => newReleases.releases.value.map((release) => release.album.kind);
  assert.deepEqual(kinds(), [null]);
  youtube.call = call;
  clock.time += DAY_MS;
  await newReleases.read();
  assert.deepEqual(kinds(), ["Альбом"]);
});

test("the releases of an artist no longer followed are gone at once", async () => {
  const { artist, publish, start } = setUp();
  publish(0, "2026-12-20");
  const { newReleases, follows } = start();
  await newReleases.read();
  await follows.set(artist.id, false);
  assert.deepEqual(newReleases.releases.value, []);
});

test("an artist followed during a reading is read right after it", async () => {
  const { youtube, artist, other, start } = setUp();
  const album = youtube.music.albums.find((each) => each.artist === other);
  assert.ok(album, "the other artist has an album");
  Object.assign(album, { year: 2026, releasedOn: "2026-12-20" });
  const { newReleases, follows } = start();
  const { call } = youtube;
  const [asked, released] = [Promise.withResolvers<void>(), Promise.withResolvers<void>()];
  youtube.call = async (name, send) => {
    if (pageAskedBy(send) === artist.id) {
      asked.resolve();
      await released.promise;
    }
    return call(name, send);
  };
  const reading = newReleases.read();
  await asked.promise;
  await follows.set(other.id, true);
  const readingAgain = newReleases.read();
  released.resolve();
  await Promise.all([reading, readingAgain]);
  assert.deepEqual(idsOf(newReleases.releases.value), [album.id]);
});

test("a reading without an answer says so, and the next one brings the releases", async () => {
  const { youtube, artist, publish, start } = setUp();
  const id = publish(0, "2026-12-20");
  const { newReleases } = start();
  const { call } = youtube;
  youtube.call = async (name, send) => {
    if (pageAskedBy(send) === artist.id) throw new Error("no answer");
    return call(name, send);
  };
  await newReleases.read();
  assert.deepEqual([newReleases.problem.value, newReleases.releases.value], ["unreachable", []]);
  youtube.call = call;
  await newReleases.read();
  assert.deepEqual([newReleases.problem.value, idsOf(newReleases.releases.value)], [null, [id]]);
});

test("reading for all reads an artist again that was read a moment ago", async () => {
  const { start, pagesRead } = setUp();
  const { newReleases } = start();
  await newReleases.read();
  await newReleases.read({ isForAll: true });
  assert.equal(pagesRead(), 2);
});

for (const [isForAllFirst, pages] of [
  [false, 2],
  [true, 1],
] as const) {
  const first = isForAllFirst ? "a reading for all" : "the daily reading";
  test(`reading for all during ${first} reads the page of an artist ${pages} times`, async () => {
    const { youtube, start, pagesRead } = setUp();
    const { newReleases } = start();
    const { answer } = youtube.holdAnswers();
    const reading = newReleases.read({ isForAll: isForAllFirst });
    const readingAgain = newReleases.read({ isForAll: true });
    answer();
    await Promise.all([reading, readingAgain]);
    assert.equal(pagesRead(), pages);
  });
}

test("an album with a song that came out ahead of it has the day of its newest song", async () => {
  const { youtube, publish, start } = setUp();
  const id = publish(0, "2026-12-20");
  const album = youtube.music.albums.find((each) => each.id === id);
  const first = album?.songs[0];
  assert.ok(album && first && album.songs.length > 1, "the album has several songs");
  first.album = { ...album, releasedOn: "2026-10-01" };
  const { newReleases } = start();
  await newReleases.read();
  assert.deepEqual(
    newReleases.releases.value.map(({ day }) => day),
    ["2026-12-20"],
  );
});

for (const [year, releasedOn] of [
  ["of this year", "2026"],
  ["without a year", "undated"],
] as const) {
  test(`an album ${year} whose songs have no date counts from the day it was found`, async () => {
    const { publish, start } = setUp();
    publish(0, releasedOn);
    const { newReleases } = start();
    await newReleases.read();
    assert.deepEqual(
      newReleases.releases.value.map(({ day }) => day),
      ["2026-12-23"],
    );
  });
}

for (const [unfollowed, left] of [
  ["first", "second"],
  ["second", "first"],
]) {
  test(`a release of two artists stays when only the ${left} one is still followed`, async () => {
    const { youtube, artist, other, publish, start } = setUp();
    const id = publish(0, "2026-12-20");
    const shared = youtube.music.albums.find((each) => each.id === id);
    assert.ok(shared, "the release is there");
    youtube.music.albums.push({ ...shared, artist: other });
    youtube.music.library.followed = [artist, other];
    const { newReleases, follows } = start();
    await newReleases.read();
    await follows.set(unfollowed === "first" ? artist.id : other.id, false);
    assert.deepEqual(idsOf(newReleases.releases.value), [id]);
  });
}
