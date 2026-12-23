import assert from "node:assert/strict";
import { test } from "node:test";
import { Albums } from "../../src/library/albums.ts";
import { Artists } from "../../src/library/artists.ts";
import { Likes } from "../../src/library/likes.ts";
import { Playlists } from "../../src/library/playlists.ts";
import { YouTubeMusic } from "../../src/library/youtube-music.ts";
import { LIKED_MUSIC } from "../../src/rules/places.ts";
import type { Song } from "../../src/youtube/types.ts";
import { MemoryStore } from "../memory-store.ts";
import type { DemoArtist, DemoMusic, DemoSong } from "../pretend/music.ts";
import { PretendYouTube } from "../pretend/pretend-youtube.ts";

async function setUp() {
  const youtube = new PretendYouTube();
  const store = new MemoryStore();
  const start = () => {
    const music = new YouTubeMusic(youtube);
    const playlists = new Playlists(music, store, "account");
    const [albums, artists] = [new Albums(music, store, "account"), new Artists(music, store, "account")];
    return { playlists, albums, artists, likes: new Likes(music, playlists) };
  };
  const { playlists, likes } = start();
  await playlists.open(LIKED_MUSIC);
  const likedIds = () => playlists.playlist(LIKED_MUSIC).value.playlist?.entries.map(({ song }) => song.videoId) ?? [];
  const inMusic = youtube.music.songs.find(({ like }) => like !== "LIKE");
  assert.ok(inMusic, "there is a song without a like");
  const plain: Song = {
    ...{ videoId: inMusic.id, title: inMusic.title, artists: [], album: null, seconds: null, cover: null },
    ...{ like: "none", isAvailable: true },
  };
  return { youtube, start, playlists, likes, likedIds, inMusic, plain };
}

test("a liked song shows its like and stands first in Liked Music", async () => {
  const { likes, likedIds, inMusic, plain } = await setUp();
  const before = likedIds();
  await likes.set(plain, "like");
  assert.equal(likes.of(plain), "like");
  assert.deepEqual(likedIds(), [plain.videoId, ...before]);
  assert.equal(inMusic.like, "LIKE");
});

test("a song that lost its like leaves Liked Music", async () => {
  const { likes, playlists, likedIds } = await setUp();
  const [first] = playlists.playlist(LIKED_MUSIC).value.playlist?.entries ?? [];
  assert.ok(first, "a song is liked");
  const others = likedIds().filter((id) => id !== first.song.videoId);
  await likes.set(first.song, "none");
  assert.equal(likes.of(first.song), "none");
  assert.deepEqual(likedIds(), others);
});

test("the number of songs of Liked Music follows a like and its removal", async () => {
  const { likes, playlists, plain } = await setUp();
  const count = () => playlists.playlist(LIKED_MUSIC).value.playlist?.songCount;
  const before = count();
  assert.ok(before, "Liked Music tells how many songs it has");
  await likes.set(plain, "like");
  assert.equal(count(), before + 1);
  await likes.set(plain, "none");
  assert.equal(count(), before);
});

test("a disliked song is not in Liked Music", async () => {
  const { likes, likedIds, inMusic, plain } = await setUp();
  await likes.set(plain, "like");
  await likes.set(plain, "dislike");
  assert.equal(likes.of(plain), "dislike");
  assert.equal(likedIds().includes(plain.videoId), false);
  assert.equal(inMusic.like, "DISLIKE");
});

test("a refused like is taken back and leaves Liked Music as it was", async () => {
  const { youtube, likes, likedIds, plain } = await setUp();
  const before = likedIds();
  youtube.failNext("/like/like", "refuse");
  await assert.rejects(likes.set(plain, "like"), /refused/);
  assert.equal(likes.of(plain), "none");
  assert.deepEqual(likedIds(), before);
});

type Library = { playlists: Playlists; albums: Albums; artists: Artists };
type StoredCopy = { idIn: (music: DemoMusic) => string | undefined; songsOf: (library: Library, id: string) => Song[] };
const hasTwoLikes = (songs: DemoSong[]) => songs.filter(({ like }) => like === "LIKE").length > 1;
const storedCopies: Record<"albums" | "playlists" | "artists", StoredCopy> = {
  albums: {
    idIn: ({ albums }) => albums.find(({ songs }) => hasTwoLikes(songs))?.id,
    songsOf: ({ albums }, id) => albums.album(id).value.album?.songs ?? [],
  },
  playlists: {
    idIn: ({ playlists }) => playlists.find(({ title }) => title === "Rain")?.id,
    songsOf: ({ playlists }, id) => playlists.playlist(id).value.playlist?.entries.map(({ song }) => song) ?? [],
  },
  artists: {
    idIn: ({ artists, songs }) => {
      const topSongs = (artist: DemoArtist) => songs.filter((song) => song.artists.includes(artist)).slice(0, 5);
      return artists.find((artist) => hasTwoLikes(topSongs(artist)))?.id;
    },
    songsOf: ({ artists }, id) => artists.artist(id).value.artist?.topSongs ?? [],
  },
};
for (const kind of ["albums", "playlists", "artists"] as const) {
  test(`only a removed like is gone from the stored copies of ${kind} after a second start`, async () => {
    const { idIn, songsOf } = storedCopies[kind];
    const { youtube, start } = await setUp();
    const id = idIn(youtube.music);
    assert.ok(id, "a copy has two liked songs");
    const liked = async (library: ReturnType<typeof start>) => {
      await Promise.all([library.playlists.open(LIKED_MUSIC), library[kind].open(id)]);
      return songsOf(library, id).filter((song) => library.likes.of(song) === "like");
    };
    const first = start();
    const [unliked, ...others] = await liked(first);
    assert.ok(unliked && others.length, "the copy shows two liked songs");
    await first.likes.set(unliked, "none");
    const videoIds = (songs: Song[]) => songs.map(({ videoId }) => videoId);
    assert.deepEqual(videoIds(await liked(start())), videoIds(others));
  });
}

test("a song whose list tells no like shows the one of Liked Music", async () => {
  const { likes, playlists } = await setUp();
  const [first] = playlists.playlist(LIKED_MUSIC).value.playlist?.entries ?? [];
  assert.ok(first, "a song is liked");
  assert.equal(likes.of({ videoId: first.song.videoId, like: "none" }), "like");
});

test("a like is still there after a second start", async () => {
  const { start, likes, plain } = await setUp();
  await likes.set(plain, "like");
  const second = start();
  await second.playlists.open(LIKED_MUSIC);
  assert.equal(second.likes.of(plain), "like");
});
