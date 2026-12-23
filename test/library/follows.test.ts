import assert from "node:assert/strict";
import { test } from "node:test";
import { Artists } from "../../src/library/artists.ts";
import { Follows } from "../../src/library/follows.ts";
import { LibraryPlaces } from "../../src/library/library-places.ts";
import { YouTubeMusic } from "../../src/library/youtube-music.ts";
import { MemoryStore } from "../memory-store.ts";
import { PretendYouTube } from "../pretend/pretend-youtube.ts";

async function setUp() {
  const youtube = new PretendYouTube();
  const store = new MemoryStore();
  const start = () => {
    const music = new YouTubeMusic(youtube);
    const artists = new Artists(music, store, "account");
    const library = new LibraryPlaces(music, store, "account");
    return { artists, library, follows: new Follows(music, artists, library) };
  };
  const parts = start();
  await parts.library.open("followed");
  const { artists, library } = youtube.music;
  const [followed] = library.followed;
  const other = artists.find((artist) => !library.followed.includes(artist));
  assert.ok(followed && other, "some artists are followed and some are not");
  const followedIds = () => library.followed.map(({ id }) => id);
  return { youtube, start, ...parts, followedIds, followed: followed.id, other: other.id };
}

test("the artists of the library's list count as followed before their pages are read", async () => {
  const { follows, followed, other } = await setUp();
  assert.deepEqual([follows.isFollowed(followed), follows.isFollowed(other)], [true, false]);
});

test("an artist whose page says so counts as followed, although the library's list was read before", async () => {
  const { youtube, artists, follows, other } = await setUp();
  const { music } = youtube;
  music.library.followed.push(...music.artists.filter(({ id }) => id === other));
  assert.equal(follows.isFollowed(other), false);
  await artists.open(other);
  assert.equal(follows.isFollowed(other), true);
});

test("following an artist whose page was never open reaches the channel of the artist", async () => {
  const { follows, followedIds, other } = await setUp();
  await follows.set(other, true);
  assert.equal(follows.isFollowed(other), true);
  assert.equal(followedIds().includes(other), true);
});

test("an artist no longer followed keeps the row until the list is opened again", async () => {
  const { follows, library, followed } = await setUp();
  const listed = () =>
    library.section("followed").value.places?.some((each) => "item" in each && each.item.id === followed);
  await follows.set(followed, false);
  assert.deepEqual([follows.isFollowed(followed), listed()], [false, true]);
  await library.open("followed");
  assert.equal(listed(), false);
});

test("a refused change shows the artist as before", async () => {
  const { youtube, follows, followedIds, followed } = await setUp();
  youtube.failNext("/subscription/unsubscribe", "refuse");
  await assert.rejects(follows.set(followed, false), /refused/);
  assert.equal(follows.isFollowed(followed), true);
  assert.equal(followedIds().includes(followed), true);
});

test("an artist whose page names no channel cannot be followed", async () => {
  const { youtube, artists, follows, other } = await setUp();
  await artists.open(other);
  const page = artists.artist(other).value.artist;
  assert.ok(page, "the page was read");
  page.channelId = null;
  const before = youtube.requests.length;
  await assert.rejects(follows.set(other, true), /names no channel/);
  assert.equal(follows.isFollowed(other), false);
  assert.equal(youtube.requests.length, before);
});

test("an artist no longer followed is not followed after a second start", async () => {
  const { start, artists, follows, followed } = await setUp();
  await artists.open(followed);
  await follows.set(followed, false);
  const second = start();
  await Promise.all([second.library.open("followed"), second.artists.open(followed)]);
  assert.equal(second.follows.isFollowed(followed), false);
});
