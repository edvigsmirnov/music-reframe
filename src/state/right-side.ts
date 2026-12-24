import { batch, computed, type ReadonlySignal, signal } from "@preact/signals";

/**
 * What the right column can show above the queue. The id of a search is what was typed, that of a song its video id, that
 * of a mood its params, and that of a history the playlist or "all".
 */
export type DetailKind = "playlist" | "album" | "artist" | "search" | "song" | "mood" | "history";
export type Detail = { kind: DetailKind; id: string };

/** One opened detail with everything the user set in it, kept for the way back. */
export class OpenDetail {
  readonly detail: Detail;
  /** Which kind of releases or of search results shows; null shows all. */
  readonly chosenKind = signal<string | null>(null);
  /** Releases folded or unfolded one by one, against the setting for all. */
  readonly toggledReleases = signal<readonly string[]>([]);
  scrollTop = 0;

  constructor(detail: Detail) {
    this.detail = detail;
  }
}

/** The right column: the opened detail and those before it. Its way back is its own, apart from the list's. */
export class RightSide {
  /** Null while the queue has the column to itself. */
  readonly current: ReadonlySignal<OpenDetail | null>;
  /** In a narrow window the column lies over the list and opens on demand. */
  readonly isShown = signal(false);
  #opened = signal<readonly OpenDetail[]>([]);

  constructor() {
    this.current = computed(() => this.#opened.value.at(-1) ?? null);
  }

  /** A search takes the place of the search before it, so the way back leads out of the search at once. */
  open(detail: Detail) {
    batch(() => {
      this.isShown.value = true;
      if (this.isOpen(detail)) return;
      const opened = this.#opened.value;
      const isNextSearch = detail.kind === "search" && this.current.value?.detail.kind === "search";
      this.#opened.value = [...(isNextSearch ? opened.slice(0, -1) : opened), new OpenDetail(detail)];
    });
  }

  /** Puts a detail in place of the opened one, without a way back to that one. */
  replace(detail: Detail) {
    this.#opened.value = [...this.#opened.value.slice(0, -1), new OpenDetail(detail)];
  }

  isOpen({ kind, id }: Detail): boolean {
    const detail = this.current.value?.detail;
    return detail?.kind === kind && detail.id === id;
  }

  back() {
    this.#opened.value = this.#opened.value.slice(0, -1);
  }

  /** Leaves the queue alone; in a narrow window the whole column goes. */
  close() {
    batch(() => {
      this.#opened.value = [];
      this.isShown.value = false;
    });
  }
}
