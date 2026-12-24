import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { pageQueue, setRepeatOne, setUpcoming, startSongs } from "../../src/link/queue.ts";

type Item = { playlistPanelVideoRenderer: { videoId: string } };

/** The page's queue and its requests; a request is answered when the test says so. */
class PretendPage {
  queue = { items: [] as Item[], selectedItemIndex: -1, nextQueueItemId: 1 };
  repeatMode = "NONE";
  /** Songs YouTube does not have: the real one answers a request that names one with error 404. */
  readonly missing = new Set<string>();
  /** The code of the error that answers the next request. */
  nextError: number | null = null;
  readonly #answers = new Map<string, () => void>();

  querySelector(selector: string) {
    if (selector === "ytmusic-app") return { networkManager: { fetch: this.#fetch } };
    const getState = () => ({ queue: { ...this.queue, repeatMode: this.repeatMode } });
    return { queue: { store: { store: { getState, dispatch: this.#dispatch } } } };
  }

  get ids() {
    return this.queue.items.map((item) => item.playlistPanelVideoRenderer.videoId);
  }

  get playingId() {
    return this.queue.items[this.queue.selectedItemIndex]?.playlistPanelVideoRenderer.videoId;
  }

  answer(videoId: string) {
    const answer = this.#answers.get(videoId);
    assert.ok(answer, `the page was asked for ${videoId}`);
    answer();
  }

  #fetch = (_path: string, { videoIds }: { videoIds: string[] }) =>
    new Promise((resolve, reject) => {
      const code = this.nextError ?? (videoIds.some((id) => this.missing.has(id)) ? 404 : null);
      this.nextError = null;
      if (code) return reject({ error: { code } });
      const queueDatas = videoIds.map((videoId) => ({ content: { playlistPanelVideoRenderer: { videoId } } }));
      this.#answers.set(videoIds[0] ?? "", () => resolve({ queueDatas }));
    });

  #dispatch = ({ type, payload }: { type: string; payload: unknown }) => {
    const { items, selectedItemIndex } = this.queue;
    if (type === "SET_INDEX") this.queue = { ...this.queue, selectedItemIndex: payload as number };
    if (type === "SET_REPEAT") this.repeatMode = payload as string;
    if (type !== "UPDATE_ITEMS") return;
    this.queue = {
      ...this.queue,
      items: [...items.slice(0, selectedItemIndex + 1), ...(payload as { items: Item[] }).items],
    };
  };
}

const page = new PretendPage();
before(() => Object.assign(globalThis, { document: page }));
after(() => Reflect.deleteProperty(globalThis, "document"));

test("the song chosen last plays although an earlier choice is answered after it", async () => {
  const early = startSongs({ videoIds: ["early"] });
  const late = startSongs({ videoIds: ["late"] });
  await new Promise(setImmediate);
  page.answer("late");
  await late;
  page.answer("early");
  await early;
  assert.equal(page.playingId, "late");
});

test("the last change of what comes next stands although an earlier one is answered after it", async () => {
  const playing = "playing";
  const start = startSongs({ videoIds: [playing] });
  await new Promise(setImmediate);
  page.answer(playing);
  await start;
  const early = setUpcoming({ playing, videoIds: ["old next"] });
  const late = setUpcoming({ playing, videoIds: ["new next"] });
  await new Promise(setImmediate);
  page.answer("new next");
  page.answer("old next");
  assert.deepEqual([await early, await late], [false, true]);
  assert.deepEqual(page.ids.slice(page.queue.selectedItemIndex), [playing, "new next"]);
});

/** Starts a song and waits until it plays. */
async function play(videoId: string) {
  const started = startSongs({ videoIds: [videoId] });
  await new Promise(setImmediate);
  page.answer(videoId);
  await started;
}

test("a song YouTube does not have is left out and the songs around it play", async () => {
  page.missing.add("removed");
  const started = startSongs({ videoIds: ["before it", "removed", "after it"] });
  await new Promise(setImmediate);
  page.answer("before it");
  page.answer("after it");
  await started;
  assert.deepEqual(page.ids.slice(page.queue.selectedItemIndex), ["before it", "after it"]);
});

test("a chosen song YouTube does not have fails, and no other song plays in its place", async () => {
  await play("playing on");
  page.missing.add("removed too");
  const started = startSongs({ videoIds: ["removed too", "the one after it"] });
  const failed = assert.rejects(started, /cannot play this song/);
  await new Promise(setImmediate);
  page.answer("the one after it");
  await failed;
  assert.equal(page.playingId, "playing on");
});

test("a failed request leaves what comes next as it was", async () => {
  await play("still playing");
  const set = setUpcoming({ playing: "still playing", videoIds: ["next"] });
  await new Promise(setImmediate);
  page.answer("next");
  await set;
  page.nextError = 500;
  await assert.rejects(setUpcoming({ playing: "still playing", videoIds: ["next", "another"] }), /error 500/);
  assert.deepEqual(page.ids.slice(page.queue.selectedItemIndex), ["still playing", "next"]);
});

test("repeating one song is switched in the page's own queue", async () => {
  await setRepeatOne(true);
  assert.equal(page.repeatMode, "ONE");
  await setRepeatOne(false);
  assert.equal(page.repeatMode, "NONE");
});

test("a change of what comes next waits for the song that is being started", async () => {
  const started = startSongs({ videoIds: ["chosen", "chosen next"] });
  const changed = setUpcoming({ playing: "chosen", videoIds: ["added next"] });
  await new Promise(setImmediate);
  page.answer("added next");
  page.answer("chosen");
  await started;
  assert.equal(await changed, true);
  assert.deepEqual(page.ids.slice(page.queue.selectedItemIndex), ["chosen", "added next"]);
});

test("the page's queue is told with the place of its playing song and what it repeats", async () => {
  await setRepeatOne(true);
  const { items, index, repeatMode } = await pageQueue();
  assert.deepEqual(JSON.parse(items), page.queue.items);
  assert.deepEqual([index, repeatMode], [page.queue.selectedItemIndex, "ONE"]);
});
