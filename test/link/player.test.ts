import assert from "node:assert/strict";
import { afterEach, type TestContext, test } from "node:test";
import { seek, setCaptions, setMuted, setPlaying, setVolume, watchPlayer } from "../../src/link/player.ts";
import type { PlayerState } from "../../src/shared/messages.ts";
import { documentWith, PretendMoviePlayer, PretendStore } from "./pretend-page.ts";

function openPage({ hasCaptions = false } = {}) {
  const player = new PretendMoviePlayer();
  const store = new PretendStore();
  store.captionsAvailable = hasCaptions;
  Object.assign(globalThis, { document: documentWith(player, store) });
  return player;
}
afterEach(() => Reflect.deleteProperty(globalThis, "document"));

/** What the player tells from now on; the time between two looks passes only when the test says so. */
async function watched(t: TestContext, page: { hasCaptions?: boolean } = {}) {
  t.mock.timers.enable({ apis: ["setInterval"] });
  const player = openPage(page);
  const states: PlayerState[] = [];
  const failures: string[] = [];
  await watchPlayer(
    (state) => states.push(state),
    (videoId) => failures.push(videoId),
  );
  return { player, states, failures };
}

test("the player plays and pauses", async () => {
  const player = openPage();
  await setPlaying(true);
  assert.equal(player.video.paused, false);
  await setPlaying(false);
  assert.equal(player.video.paused, true);
});

test("the position and the volume are set on the player", async () => {
  const player = openPage();
  await seek({ seconds: 42 });
  await setVolume({ percent: 30 });
  assert.deepEqual([player.position, player.volume], [42, 30]);
});

test("the sound goes off and on", async () => {
  const player = openPage();
  await setMuted(true);
  assert.equal(player.isSilent, true);
  await setMuted(false);
  assert.equal(player.isSilent, false);
});

test("captions switch only when they are not yet as asked", async () => {
  const player = openPage();
  const seen: boolean[] = [];
  for (const isOn of [true, true, false, false]) {
    await setCaptions(isOn);
    seen.push(player.hasSubtitles);
  }
  assert.deepEqual(seen, [true, true, false, false]);
});

test("the state of the player is told at the start", async (t) => {
  const { states } = await watched(t, { hasCaptions: true });
  assert.deepEqual(states, [
    {
      ...{ isPlaying: false, isAd: false, seconds: 0, durationSeconds: 200, volumePercent: 50, isMuted: false },
      ...{ hasCaptions: true, areCaptionsOn: false },
    },
  ]);
});

test("a running ad counts as playing and is told as an ad", async (t) => {
  const { player, states } = await watched(t);
  player.isAd = true;
  player.playVideo();
  const { isPlaying, isAd } = states.at(-1) ?? {};
  assert.deepEqual({ isPlaying, isAd }, { isPlaying: true, isAd: true });
});

test("the position is told four times a second, and only when it changed", async (t) => {
  const { player, states } = await watched(t);
  player.position = 1;
  t.mock.timers.tick(250);
  t.mock.timers.tick(250);
  player.position = 2;
  t.mock.timers.tick(250);
  assert.deepEqual(
    states.map(({ seconds }) => seconds),
    [0, 1, 2],
  );
});

test("a song that cannot play is told by its id", async (t) => {
  const { player, failures } = await watched(t);
  player.videoId = "broken";
  player.fire("onError");
  assert.deepEqual(failures, ["broken"]);
});
