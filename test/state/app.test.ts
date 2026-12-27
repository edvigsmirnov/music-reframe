import assert from "node:assert/strict";
import { type TestContext, test } from "node:test";
import { type App, createApp } from "../../src/state/app.ts";
import { DuplicatesView } from "../../src/state/duplicates-view.ts";
import { LibraryView } from "../../src/state/library-view.ts";
import type { BrowserHistory } from "../../src/state/open-lists.ts";
import { openSettings } from "../../src/state/settings.ts";
import { texts } from "../../src/texts/texts.ts";
import { entry } from "../made-songs.ts";
import { MemoryStore } from "../memory-store.ts";
import { ALL_SONGS, channelOf } from "../pretend/answers.ts";
import type { DemoAlbum } from "../pretend/music.ts";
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
  const nothing = () => {};
  const surroundings = { placeVideo: nothing, saveFile: nothing, showNormalPage };
  const start = () => createApp({ link: youtube, store, settings, history, ...surroundings });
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

/** Keeps the answers of YouTube Music back while the player goes on. */
function holdRequests(youtube: PretendYouTube): () => void {
  const { promise, resolve } = Promise.withResolvers<void>();
  const { call } = youtube;
  youtube.call = async (name, send) => {
    if (name === "request") await promise;
    return call(name, send);
  };
  return resolve;
}

for (const [what, begin] of [
  ["an album", (app: App, { id }: DemoAlbum) => app.playPlace({ kind: "album", id })],
  ["a radio", (app: App, { id }: DemoAlbum) => app.queueActions.startRadio({ kind: "album", id }, "Album")],
] as const) {
  test(`${what} that arrives late does not take the place of a song started after it`, async () => {
    const { youtube, start } = await setUp();
    const app = await start();
    await youtube.settled();
    const [album] = youtube.music.albums;
    const later = youtube.music.songs.find((song) => song.isAvailable && song.album !== album);
    assert.ok(album && later, "there are an album and a song outside it");
    const answer = holdRequests(youtube);
    const beginning = begin(app, album);
    await app.playSongs([entry(later.id).song], 0, "Later");
    answer();
    await beginning;
    assert.equal(app.player.queue.value?.source?.title, "Later");
  });
}

test("playing an album that cannot be read says so", async (t) => {
  // A message on screen would keep the test process running until it closes.
  t.mock.timers.enable({ apis: ["setTimeout"] });
  t.mock.method(console, "error", () => {});
  const { youtube, start } = await setUp();
  const app = await start();
  await youtube.settled();
  const [album] = youtube.music.albums;
  assert.ok(album, "there is an album");
  // An album asks for its page and its recordings.
  for (let request = 0; request < 2; request++) youtube.failNext("/browse", "refuse");
  await app.playPlace({ kind: "album", id: album.id });
  assert.deepEqual([app.player.queue.value, app.messages.current.value?.text], [null, texts.songsUnread]);
});

test("music and repeating of the normal page show on the first visit, and a changed repeating after the way back", async () => {
  const { youtube, start } = await setUp();
  const { player: page, music } = youtube;
  const ids = music.songs.filter(({ isAvailable }) => isAvailable).map(({ id }) => id);
  page.startSongs({ videoIds: ids.slice(0, 3) });
  page.repeatMode = "ONE";
  const app = await start();
  await youtube.settled();
  assert.deepEqual(
    app.player.queue.value?.songs.map(({ videoId }) => videoId),
    ids.slice(0, 3),
  );
  assert.equal(app.player.repeat.value, "one");
  page.repeatMode = "NONE";
  await app.followAddress();
  await youtube.settled();
  assert.equal(app.player.repeat.value, "off");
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

test("each account starts with the playlist opened last in it", async () => {
  const { youtube, history, start } = await setUp();
  const { call } = youtube;
  let accountKey = "first";
  youtube.call = async (name, send) => {
    const answer = await call(name, send);
    return name === "accountKey" ? (accountKey as typeof answer) : answer;
  };
  /** Starts anew in an account, as the page does after the choice of another one. */
  const startIn = async (key: string) => {
    accountKey = key;
    Object.assign(history, { address: `${SITE}/`, state: null });
    const app = await start();
    await youtube.settled();
    return app;
  };
  const first = await startIn("first");
  first.openList({ kind: "playlist", id: "PLdemo0" });
  await youtube.settled();
  const second = await startIn("second");
  assert.deepEqual(second.lists.view.value?.place, { kind: "playlist", id: "LM" });
  const firstAgain = await startIn("first");
  assert.deepEqual(firstAgain.lists.view.value?.place, { kind: "playlist", id: "PLdemo0" });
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

test("songs added and a playlist made on the normal page show after the way back", async (t) => {
  const { youtube, app } = await withOwnPlaylist(t);
  const { songs, playlists } = youtube.music;
  const [mine, beside] = playlists.filter(({ id }) => id === "PLmine" || id === "PLdemo0");
  const added = songs.find(
    (song) => ![mine, beside].some((playlist) => playlist?.entries.some((each) => each.song === song)),
  );
  assert.ok(mine && beside && added, "there are two playlists and a song outside them");
  app.openDetail({ kind: "playlist", id: beside.id });
  await youtube.settled();
  for (const playlist of [mine, beside]) playlist.entries.push({ id: `added-${playlist.id}`, song: added });
  playlists.push({ id: "PLmade", title: "Made", owner: null, privacy: "PRIVATE", entries: [] });
  await app.followAddress();
  await youtube.settled();
  const lastIn = (id: string) => app.playlists.playlist(id).value.playlist?.entries.at(-1)?.song.videoId;
  assert.deepEqual([lastIn(mine.id), lastIn(beside.id)], [added.id, added.id]);
  assert.ok(app.playlists.list.value?.some(({ id }) => id === "PLmade"));
});

test("a song that took the place of another on the normal page shows in both open playlists after the way back", async (t) => {
  const { youtube, app } = await withOwnPlaylist(t);
  const { songs, playlists } = youtube.music;
  const open = playlists.filter(({ id }) => id === "PLmine" || id === "PLdemo0");
  const added = songs.find((song) => !open.some(({ entries }) => entries.some((each) => each.song === song)));
  assert.ok(open.length === 2 && added, "there are two playlists and a song outside them");
  app.openDetail({ kind: "playlist", id: "PLdemo0" });
  await youtube.settled();
  for (const playlist of open) playlist.entries.splice(-1, 1, { id: `added-${playlist.id}`, song: added });
  await app.followAddress();
  await youtube.settled();
  const lastIn = (id: string) => app.playlists.playlist(id).value.playlist?.entries.at(-1)?.song.videoId;
  assert.deepEqual([lastIn("PLmine"), lastIn("PLdemo0")], [added.id, added.id]);
});

test("a copy replaced on the normal page leaves the open duplicates after the way back", async (t) => {
  const { youtube, app } = await withOwnPlaylist(t);
  const { songs, playlists } = youtube.music;
  const mine = playlists.find(({ id }) => id === "PLmine");
  const [first, , other] = songs;
  assert.ok(mine && first && other, "there are the playlist and three songs");
  mine.entries.push({ id: "second-copy", song: first });
  await app.playlists.read("PLmine");
  app.openList({ kind: "duplicates", id: "PLmine" });
  await youtube.settled();
  const view = app.lists.view.value;
  assert.ok(view instanceof DuplicatesView, "the duplicates are open");
  assert.equal(view.groups.value.length, 1);
  mine.entries.splice(0, 1, { id: "replaced", song: other });
  await app.followAddress();
  await youtube.settled();
  assert.deepEqual(view.groups.value, []);
});

test("an album saved on the normal page shows in the open albums of the library after the way back", async () => {
  const { youtube, start } = await setUp();
  const { albums, library } = youtube.music;
  const saved = albums.find((album) => !library.albums.includes(album));
  assert.ok(saved, "there is an album outside the library");
  const app = await start();
  app.openList({ kind: "library", id: "albums" });
  await youtube.settled();
  library.albums.unshift(saved);
  await app.followAddress();
  await youtube.settled();
  const view = app.lists.view.value;
  assert.ok(view instanceof LibraryView, "the albums of the library are open");
  assert.ok(view.content.value.places?.some((each) => each.kind === "album" && each.album.id === saved.id));
});

test("a song heard on the normal page shows in the open listening history after the way back", async () => {
  const { youtube, start } = await setUp();
  const { songs, library } = youtube.music;
  const heard = songs.find((song) => !library.history.includes(song));
  assert.ok(heard, "there is a song outside the history");
  const app = await start();
  app.openList({ kind: "library", id: "history" });
  await youtube.settled();
  library.history.unshift(heard);
  await app.followAddress();
  await youtube.settled();
  assert.equal(app.lists.songView.value?.content.value.playlist?.entries[0]?.song.videoId, heard.id);
});

test("the queue names the listening history when it plays from there", async () => {
  const { youtube, start } = await setUp();
  const app = await start();
  app.openList({ kind: "library", id: "history" });
  await youtube.settled();
  const view = app.lists.songView.value;
  assert.ok(view, "the history is open as the list");
  app.playView(view, 0);
  await youtube.settled();
  assert.equal(app.player.queue.value?.source?.title, texts.librarySources.history);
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

/** The app with an own playlist of two songs, "Mine", which was opened last. */
async function withOwnPlaylist(t: TestContext) {
  // A message on screen would keep the test process running until it closes.
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { youtube, history, start } = await setUp();
  const { songs, playlists } = youtube.music;
  const entries = songs.slice(0, 2).map((song) => ({ id: `mine-${song.id}`, song }));
  playlists.splice(1, 0, { id: "PLmine", title: "Mine", owner: null, privacy: "PRIVATE", entries });
  const app = await start();
  await youtube.settled();
  app.openList({ kind: "playlist", id: "PLmine" });
  await youtube.settled();
  const place = () => app.lists.view.value?.place;
  assert.deepEqual(place(), { kind: "playlist", id: "PLmine" });
  const ended = () => Promise.all(app.edits.all.value.map((edit) => app.edits.finished(edit)));
  return { youtube, app, history, place, ended };
}

test("a deleted playlist closes in the middle and on the right, and the next start does not open it", async (t) => {
  const { youtube, app, place, ended } = await withOwnPlaylist(t);
  app.openDetail({ kind: "playlist", id: "PLmine" });
  await app.editing.delete("PLmine");
  assert.deepEqual(place(), { kind: "playlist", id: "LM" });
  assert.equal(app.right.current.value, null);
  const openedIds = Object.values(app.settings.playlistOpenedAt.value).flatMap((times) => Object.keys(times));
  assert.equal(openedIds.includes("PLmine"), false);
  await ended();
  assert.equal(
    youtube.music.playlists.some(({ id }) => id === "PLmine"),
    false,
  );
});

test("an edit that YouTube Music refuses says what was not finished and why", async (t) => {
  const { youtube, app } = await withOwnPlaylist(t);
  await app.playlists.open("PLmine");
  const [first] = app.playlists.playlist("PLmine").value.playlist?.entries ?? [];
  assert.ok(first, "the playlist has a song");
  const { playlists } = youtube.music;
  playlists.splice(
    playlists.findIndex(({ id }) => id === "PLmine"),
    1,
  );
  await app.editing.remove({ playlistId: "PLmine", entries: [first] });
  await youtube.settled();
  assert.equal(app.messages.current.value?.text, "Not finished: Removed 1 song from Mine (YouTube Music refused it)");
});

test("the way back does not lead to a deleted playlist", async (t) => {
  const { youtube, app, history, place, ended } = await withOwnPlaylist(t);
  const { state, address } = history;
  app.openList({ kind: "playlist", id: "PLdemo0" });
  app.openDetail({ kind: "playlist", id: "PLmine" });
  app.openDetail({ kind: "history", id: "all" });
  await youtube.settled();
  await app.editing.delete("PLmine");
  await ended();
  Object.assign(history, { state, address });
  app.lists.followHistory();
  app.right.back();
  assert.deepEqual(place(), { kind: "playlist", id: "PLdemo0" });
  assert.equal(app.right.current.value, null);
});

test("the duplicates of a deleted playlist close too", async (t) => {
  const { app, place, ended } = await withOwnPlaylist(t);
  app.openList({ kind: "duplicates", id: "PLmine" });
  await app.editing.delete("PLmine");
  assert.deepEqual(place(), { kind: "playlist", id: "LM" });
  await ended();
});

test("a deleted playlist leaves another open list alone", async (t) => {
  const { app, place, ended } = await withOwnPlaylist(t);
  app.openList({ kind: "playlist", id: "PLdemo0" });
  await app.editing.delete("PLmine");
  assert.deepEqual(place(), { kind: "playlist", id: "PLdemo0" });
  await ended();
});

test("a new playlist opens once YouTube Music has it", async (t) => {
  const { youtube, app, place } = await withOwnPlaylist(t);
  await app.createPlaylist("Made just now");
  const made = youtube.music.playlists.find(({ title }) => title === "Made just now");
  assert.ok(made, "YouTube Music has the playlist");
  assert.deepEqual(place(), { kind: "playlist", id: made.id });
});

test("a new playlist does not take the place of a list opened meanwhile", async (t) => {
  const { youtube, app, place } = await withOwnPlaylist(t);
  const { answer } = youtube.holdAnswers();
  const creation = app.createPlaylist("Made just now");
  app.openList({ kind: "playlist", id: "PLdemo0" });
  answer();
  await creation;
  assert.equal(
    youtube.music.playlists.some(({ title }) => title === "Made just now"),
    true,
  );
  assert.deepEqual(place(), { kind: "playlist", id: "PLdemo0" });
});

test("a heart pressed on a song of an edit under way counts after the edit", async (t) => {
  const { youtube, app, ended } = await withOwnPlaylist(t);
  const plain = youtube.music.songs.find(({ like }) => like === "INDIFFERENT");
  assert.ok(plain, "there is a song without a like");
  const { song } = entry(plain.id);
  const { answer } = youtube.holdAnswers();
  await app.editing.likeAll([song], "like");
  assert.equal(app.reactions.likeOf(song), "like");
  await app.reactions.toggleLike(song, "like");
  assert.equal(app.reactions.likeOf(song), "none");
  const sent = youtube.requests.length;
  answer();
  await youtube.settled();
  // The second edit waits for its turn between two requests.
  t.mock.timers.runAll();
  await ended();
  const likeRequests = youtube.requests.slice(sent).map(({ path }) => path);
  assert.deepEqual(
    likeRequests.filter((path) => path.startsWith("/like/")),
    ["/like/like", "/like/removelike"],
  );
  assert.deepEqual([app.reactions.likeOf(song), plain.like], ["none", "INDIFFERENT"]);
});
