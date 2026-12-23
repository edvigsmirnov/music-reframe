import { computed, type ReadonlySignal, signal } from "@preact/signals";
import type { Song } from "../youtube/types.ts";

export type DraggedSongs = {
  songs: Song[];
  /** The place in the queue the song is dragged from; null when it comes from elsewhere. */
  queuePlace: number | null;
};

/** The songs under way with the mouse. */
export class Dragging {
  readonly songs = signal<DraggedSongs | null>(null);
  /** Where a drop would put them in the queue: before the song at this place. */
  readonly queueTarget = signal<number | null>(null);
  /** Whether the drag went over the queue, which unfolds for as long as the drag lasts. */
  readonly unfoldsQueue: ReadonlySignal<boolean>;
  #hasMetQueue = signal(false);

  constructor() {
    this.unfoldsQueue = computed(() => this.songs.value !== null && this.#hasMetQueue.value);
  }

  start(event: DragEvent, dragged: DraggedSongs) {
    // Text for a drop outside of our screen; without any data the browser starts no drag.
    const lines = dragged.songs.map(({ title, artists }) => `${artists.map(({ name }) => name).join(", ")} - ${title}`);
    event.dataTransfer?.setData("text/plain", lines.join("\n"));
    if (event.dataTransfer) event.dataTransfer.effectAllowed = "copyMove";
    // Heard on the row itself, which can scroll out of its list during the drag and then has nothing around it.
    event.currentTarget?.addEventListener("dragend", () => this.end(), { once: true });
    this.#hasMetQueue.value = false;
    this.songs.value = dragged;
  }

  meetQueue() {
    this.#hasMetQueue.value = true;
  }

  end() {
    this.songs.value = null;
    this.queueTarget.value = null;
  }
}
