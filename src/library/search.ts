import { type ReadonlySignal, type Signal, signal } from "@preact/signals";
import type { SearchKind, Suggestions } from "../youtube/search.ts";
import type { Found } from "../youtube/types.ts";
import { type Problem, problemOf, type YouTubeMusic } from "./youtube-music.ts";

const FRESH_MS = 15 * 60_000;

export type FoundState = {
  /** Null until the first answer is there. */
  found: Found[] | null;
  /** Asks for the results after these; null when there are none. */
  next: string | null;
  problem: Problem | null;
};
const NOTHING_YET: FoundState = { found: null, next: null, problem: null };

type Known = { state: Signal<FoundState>; readAt: number | null; reading?: Promise<void> };

/** Searches on YouTube Music. Results stay in memory, so the way back to a search shows them at once. */
export class Search {
  #known = new Map<string, Known>();
  #youtube: YouTubeMusic;
  #now: () => number;

  constructor(youtube: YouTubeMusic, now: () => number = Date.now) {
    this.#youtube = youtube;
    this.#now = now;
  }

  /** The results of one kind, or with null the first ones of all kinds. */
  results(typed: string, kind: SearchKind | null): ReadonlySignal<FoundState> {
    return this.#get(typed, kind).state;
  }

  async open(typed: string, kind: SearchKind | null): Promise<void> {
    const known = this.#get(typed, kind);
    const isFresh = known.readAt !== null && this.#now() - known.readAt < FRESH_MS;
    if (isFresh && !known.state.value.problem) return;
    await this.#run(known, async () => {
      const page = kind
        ? await this.#youtube.searchOfKind(typed, kind)
        : { items: await this.#youtube.search(typed), next: null };
      known.readAt = this.#now();
      return { found: page.items, next: page.next, problem: null };
    });
  }

  /** Adds the results after those that are there. */
  async more(typed: string, kind: SearchKind): Promise<void> {
    const known = this.#get(typed, kind);
    await this.#run(known, async () => {
      const { found, next } = known.state.value;
      if (!next) return known.state.value;
      const page = await this.#youtube.moreFound(next, kind);
      return { found: [...(found ?? []), ...page.items], next: page.next, problem: null };
    });
  }

  suggestions(typed: string): Promise<Suggestions> {
    return this.#youtube.suggestions(typed);
  }

  #run(known: Known, read: () => Promise<FoundState>): Promise<void> {
    known.reading ??= read()
      .then(
        (state) => {
          known.state.value = state;
        },
        (error) => {
          known.state.value = { ...known.state.value, problem: problemOf(error) };
        },
      )
      .finally(() => {
        known.reading = undefined;
      });
    return known.reading;
  }

  #get(typed: string, kind: SearchKind | null): Known {
    const key = `${kind ?? "all"} ${typed}`;
    let known = this.#known.get(key);
    if (!known) {
      known = { state: signal(NOTHING_YET), readAt: null };
      this.#known.set(key, known);
    }
    return known;
  }
}
