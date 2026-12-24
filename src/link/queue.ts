import type { PageQueue } from "../shared/messages.ts";
import { requestQueueItems } from "./requests.ts";
import { whenReady } from "./when-ready.ts";

type Item = Record<string, unknown>;
type Queue = {
  items: Item[];
  selectedItemIndex: number;
  nextQueueItemId: number;
  repeatMode: PageQueue["repeatMode"];
};
type Store = {
  getState(): { queue: Queue; player?: { captionsAvailable?: boolean } };
  dispatch(action: { type: string; payload: unknown }): void;
  subscribe(listener: () => void): void;
};
type QueueElement = Element & { queue?: { store?: { store?: Store } } };
type VideoItem = { videoId?: string };
type WrappedItem = { primaryRenderer?: { playlistPanelVideoRenderer?: VideoItem } };

const pageStore = () =>
  whenReady(() => document.querySelector<QueueElement>("ytmusic-player-queue")?.queue?.store?.store);

/** The page's items for songs, kept so a song played again needs no request. */
const knownItems = new Map<string, Item>();
/** The ids of songs YouTube does not have, for example because they were removed. */
const missingSongs = new Set<string>();

/** True while we change the queue ourselves, so the change is not told as the page's own. */
let isOurChange = false;

function videoIdOf(item: Item | undefined): string | undefined {
  const wrapped = (item?.playlistPanelVideoWrapperRenderer as WrappedItem | undefined)?.primaryRenderer;
  return ((item?.playlistPanelVideoRenderer as VideoItem | undefined) ?? wrapped?.playlistPanelVideoRenderer)?.videoId;
}

const playingId = ({ items, selectedItemIndex }: Queue) => videoIdOf(items[selectedItemIndex]);

/** Asks for the items of these songs. One song YouTube does not have spoils the answer for all, so halves are asked for then. */
async function learnItems(videoIds: string[]): Promise<void> {
  const items = await requestQueueItems(videoIds);
  if (!items) {
    if (videoIds.length === 1) {
      for (const id of videoIds) missingSongs.add(id);
      return;
    }
    const middle = Math.ceil(videoIds.length / 2);
    await Promise.all([learnItems(videoIds.slice(0, middle)), learnItems(videoIds.slice(middle))]);
    return;
  }
  // The answer can name another version of a song, so its place in the answer counts when it is complete.
  for (const [index, item] of items.entries()) {
    const id = items.length === videoIds.length ? videoIds[index] : videoIdOf(item);
    if (id) knownItems.set(id, item);
  }
}

/** The items in the order of the ids; songs YouTube has no item for are left out. */
async function itemsOf(videoIds: string[]): Promise<Item[]> {
  const unknown = [...new Set(videoIds)].filter((id) => !knownItems.has(id) && !missingSongs.has(id));
  if (unknown.length) await learnItems(unknown);
  // Copies, since the page writes an id of its own into each item.
  const known = videoIds.map((id) => knownItems.get(id)).filter((item) => item !== undefined);
  return known.map((item) => structuredClone(item));
}

function change(run: () => void) {
  isOurChange = true;
  try {
    run();
  } finally {
    isOurChange = false;
  }
}

/** Keeps the playing song and what stands before it, and replaces everything after it. */
function replaceUpcoming(store: Store, items: Item[]) {
  const { nextQueueItemId, selectedItemIndex } = store.getState().queue;
  const payload = { items, nextQueueItemId, currentIndex: selectedItemIndex, shouldAssignIds: true };
  store.dispatch({ type: "UPDATE_ITEMS", payload });
}

/** Counts the starts, so a start whose items arrive late does not overtake a later one. */
let lastStart = 0;
/** Ends with the last start. Until then the song before it still plays. */
let starting: Promise<unknown> = Promise.resolve();

export function startSongs(songs: { videoIds: string[] }): Promise<null> {
  const started = start(songs);
  starting = started.catch(() => {});
  return started;
}

async function start({ videoIds }: { videoIds: string[] }): Promise<null> {
  const turn = ++lastStart;
  const store = await pageStore();
  const items = await itemsOf(videoIds);
  if (turn !== lastStart) return null;
  const [chosen] = videoIds;
  // Without its item the song after it would play in its place.
  if (!chosen || !knownItems.has(chosen)) throw new Error("YouTube Music cannot play this song");
  change(() => {
    const isEmpty = store.getState().queue.items.length === 0;
    replaceUpcoming(store, items);
    const { selectedItemIndex } = store.getState().queue;
    store.dispatch({ type: "SET_INDEX", payload: isEmpty ? 0 : selectedItemIndex + 1 });
  });
  return null;
}

/** Counts the changes, so one whose items arrive late does not undo a later one. */
let lastUpcoming = 0;

export async function setUpcoming(upcoming: { playing: string; videoIds: string[] }): Promise<boolean> {
  const turn = ++lastUpcoming;
  const store = await pageStore();
  const items = await itemsOf(upcoming.videoIds);
  await starting;
  if (turn !== lastUpcoming || playingId(store.getState().queue) !== upcoming.playing) return false;
  change(() => replaceUpcoming(store, items));
  return true;
}

export async function setRepeatOne(isOn: boolean): Promise<null> {
  (await pageStore()).dispatch({ type: "SET_REPEAT", payload: isOn ? "ONE" : "NONE" });
  return null;
}

/** Gives a look at whether the playing song has captions, which the page's store knows and the player does not. */
export async function captionsWatch(): Promise<() => boolean> {
  const store = await pageStore();
  return () => store.getState().player?.captionsAvailable === true;
}

export async function pageQueue(): Promise<PageQueue> {
  const { items, selectedItemIndex, repeatMode } = (await pageStore()).getState().queue;
  return { items: JSON.stringify(items), index: selectedItemIndex, repeatMode };
}

/** Shows the page's own player bar, which the page opens only for songs started by its own links. */
export async function showPageBar(): Promise<null> {
  const store = await pageStore();
  const isBarHidden = document.querySelector("ytmusic-app-layout")?.getAttribute("player-ui-state") === "INACTIVE";
  if (isBarHidden && store.getState().queue.items.length)
    store.dispatch({ type: "SET_PLAYER_UI_STATE", payload: "MINIPLAYER" });
  // The player fits its video to its box only when the window changes its size.
  requestAnimationFrame(() => dispatchEvent(new Event("resize")));
  return null;
}

/** Tells each song the page goes to by itself. */
export async function watchSongs(tell: (videoId: string) => void) {
  const store = await pageStore();
  let last = store.getState().queue;
  store.subscribe(() => {
    const { queue } = store.getState();
    const isSame = queue.selectedItemIndex === last.selectedItemIndex && playingId(queue) === playingId(last);
    last = queue;
    const videoId = playingId(queue);
    if (!isSame && !isOurChange && videoId) tell(videoId);
  });
}
