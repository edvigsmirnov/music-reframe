import assert from "node:assert/strict";
import { test } from "node:test";
import { createApp } from "../../src/state/app.ts";
import { pressKey } from "../../src/state/keys.ts";
import { openSettings } from "../../src/state/settings.ts";
import type { Song } from "../../src/youtube/types.ts";
import { MemoryStore } from "../memory-store.ts";
import type { DemoSong } from "../pretend/music.ts";
import { PretendYouTube } from "../pretend/pretend-youtube.ts";

/** Stand-ins for the elements of a page, which Node has not. */
class PretendElement {
  closest = () => null;
}
class PretendCheckbox extends PretendElement {
  type = "checkbox";
}
const elements = { HTMLElement: PretendElement, HTMLInputElement: PretendCheckbox };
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
  const surroundings = { placeVideo: nothing, showNormalPage: nothing };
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
  return { app, press, likesAsked };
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
  const isTaken = press(" ", {}, new PretendCheckbox());
  assert.deepEqual([isTaken, app.player.state.value.isPlaying], [false, true]);
  assert.equal(press(" "), true);
  assert.equal(app.player.state.value.isPlaying, false);
});
