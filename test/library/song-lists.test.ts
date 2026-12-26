import assert from "node:assert/strict";
import { test } from "node:test";
import { Albums } from "../../src/library/albums.ts";
import { Artists } from "../../src/library/artists.ts";
import { Playlists } from "../../src/library/playlists.ts";
import { SongLists } from "../../src/library/song-lists.ts";
import { YouTubeMusic } from "../../src/library/youtube-music.ts";
import { MemoryStore } from "../memory-store.ts";
import { PretendYouTube, SONGS_PER_ANSWER } from "../pretend/pretend-youtube.ts";

function setUp() {
  const youtube = new PretendYouTube();
  const music = new YouTubeMusic(youtube);
  const store = new MemoryStore();
  const artists = new Artists(music, store, "account");
  const lists = new SongLists(new Playlists(music, store, "account"), new Albums(music, store, "account"), artists);
  const { artists: made, songs } = youtube.music;
  const artist = made.find(({ id }) => songs.filter((song) => song.artists.some((by) => by.id === id)).length > 5);
  assert.ok(artist, "an artist has more songs than the page shows");
  const songIds = songs.filter((song) => song.artists.includes(artist)).map(({ id }) => id);
  return { youtube, artists, lists, artist, songIds };
}

const videoIdsOf = (list: ReturnType<SongLists["of"]>) =>
  list.content.value.playlist?.entries.map(({ song }) => song.videoId);

test("the list of an artist has all songs of the artist and the artist's name", async () => {
  const { lists, artist, songIds } = setUp();
  const list = lists.of({ kind: "artist", id: artist.id });
  await list.open();
  assert.deepEqual(videoIdsOf(list), songIds);
  assert.equal(list.content.value.playlist?.title, artist.name);
  assert.equal(list.content.value.isComplete, true);
});

test("the first songs of an artist do not wait for the full lists of releases", async () => {
  const { youtube, artists, lists, artist, songIds } = setUp();
  const { promise: released, resolve: release } = Promise.withResolvers<void>();
  const { call } = youtube;
  youtube.call = async (name, send) => {
    if (JSON.stringify(send).includes(`MPAD${artist.id}`)) await released;
    return call(name, send);
  };
  const list = lists.of({ kind: "artist", id: artist.id });
  await list.openStart();
  assert.equal(artists.artist(artist.id).value.isComplete, false);
  assert.deepEqual(videoIdsOf(list), songIds);
  release();
  await list.open();
  assert.equal(artists.artist(artist.id).value.isComplete, true);
});

test("reading the list of an artist again asks for the songs too", async () => {
  const { youtube, lists, artist } = setUp();
  const list = lists.of({ kind: "artist", id: artist.id });
  await list.open();
  const before = youtube.requests.length;
  await list.read();
  const asked = youtube.requests.slice(before).map(({ body }) => body.browseId);
  assert.ok(asked.includes(artist.id), "the artist's page is asked for");
  assert.ok(asked.includes(`VLOLAK5uy_${artist.id}`), "the songs are asked for");
});

test("the list of an artist that cannot be read says so", async () => {
  const { youtube, lists, artist } = setUp();
  const list = lists.of({ kind: "artist", id: artist.id });
  youtube.failNext("/browse", "refuse");
  await list.open();
  assert.deepEqual(list.content.value, { playlist: null, isComplete: false, problem: "unreachable" });
});

test("the list of an album has its songs in their order", async () => {
  const { youtube, lists } = setUp();
  const [album] = youtube.music.albums;
  assert.ok(album, "there is an album");
  const list = lists.of({ kind: "album", id: album.id });
  await list.open();
  const { playlist, isComplete } = list.content.value;
  assert.deepEqual(
    videoIdsOf(list),
    album.songs.map(({ id }) => id),
  );
  assert.deepEqual([playlist?.title, playlist?.isOwn, isComplete], [album.title, false, true]);
});

test("the first songs of a known album do not wait while it is read again", async () => {
  const { youtube, lists } = setUp();
  const [album] = youtube.music.albums;
  assert.ok(album?.songs[0], "there is an album with a song");
  youtube.music.videos.length = 0;
  album.songs[0].isAvailable = false;
  const list = lists.of({ kind: "album", id: album.id });
  await list.open();
  const { pages, answer } = youtube.holdAnswers();
  await list.openStart();
  assert.equal(list.content.value.playlist?.title, album.title);
  answer();
  await youtube.settled();
  assert.equal(pages[0], album.id);
});

test("the songs of the library are read by the name of their page", async () => {
  const { youtube, lists } = setUp();
  const list = lists.of({ kind: "library", id: "songs" });
  await list.open();
  assert.deepEqual(
    videoIdsOf(list),
    youtube.music.library.songs.map(({ id }) => id),
  );
});

test("a playlist whose reading breaks off gives no songs instead of a part of them", async () => {
  const { youtube, lists } = setUp();
  const long = youtube.music.playlists.find(({ entries }) => entries.length > SONGS_PER_ANSWER);
  assert.ok(long, "a playlist takes several answers");
  const { call } = youtube;
  youtube.call = (name, send) => {
    if (youtube.requests.length === 1) youtube.failNext("/browse", "refuse");
    return call(name, send);
  };
  assert.deepEqual(await lists.songsOf({ kind: "playlist", id: long.id }), []);
  assert.equal(youtube.requests.length, 2);
});

test("all songs of a playlist that takes several answers are given", async () => {
  const { youtube, lists } = setUp();
  const long = youtube.music.playlists.find(({ entries }) => entries.length > SONGS_PER_ANSWER);
  assert.ok(long, "a playlist takes several answers");
  const songs = await lists.songsOf({ kind: "playlist", id: long.id });
  assert.deepEqual(
    songs.map(({ videoId }) => videoId),
    long.entries.map(({ song }) => song.id),
  );
});
