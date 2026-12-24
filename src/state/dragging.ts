import { computed, type ReadonlySignal, signal } from "@preact/signals";
import type { MusicPlace } from "../rules/places.ts";
import type { Song } from "../youtube/types.ts";
import type { OwnRows } from "./edit-actions.ts";

export type DraggedSongs = {
  /** Empty for an album, an artist or a playlist, whose songs are read once they are dropped. */
  songs: Song[];
  /** The album, artist or playlist that is dragged as a whole. */
  place?: MusicPlace;
  /** The place in the queue the song is dragged from; null when it comes from elsewhere. */
  queuePlace: number | null;
  /** The rows that are dragged, when they can leave their playlist. */
  from?: OwnRows | null;
};

/** The playlist a drop would go to, before the row at `place`, or at the end for null. */
export type DropTarget = { side: "sidebar" | "list" | "right"; playlistId: string; place: number | null };

/** The songs under way with the mouse. */
export class Dragging {
  readonly songs = signal<DraggedSongs | null>(null);
  /** Where a drop would put them in the queue: before the song at this place. */
  readonly queueTarget = signal<number | null>(null);
  readonly playlistTarget = signal<DropTarget | null>(null);
  /** Whether the drag went over the queue, which unfolds for as long as the drag lasts. */
  readonly unfoldsQueue: ReadonlySignal<boolean>;
  #hasMetQueue = signal(false);

  constructor() {
    this.unfoldsQueue = computed(() => this.songs.value !== null && this.#hasMetQueue.value);
  }

  /** `text` is what a drop outside of our screen gives; by default a line for each song. */
  start(event: DragEvent, dragged: DraggedSongs, text = linesOf(dragged.songs)) {
    // Without any data the browser starts no drag.
    event.dataTransfer?.setData("text/plain", text);
    if (event.dataTransfer) event.dataTransfer.effectAllowed = "copyMove";
    // Heard on the row itself, which can scroll out of its list during the drag and then has nothing around it.
    event.currentTarget?.addEventListener("dragend", () => this.end(), { once: true });
    this.#hasMetQueue.value = false;
    this.songs.value = dragged;
  }

  meetQueue() {
    this.#hasMetQueue.value = true;
  }

  /** Called for every movement of the mouse, so an unchanged target tells nobody. */
  aimAt(target: DropTarget) {
    const last = this.playlistTarget.peek();
    if (last && isSameList(last, target) && last.place === target.place) return;
    this.playlistTarget.value = target;
  }

  /** Forgets the target when it is still in the list the mouse left; the next list is met before the last one is left. */
  leave(list: Omit<DropTarget, "place">) {
    const target = this.playlistTarget.peek();
    if (target && isSameList(target, list)) this.playlistTarget.value = null;
  }

  end() {
    this.songs.value = null;
    this.queueTarget.value = null;
    this.playlistTarget.value = null;
  }
}

const isSameList = (a: Omit<DropTarget, "place">, b: Omit<DropTarget, "place">) =>
  a.side === b.side && a.playlistId === b.playlistId;

const linesOf = (songs: Song[]) =>
  songs.map(({ title, artists }) => `${artists.map(({ name }) => name).join(", ")} - ${title}`).join("\n");
