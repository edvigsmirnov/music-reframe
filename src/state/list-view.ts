import { computed, type ReadonlySignal, signal } from "@preact/signals";
import type { AlbumState, Albums } from "../library/albums.ts";
import type { PlaylistState } from "../library/playlists.ts";
import type { SongList } from "../library/song-lists.ts";
import { matches, songText } from "../rules/matching.ts";
import type { SongPlace } from "../rules/places.ts";
import { type NumberedEntry, nextSort, type Sort, type SortColumn, sortEntries } from "../rules/sorting.ts";
import type { Entry, Song } from "../youtube/types.ts";

/** An album that cannot be read counts too, so a sorting does not wait for it for ever. */
const isAnswered = ({ album, problem }: AlbumState) => album !== null || problem !== null;

/** One opened list of songs with everything the user set in it, kept for the way back. */
export class ListView {
  readonly place: SongPlace;
  readonly list: SongList;
  readonly content: ReadonlySignal<PlaylistState>;
  readonly filter = signal("");
  /** The chosen sorting; it takes effect once the years it needs are known. */
  readonly sort = signal<Sort | null>(null);
  readonly selected = signal<ReadonlySet<string>>(new Set());
  readonly focusedId = signal<string | null>(null);
  /** The rows on screen order: filtered and sorted. */
  readonly rows: ReadonlySignal<NumberedEntry[]>;
  /** How many albums of the list have a known year while a sorting by year waits for the others, else null. */
  readonly yearProgress: ReadonlySignal<{ known: number; total: number } | null>;
  readonly totalSeconds: ReadonlySignal<number>;
  /** The row at the top of the screen, with a fraction when it is cut off. */
  topRow = 0;
  #anchorId: string | null = null;
  #albums: Albums;
  #albumIds: ReadonlySignal<string[]>;
  #entries: ReadonlySignal<Entry[]>;

  constructor(place: SongPlace, list: SongList, albums: Albums) {
    const { content } = list;
    this.place = place;
    this.list = list;
    this.content = content;
    this.#albums = albums;
    this.#entries = computed(() => content.value.playlist?.entries ?? []);
    this.#albumIds = computed(() => [
      ...new Set(this.#entries.value.map(({ song }) => song.album?.id).filter((id) => typeof id === "string")),
    ]);
    this.yearProgress = computed(() => {
      if (this.sort.value?.column !== "year") return null;
      const total = this.#albumIds.value.length;
      const known = this.#albumIds.value.filter((id) => isAnswered(albums.album(id).value)).length;
      return known < total ? { known, total } : null;
    });
    this.totalSeconds = computed(() => this.#entries.value.reduce((sum, { song }) => sum + (song.seconds ?? 0), 0));
    this.rows = computed(() => this.#arrange(this.filter.value, this.#sortInEffect()));
  }

  /** Gives the rows in the filter and order of this moment whenever it is called, with the songs that arrived since. */
  keepArrangement(): () => NumberedEntry[] {
    const typed = this.filter.value;
    const sort = this.#sortInEffect();
    return () => this.#arrange(typed, sort);
  }

  #sortInEffect(): Sort | null {
    return this.yearProgress.value ? null : this.sort.value;
  }

  #arrange(typed: string, sort: Sort | null): NumberedEntry[] {
    const numbered = this.#entries.value.map((entry, index) => ({ entry, number: index + 1 }));
    const found = typed.trim() ? numbered.filter(({ entry }) => matches(typed, songText(entry.song))) : numbered;
    // Read without following them: a track order that arrives later must not move rows under the pointer.
    return sort ? sortEntries(found, sort, (id) => this.#albums.album(id).peek().album) : found;
  }

  sortBy(column: SortColumn) {
    this.sort.value = nextSort(this.sort.value, column);
    if (this.sort.value?.column === "year") this.#albums.need(this.#albumIds.value);
  }

  select(index: number, { extend = false, toggle = false } = {}) {
    const rows = this.rows.value;
    const id = rows[index]?.entry.entryId;
    if (id === undefined) return;
    if (extend) {
      const anchor = Math.max(0, this.#indexOf(this.#anchorId));
      const [first, last] = [Math.min(anchor, index), Math.max(anchor, index)];
      this.selected.value = new Set(rows.slice(first, last + 1).map(({ entry }) => entry.entryId));
    } else {
      const selected = new Set(toggle ? this.selected.value : []);
      if (!toggle || !selected.delete(id)) selected.add(id);
      this.selected.value = selected;
      this.#anchorId = id;
    }
    this.focusedId.value = id;
  }

  /** The songs a row stands for: all selected ones when it is one of them, in the order on screen, else its own. */
  songsWith({ entryId, song }: Entry): Song[] {
    if (!this.selected.value.has(entryId)) return [song];
    return this.rows.value.filter(({ entry }) => this.selected.value.has(entry.entryId)).map(({ entry }) => entry.song);
  }

  selectAll() {
    this.selected.value = new Set(this.rows.value.map(({ entry }) => entry.entryId));
  }

  clearSelection() {
    this.selected.value = new Set();
  }

  /** The place of the marked row, or -1 when none is marked or it is filtered out. */
  focusedIndex(): number {
    return this.#indexOf(this.focusedId.value);
  }

  /** Moves the mark by `offset` rows; from nowhere it starts at the first row. */
  moveFocus(offset: number, extend: boolean) {
    const from = this.focusedIndex();
    const to = from < 0 ? 0 : from + offset;
    this.select(Math.max(0, Math.min(this.rows.value.length - 1, to)), { extend });
  }

  #indexOf(id: string | null): number {
    return id === null ? -1 : this.rows.value.findIndex(({ entry }) => entry.entryId === id);
  }
}
