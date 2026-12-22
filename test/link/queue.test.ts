import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { startSongs } from "../../src/link/queue.ts";

type Item = { playlistPanelVideoRenderer: { videoId: string } };

/** The page's queue and its requests; a request is answered when the test says so. */
class PretendPage {
  queue = { items: [] as Item[], selectedItemIndex: -1, nextQueueItemId: 1 };
  readonly #answers = new Map<string, () => void>();

  querySelector(selector: string) {
    if (selector === "ytmusic-app") return { networkManager: { fetch: this.#fetch } };
    return { queue: { store: { store: { getState: () => ({ queue: this.queue }), dispatch: this.#dispatch } } } };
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
    new Promise((resolve) => {
      const queueDatas = videoIds.map((videoId) => ({ content: { playlistPanelVideoRenderer: { videoId } } }));
      this.#answers.set(videoIds[0] ?? "", () => resolve({ queueDatas }));
    });

  #dispatch = ({ type, payload }: { type: string; payload: unknown }) => {
    const { items, selectedItemIndex } = this.queue;
    if (type === "SET_INDEX") this.queue = { ...this.queue, selectedItemIndex: payload as number };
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
