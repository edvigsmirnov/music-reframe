import assert from "node:assert/strict";
import { test } from "node:test";
import { createApp } from "../../src/state/app.ts";
import { LibraryView } from "../../src/state/library-view.ts";
import type { BrowserHistory } from "../../src/state/open-lists.ts";
import { openSettings } from "../../src/state/settings.ts";
import { entry } from "../made-songs.ts";
import { MemoryStore } from "../memory-store.ts";
import { ALL_SONGS, channelOf } from "../pretend/answers.ts";
import { PretendYouTube, SONGS_PER_ANSWER } from "../pretend/pretend-youtube.ts";

const SITE = "https://music.youtube.com";

async function setUp({ address = "/", isSignedIn = true, showNormalPage = () => {} } = {}) {
  const youtube = new PretendYouTube();
  youtube.isSignedIn = isSignedIn;
  const store = new MemoryStore();
  const goTo = (state: unknown, to: string) => {
    history.state = state;
    history.address = SITE + to;
  };
  const history = {
    address: SITE + address,
    state: null as unknown,
    push: goTo,
    replace: goTo,
    back: () => assert.fail("nothing here goes back"),
    forward: () => assert.fail("nothing here goes forward"),
  } satisfies BrowserHistory;
  const settings = await openSettings(store);
  const start = () => createApp({ link: youtube, store, settings, history, placeVideo: () => {}, showNormalPage });
  return { youtube, history, start };
}

test("playing an artist with many songs asks once for each part and queues them all", async () => {
  const { youtube, start } = await setUp({ isSignedIn: false });
  const [artist] = youtube.music.artists;
  assert.ok(artist, "there is an artist");
  for (const song of youtube.music.songs) if (!song.artists.includes(artist)) song.artists = [...song.artists, artist];
  assert.ok(youtube.music.songs.length > 2 * SONGS_PER_ANSWER, "the songs take several answers");
  const app = await start();
  await app.playPlace({ kind: "artist", id: artist.id });
  const asked = youtube.requests.map(({ body }) => JSON.stringify(body));
  assert.deepEqual(asked, [...new Set(asked)]);
  const playable = youtube.music.songs.filter(({ isAvailable }) => isAvailable);
  assert.equal(app.player.queue.value?.songs.length, playable.length);
});

test("a found album asks for its page and its recordings together", async () => {
  const { youtube, start } = await setUp();
  const [made] = youtube.music.albums;
  assert.ok(made, "there is an album");
  const app = await start();
  await app.artists.open(made.artist.id);
  const release = app.artists.artist(made.artist.id).value.artist?.releases.find(({ id }) => id === made.id);
  assert.ok(release, "the artist has the album");
  await youtube.settled();
  const { pages, answer } = youtube.holdAnswers();
  app.openFound({ kind: "album", album: release });
  await new Promise(setImmediate);
  assert.deepEqual(app.right.current.value?.detail, { kind: "album", id: made.id });
  assert.deepEqual(pages.toSorted(), [made.id, `VL${ALL_SONGS}${made.id}`].toSorted());
  answer();
  await youtube.settled();
});

test("an artist's public address opens all songs of the artist in the middle", async () => {
  const { history, start } = await setUp({ address: "/@OddHarbour" });
  const app = await start();
  assert.deepEqual(app.lists.view.value?.place, { kind: "artist", id: "UCdemo2" });
  assert.equal(history.address, `${SITE}/channel/UCdemo2`);
});

test("the address of a search opens it on the right, beside the list opened last", async () => {
  const { start } = await setUp({ address: "/search?q=rain" });
  const app = await start();
  assert.deepEqual(app.right.current.value?.detail, { kind: "search", id: "rain" });
  assert.deepEqual(app.lists.view.value?.place, { kind: "playlist", id: "LM" });
});

test("the albums of the library open in the middle, and the filter looks through titles and artists", async () => {
  const { youtube, start } = await setUp({ address: "/library/albums" });
  const { albums } = youtube.music.library;
  const [first] = albums;
  assert.ok(first, "the library has an album");
  const app = await start();
  const view = app.lists.view.value;
  assert.ok(view instanceof LibraryView, "the middle shows places");
  await view.read();
  assert.equal(view.shown.value.length, albums.length);
  view.filter.value = first.title;
  const titles = view.shown.value.map((found) => found.kind === "album" && found.album.title);
  assert.deepEqual(new Set(titles), new Set([first.title]));
});

test("songs are compared with an open playlist only", async () => {
  const { start } = await setUp({ address: "/playlist?list=PLdemo0" });
  const app = await start();
  const firstOfOpenList = async () => {
    const view = app.lists.songView.value;
    await view?.list.open();
    const first = view?.content.value.playlist?.entries[0]?.song;
    assert.ok(first, "the open list has a song");
    return first;
  };
  const ofPlaylist = await firstOfOpenList();
  assert.equal(app.presence.value(ofPlaylist), "here");
  app.openList({ kind: "library", id: "songs" });
  const ofLibrary = await firstOfOpenList();
  assert.equal(app.presence.value(ofLibrary), null);
});

test("a like and a followed artist from the normal page show after the way back", async () => {
  const { youtube, start } = await setUp();
  const { songs, artists, library } = youtube.music;
  const plain = songs.find(({ like }) => like === "INDIFFERENT");
  const artist = artists.find((each) => !library.followed.includes(each));
  assert.ok(plain && artist, "there are a song without a like and an artist nobody follows");
  const { song } = entry(plain.id);
  const app = await start();
  const shown = () => [app.reactions.likeOf(song), app.reactions.isFollowed(artist.id)];
  await youtube.settled();
  assert.deepEqual(shown(), ["none", false]);
  await youtube.call("request", { path: "/like/like", body: { target: { videoId: plain.id } } });
  await youtube.call("request", { path: "/subscription/subscribe", body: { channelIds: [channelOf(artist)] } });
  await app.followAddress();
  await youtube.settled();
  assert.deepEqual(shown(), ["like", true]);
});

test("opening YouTube Music's settings keeps our screen", async () => {
  const { start } = await setUp({ showNormalPage: () => assert.fail("the normal page took the place of our screen") });
  const app = await start();
  assert.doesNotThrow(() => app.showPageSettings());
});

/** The app with an album of three songs or more playing from its first song. */
async function playing() {
  const { youtube, start } = await setUp();
  const app = await start();
  const album = youtube.music.albums.find(({ songs }) => songs.filter(({ isAvailable }) => isAvailable).length > 2);
  assert.ok(album, "there is an album with three songs");
  await app.playPlace({ kind: "album", id: album.id });
  const song = app.player.song.value;
  assert.ok(song, "a song plays");
  return { app, song };
}

test("the opened details of the playing song go along to the next song", async () => {
  const { app, song } = await playing();
  app.openSong(song, "lyrics");
  await app.player.next();
  const next = app.player.song.value;
  assert.notEqual(next?.videoId, song.videoId);
  assert.deepEqual(app.right.current.value?.detail, { kind: "song", id: next?.videoId });
  app.right.back();
  assert.equal(app.right.current.value, null);
});

test("the opened details of another song stay when the music goes on", async () => {
  const { app, song } = await playing();
  const other = app.player.queue.value?.songs.at(-1);
  assert.ok(other && other.videoId !== song.videoId, "the queue ends with another song");
  app.openSong(other);
  const { length } = app.player.queue.value?.songs ?? [];
  assert.ok(length > 2, "the next song is not the opened one");
  await app.player.next();
  assert.deepEqual(app.right.current.value?.detail, { kind: "song", id: other.videoId });
});

/** The app and songs that can be played: two of one artist, then two of another. */
async function withSongs() {
  const { youtube, start } = await setUp();
  const app = await start();
  const byArtist = youtube.music.artists
    .slice(0, 2)
    .map((artist) =>
      youtube.music.songs.filter(
        ({ artists, isAvailable }) => isAvailable && artists.length === 1 && artists[0] === artist,
      ),
    );
  const songs = byArtist
    .flatMap((own) => own.slice(0, 2))
    .map(({ id, title, artists }) => entry(id, { title, artists }).song);
  assert.equal(songs.length, 4);
  const placeOf = new Map(songs.map(({ videoId }, place) => [videoId, place]));
  /** The places of the songs in the queue; undefined for one that joined it. */
  const queued = () => app.player.queue.value?.songs.map(({ videoId }) => placeOf.get(videoId)) ?? [];
  return { youtube, app, songs, queued };
}

test("similar songs join a queue at its last song as soon as the user turns them on", async () => {
  const { youtube, app, songs, queued } = await withSongs();
  await app.playSongs(songs.slice(0, 1), 0, "Song");
  assert.deepEqual(queued(), [0]);
  app.settings.isAutoplayOn.value = true;
  await youtube.settled();
  assert.ok(queued().length > 1, "songs joined the queue");
});

test("similar songs join at the last song once nothing repeats any more", async () => {
  const { app, songs, queued } = await withSongs();
  app.settings.isAutoplayOn.value = true;
  await app.player.switchRepeat();
  await app.playSongs(songs.slice(0, 1), 0, "Song");
  await app.player.switchRepeat();
  assert.deepEqual([app.player.repeat.value, queued()], ["one", [0]]);
  await app.player.switchRepeat();
  assert.equal(app.player.repeat.value, "off");
  assert.ok(queued().length > 1, "songs joined the queue");
});

for (const [kind, after] of [
  ["random", [0, 1, 2, 3]],
  ["spread", [0, 2, 1, 3]],
] as const) {
  test(`with the setting "${kind}", shuffle puts two songs of each of two artists in the order ${after}`, async (t) => {
    const { app, songs, queued } = await withSongs();
    // With the highest numbers a random order leaves the songs as they are.
    t.mock.method(Math, "random", () => 0.999);
    app.settings.shuffleKind.value = kind;
    await app.player.playShuffled(songs, { title: "Songs", place: null });
    assert.deepEqual(queued(), after);
  });
}

test("shuffle plays a song that was heard lately after the others", async (t) => {
  const { app, songs, queued } = await withSongs();
  t.mock.method(Math, "random", () => 0.999);
  const twoArtists = [songs[0], songs[2]].filter((song) => song !== undefined);
  await app.playSongs(twoArtists, 0, "Songs");
  await app.player.playShuffled(twoArtists, { title: "Songs", place: null });
  assert.deepEqual(queued(), [2, 0]);
});
