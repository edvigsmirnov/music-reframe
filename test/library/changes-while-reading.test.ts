import assert from "node:assert/strict";
import { test } from "node:test";
import { Artists } from "../../src/library/artists.ts";
import { Follows } from "../../src/library/follows.ts";
import { LibraryPlaces } from "../../src/library/library-places.ts";
import { Likes } from "../../src/library/likes.ts";
import { Playlists } from "../../src/library/playlists.ts";
import { YouTubeMusic } from "../../src/library/youtube-music.ts";
import type { PageLink } from "../../src/page-link.ts";
import { LIBRARY_PAGES, LIKED_MUSIC } from "../../src/rules/places.ts";
import { MemoryStore } from "../memory-store.ts";
import { PretendYouTube } from "../pretend/pretend-youtube.ts";

function setUp() {
  const youtube = new PretendYouTube();
  const ownStore = new MemoryStore();
  const start = (store = ownStore) => {
    const music = new YouTubeMusic(youtube);
    const playlists = new Playlists(music, store, "account");
    const artists = new Artists(music, store, "account");
    const library = new LibraryPlaces(music, store, "account");
    const [likes, follows] = [new Likes(music, playlists), new Follows(music, artists, library)];
    return { playlists, artists, library, likes, follows };
  };
  return { youtube, start };
}

/** Makes the answer for a page at once, as YouTube Music does, but lets it arrive only at `release`. */
function holdPage(youtube: PretendYouTube, browseId: string) {
  const [made, released] = [Promise.withResolvers<void>(), Promise.withResolvers<void>()];
  const { call } = youtube;
  const held: PageLink["call"] = async (name, send) => {
    const answer = await call(name, send);
    if ((send as { body?: { browseId?: string } } | null)?.body?.browseId === browseId) {
      made.resolve();
      await released.promise;
    }
    return answer;
  };
  youtube.call = held;
  return { made: made.promise, release: () => released.resolve() };
}

const likedIn = (playlists: Playlists) =>
  playlists.playlist(LIKED_MUSIC).value.playlist?.entries.map(({ song }) => song) ?? [];

for (const isStored of [true, false]) {
  test(`a like removed while Liked Music is read ${isStored ? "again" : "for the first time"} stays removed`, async () => {
    const { youtube, start } = setUp();
    const first = start();
    await first.playlists.open(LIKED_MUSIC);
    const [unliked, ...others] = likedIn(first.playlists);
    assert.ok(unliked, "a song is liked");
    const { playlists, likes } = isStored ? first : start(new MemoryStore());
    const { made, release } = holdPage(youtube, `VL${LIKED_MUSIC}`);
    const reading = playlists.read(LIKED_MUSIC);
    await made;
    await likes.set(unliked, "none");
    release();
    await reading;
    assert.deepEqual(
      likedIn(playlists).map(({ videoId }) => videoId),
      others.map(({ videoId }) => videoId),
    );
  });
}

test("an artist followed while the list of followed artists is read is there at its next opening", async () => {
  const { youtube, start } = setUp();
  const { library, follows } = start();
  const { artists, library: inMusic } = youtube.music;
  const other = artists.find((artist) => !inMusic.followed.includes(artist));
  assert.ok(other, "an artist is not followed");
  const { made, release } = holdPage(youtube, LIBRARY_PAGES.followed.browseId);
  const reading = library.open("followed");
  await made;
  await follows.set(other.id, true);
  release();
  await reading;
  await library.open("followed");
  const listed = library.section("followed").value.places ?? [];
  assert.ok(listed.length, "the list was read");
  assert.equal(
    listed.some((each) => "item" in each && each.item.id === other.id),
    true,
  );
});

test("an artist unfollowed while the page of the artist is read is not followed after a second start", async () => {
  const { youtube, start } = setUp();
  const { artists, follows } = start();
  const [followed] = youtube.music.library.followed;
  assert.ok(followed, "an artist is followed");
  await artists.open(followed.id);
  const { made, release } = holdPage(youtube, followed.id);
  const reading = artists.read(followed.id);
  await made;
  await follows.set(followed.id, false);
  release();
  await reading;
  const second = start();
  await Promise.all([second.artists.open(followed.id), second.library.open("followed")]);
  assert.equal(second.artists.artist(followed.id).value.artist?.id, followed.id);
  assert.equal(second.follows.isFollowed(followed.id), false);
});
