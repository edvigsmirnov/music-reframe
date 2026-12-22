import { type ReadonlySignal, type Signal, signal } from "@preact/signals";
import { type GroupSection, LIBRARY_PAGES } from "../rules/places.ts";
import { type RecordStore, Shelf } from "../storage/storage.ts";
import type { FoundPlace } from "../youtube/types.ts";
import { type Problem, problemOf, type YouTubeMusic } from "./youtube-music.ts";

const FRESH_MS = 5 * 60_000;

export type LibraryState = {
  /** Null until a stored copy or the first answer is there. */
  places: FoundPlace[] | null;
  /** False while the parts of a list without a stored copy still arrive. */
  isComplete: boolean;
  problem: Problem | null;
};
const NOTHING_YET: LibraryState = { places: null, isComplete: false, problem: null };

type StoredSection = { places: FoundPlace[]; readAt: number };
type Known = { state: Signal<LibraryState>; readAt: number | null; reading?: Promise<void> };

/** The albums and artists of the library: the stored copy at once, a fresh one after five minutes. */
export class LibraryPlaces {
  #known = new Map<GroupSection, Known>();
  #youtube: YouTubeMusic;
  #shelf: Shelf<StoredSection>;
  #now: () => number;

  constructor(youtube: YouTubeMusic, store: RecordStore, accountKey: string, now: () => number = Date.now) {
    this.#youtube = youtube;
    this.#shelf = new Shelf(store, `${accountKey}/library/`, 1);
    this.#now = now;
  }

  section(section: GroupSection): ReadonlySignal<LibraryState> {
    return this.#get(section).state;
  }

  async open(section: GroupSection): Promise<void> {
    const known = this.#get(section);
    if (known.readAt === null) {
      const stored = await this.#shelf.read(section);
      if (stored && known.readAt === null) {
        known.readAt = stored.readAt;
        known.state.value = { places: stored.places, isComplete: true, problem: null };
      }
    }
    const isFresh = known.readAt !== null && this.#now() - known.readAt < FRESH_MS;
    if (!isFresh || known.state.value.problem) await this.read(section);
  }

  read(section: GroupSection): Promise<void> {
    const known = this.#get(section);
    known.reading ??= this.#read(section, known).finally(() => {
      known.reading = undefined;
    });
    return known.reading;
  }

  async #read(section: GroupSection, known: Known) {
    // A complete list stays on screen until the fresh one is complete; without one the parts show as they arrive.
    const showsParts = !known.state.value.isComplete;
    try {
      let page = await this.#youtube.libraryPlaces(LIBRARY_PAGES[section].browseId);
      let places = page.items;
      while (page.next) {
        if (showsParts) known.state.value = { places, isComplete: false, problem: null };
        page = await this.#youtube.moreLibraryPlaces(page.next);
        places = [...places, ...page.items];
      }
      known.readAt = this.#now();
      known.state.value = { places, isComplete: true, problem: null };
      await this.#shelf.writeCopy(section, { places, readAt: known.readAt });
    } catch (error) {
      known.state.value = { ...known.state.value, problem: problemOf(error) };
    }
  }

  #get(section: GroupSection): Known {
    let known = this.#known.get(section);
    if (!known) {
      known = { state: signal(NOTHING_YET), readAt: null };
      this.#known.set(section, known);
    }
    return known;
  }
}
