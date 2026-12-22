import assert from "node:assert/strict";
import { test } from "node:test";
import { createApp } from "../../src/state/app.ts";
import { LibraryView } from "../../src/state/library-view.ts";
import type { BrowserHistory } from "../../src/state/open-lists.ts";
import { openSettings } from "../../src/state/settings.ts";
import { MemoryStore } from "../memory-store.ts";
import { PretendYouTube, SONGS_PER_ANSWER } from "../pretend/pretend-youtube.ts";

const SITE = "https://music.youtube.com";

async function setUp({ address = "/", isSignedIn = true } = {}) {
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
  const start = () =>
    createApp({ link: youtube, store, settings, history, placeVideo: () => {}, showNormalPage: () => {} });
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
