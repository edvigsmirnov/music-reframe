import { type ReadonlySignal, type Signal, signal } from "@preact/signals";
import { type RecordStore, Shelf } from "../storage/storage.ts";
import type { AlbumInfo, Artist } from "../youtube/types.ts";
import { type Problem, problemOf, type YouTubeMusic } from "./youtube-music.ts";

const DAY_MS = 24 * 60 * 60_000;

export type ArtistState = {
  /** Null until a stored copy or the first answer is there. */
  artist: Artist | null;
  /** False while the full lists of releases still arrive. */
  isComplete: boolean;
  problem: Problem | null;
};
const NOTHING_YET: ArtistState = { artist: null, isComplete: false, problem: null };

type StoredArtist = { artist: Artist; readAt: number };
type Known = { state: Signal<ArtistState>; readAt: number | null; reading?: Promise<void> };

/** Artists with all their releases: the stored copy at once, a fresh one after a day. */
export class Artists {
  #known = new Map<string, Known>();
  #youtube: YouTubeMusic;
  #shelf: Shelf<StoredArtist>;
  #now: () => number;

  constructor(youtube: YouTubeMusic, store: RecordStore, accountKey: string, now: () => number = Date.now) {
    this.#youtube = youtube;
    this.#shelf = new Shelf(store, `${accountKey}/artist/`, 1);
    this.#now = now;
  }

  artist(id: string): ReadonlySignal<ArtistState> {
    return this.#get(id).state;
  }

  async open(id: string): Promise<void> {
    const known = this.#get(id);
    if (known.readAt === null) {
      const stored = await this.#shelf.read(id);
      if (stored && known.readAt === null) {
        known.readAt = stored.readAt;
        known.state.value = { artist: stored.artist, isComplete: true, problem: null };
      }
    }
    const isFresh = known.readAt !== null && this.#now() - known.readAt < DAY_MS;
    if (!isFresh || known.state.value.problem) await this.read(id);
  }

  read(id: string): Promise<void> {
    const known = this.#get(id);
    known.reading ??= this.#read(id, known).finally(() => {
      known.reading = undefined;
    });
    return known.reading;
  }

  async #read(id: string, known: Known) {
    try {
      const page = await this.#youtube.artist(id);
      // A stored copy stays on screen until the fresh one is complete.
      if (!known.state.value.artist) known.state.value = { artist: page, isComplete: false, problem: null };
      const lists = await Promise.all(page.moreReleases.map((list) => this.#youtube.releases(list)));
      const artist = { ...page, releases: merge([...lists.flat(), ...page.releases]) };
      known.readAt = this.#now();
      known.state.value = { artist, isComplete: true, problem: null };
      await this.#shelf.writeCopy(id, { artist, readAt: known.readAt });
    } catch (error) {
      known.state.value = { ...known.state.value, problem: problemOf(error) };
    }
  }

  #get(id: string): Known {
    let known = this.#known.get(id);
    if (!known) {
      known = { state: signal(NOTHING_YET), readAt: null };
      this.#known.set(id, known);
    }
    return known;
  }
}

/** Each release once. The full lists come first, since they name the kind that the page leaves out. */
function merge(releases: AlbumInfo[]): AlbumInfo[] {
  const merged = new Map<string, AlbumInfo>();
  for (const release of releases) if (!merged.has(release.id)) merged.set(release.id, release);
  return [...merged.values()];
}
