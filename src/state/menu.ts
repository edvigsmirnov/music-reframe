import { type ReadonlySignal, signal } from "@preact/signals";
import type { Song } from "../youtube/types.ts";
import type { OwnRows } from "./edit-actions.ts";

export type MenuEntry =
  { label: string; isChosen?: boolean; run: () => void } | { heading: string; below?: string } | "line";

/** Songs that look for a playlist. */
export type Picking = {
  /** Null while they are still read, empty when they cannot be. */
  songs: ReadonlySignal<Song[] | null>;
  /** The same songs, once they are read. */
  whenRead: Promise<Song[]>;
  /** The rows the songs leave when they are moved; null when they are added. */
  from: OwnRows | null;
};

type PickingOptions = {
  /** Left out by an entry of a menu: the choice then stands where that menu stood. */
  event?: MouseEvent;
  /** Moves these rows instead of adding their songs. */
  from?: OwnRows;
};

/** A name the user types. */
export type Naming = {
  heading: string;
  /** The name it has. */
  value: string;
  /** Names the button that takes the typed name. */
  confirmLabel: string;
  confirm: (name: string) => void;
};

export type OpenMenu = { x: number; y: number } & (
  | { entries: MenuEntry[] }
  | { picking: Picking }
  | { naming: Naming }
);

/** The one menu that can be open. */
export class Menu {
  readonly current = signal<OpenMenu | null>(null);
  #place = { x: 0, y: 0 };

  /** Opens at the pointer, or below the button when a key pressed it. */
  open(event: MouseEvent, entries: MenuEntry[]) {
    this.#moveTo(event);
    this.current.value = { ...this.#place, entries };
  }

  /** Opens further entries where the menu stood whose entry leads to them. */
  openNext(entries: MenuEntry[]) {
    this.current.value = { ...this.#place, entries };
  }

  /** Asks for a name. Without `event`, for an entry of a menu, it stands where that menu stood. */
  askName(naming: Naming, event?: MouseEvent) {
    if (event) this.#moveTo(event);
    this.current.value = { ...this.#place, naming };
  }

  /** Opens the choice of a playlist. */
  pickPlaylist(songs: Song[] | Promise<Song[]>, { event, from }: PickingOptions = {}) {
    if (event) this.#moveTo(event);
    const known = signal(Array.isArray(songs) ? songs : null);
    const whenRead = Promise.resolve(songs);
    whenRead.then((read) => {
      known.value = read;
    });
    this.current.value = { ...this.#place, picking: { songs: known, whenRead, from: from ?? null } };
  }

  close() {
    this.current.value = null;
  }

  #moveTo(event: MouseEvent) {
    event.preventDefault();
    event.stopPropagation();
    const byKey = event.clientX === 0 && event.clientY === 0;
    const box = (event.currentTarget as Element).getBoundingClientRect();
    this.#place = byKey ? { x: box.left, y: box.bottom } : { x: event.clientX, y: event.clientY };
  }
}
