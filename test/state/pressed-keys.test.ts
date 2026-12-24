import assert from "node:assert/strict";
import { type TestContext, test } from "node:test";
import { createApp } from "../../src/state/app.ts";
import { pressKey } from "../../src/state/keys.ts";
import { openSettings } from "../../src/state/settings.ts";
import type { Song } from "../../src/youtube/types.ts";
import { MemoryStore } from "../memory-store.ts";
import type { DemoSong } from "../pretend/music.ts";
import { PretendYouTube } from "../pretend/pretend-youtube.ts";

/** Stand-ins for the elements of a page, which Node has not. */
class PretendElement {
  closest: (selector: string) => PretendElement | null = () => null;
  dataset = {};
}
class PretendInput extends PretendElement {
  type: string;

  constructor(type: string) {
    super();
    this.type = type;
  }
}
const elements = { HTMLElement: PretendElement, HTMLInputElement: PretendInput };
Object.assign(globalThis, { ...elements, HTMLButtonElement: class extends PretendElement {} });

const asSong = ({ id, title, seconds }: DemoSong): Song => ({
  ...{ videoId: id, title, seconds, artists: [], album: null, cover: null, like: "none", isAvailable: true },
});

/** The app with songs without a like playing; `press` gives whether our screen took the key. */
async function playing({ isSignedIn = true, isVideo = false } = {}) {
  const youtube = new PretendYouTube();
  youtube.isSignedIn = isSignedIn;
  const store = new MemoryStore();
  const nothing = () => {};
  const address = "https://music.youtube.com/";
  const history = { address, state: null, push: nothing, replace: nothing, back: nothing, forward: nothing };
  const settings = await openSettings(store);
  const surroundings = { placeVideo: nothing, saveFile: nothing, showNormalPage: nothing };
  const app = await createApp({ link: youtube, store, settings, history, ...surroundings });
  const { songs, videos } = youtube.music;
  const plain = (isVideo ? videos : songs).filter(({ like, isAvailable }) => like === "INDIFFERENT" && isAvailable);
  assert.ok(plain.length > 5, "there are songs without a like");
  await app.playSongs(plain.slice(0, 5).map(asSong), 0, "Songs");
  const press = (key: string, held: Partial<KeyboardEvent> = {}, focused: PretendElement | null = null) => {
    let isTaken = false;
    const preventDefault = () => {
      isTaken = true;
    };
    const released = { ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, repeat: false };
    const screen = { activeElement: focused, querySelector: () => null };
    pressKey({ key, preventDefault, ...released, ...held } as KeyboardEvent, app, screen as unknown as ShadowRoot);
    return isTaken;
  };
  const likesAsked = () => youtube.requests.filter(({ path }) => path.startsWith("/like/")).map(({ path }) => path);
  return { youtube, app, press, likesAsked };
}

test("L gives the playing song a like once, however long it is held", async () => {
  const { app, press, likesAsked } = await playing();
  const song = app.player.song.value;
  assert.ok(song, "a song plays");
  press("l");
  for (let repeat = 0; repeat < 4; repeat++) press("l", { repeat: true });
  assert.equal(app.reactions.likeOf(song), "like");
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(likesAsked(), ["/like/like"]);
});

test("L sends nothing when nobody is signed in", async () => {
  const { app, press, likesAsked } = await playing({ isSignedIn: false });
  const song = app.player.song.value;
  assert.ok(song, "a song plays");
  press("l");
  assert.equal(app.reactions.likeOf(song), "none");
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(likesAsked(), []);
});

for (const [isVideo, after] of [
  [true, [true, false]],
  [false, [false, false]],
] as const) {
  test(`C pressed twice switches captions ${isVideo ? "on and off" : "of a song without any never"}`, async () => {
    const { app, press } = await playing({ isVideo });
    const seen = [1, 2].map(() => {
      press("c");
      return app.player.state.value.areCaptionsOn;
    });
    assert.deepEqual(seen, after);
  });
}

test("holding Shift and the right arrow goes on song by song", async () => {
  const { app, press } = await playing();
  press("ArrowRight", { shiftKey: true });
  press("ArrowRight", { shiftKey: true, repeat: true });
  assert.equal(app.player.queue.value?.index, 2);
});

test("Space pauses the music, but is left to a checkbox that has the focus", async () => {
  const { app, press } = await playing();
  const isTaken = press(" ", {}, new PretendInput("checkbox"));
  assert.deepEqual([isTaken, app.player.state.value.isPlaying], [false, true]);
  assert.equal(press(" "), true);
  assert.equal(app.player.state.value.isPlaying, false);
});

test("a letter typed into a field that filters stays in the field", async () => {
  const { app, press } = await playing();
  assert.equal(press("r", {}, new PretendInput("search")), false);
  assert.equal(app.player.repeat.value, "off");
  assert.equal(press("r"), true);
  assert.equal(app.player.repeat.value, "queue");
});

/** An own playlist of five songs, a to e, in the middle; b and c are selected, and the mark is on c. */
async function selecting(t: TestContext) {
  // A message on screen would keep the test process running until it closes.
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { youtube, app, press } = await playing();
  const entries = youtube.music.songs.slice(0, 5).map((song, index) => ({ id: "abcde"[index] ?? "", song }));
  youtube.music.playlists.splice(1, 0, { id: "PLmine", title: "Mine", owner: null, privacy: "PRIVATE", entries });
  app.openList({ kind: "playlist", id: "PLmine" });
  await youtube.settled();
  const view = app.lists.songView.value;
  assert.ok(view, "the playlist is open");
  view.select(1);
  view.select(2, { extend: true });
  const state = () => ({
    rows: view.rows.value.map(({ entry }) => entry.entryId).join(""),
    mark: view.focusedId.value,
    selected: [...view.selected.value].join(""),
  });
  const ended = () => Promise.all(app.edits.all.value.map((edit) => app.edits.finished(edit)));
  return { press, state, ended };
}

test("Delete removes the selected songs, and the mark moves on to the row after them", async (t) => {
  const { press, state, ended } = await selecting(t);
  assert.deepEqual(state(), { rows: "abcde", mark: "c", selected: "bc" });
  assert.equal(press("Delete"), true);
  assert.deepEqual(state(), { rows: "ade", mark: "d", selected: "" });
  await ended();
  assert.equal(state().rows, "ade");
});

test("Delete on a row of the right column leaves the songs selected in the list alone", async (t) => {
  const { press, state } = await selecting(t);
  const row = new PretendElement();
  row.closest = (selector) => (selector === "[data-rows]" ? row : null);
  assert.equal(press("Delete", {}, row), false);
  assert.deepEqual(state(), { rows: "abcde", mark: "c", selected: "bc" });
});
