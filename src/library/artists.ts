import { type ReadonlySignal, type Signal, signal } from "@preact/signals";
import { RecordShelf, type RecordStore } from "../storage/storage.ts";
import type { AlbumInfo, Artist } from "../youtube/types.ts";
import { withoutLike } from "./without-like.ts";
import { type Problem, reportProblem, type YouTubeMusic } from "./youtube-music.ts";

const DAY_MS = 24 * 60 * 60_000;

export type ArtistState = {
  /** Null until a stored copy or the first answer is there. */
  artist: Artist | null;
  /** False while the full lists of releases still arrive. */
  isComplete: boolean;
  problem: Problem | null;
};
const NOTHING_YET: ArtistState = { artist: null, isComplete: false, problem: null };

type StoredArtist = { artist: Artist; readAt: number; language?: string };
type Known = {
  state: Signal<ArtistState>;
  readAt: number | null;
  reading?: Promise<void>;
  /** What the user chose since the last reading began, whose answer may be older. */
  isFollowedMeanwhile?: boolean | undefined;
};

/** Artists with all their releases: the stored copy at once, a fresh one after a day or a change of language. */
export class Artists {
  #known = new Map<string, Known>();
  #youtube: YouTubeMusic;
  #shelf: RecordShelf<StoredArtist>;
  #now: () => number;

  constructor(youtube: YouTubeMusic, store: RecordStore, accountKey: string, now: () => number = Date.now) {
    this.#youtube = youtube;
    this.#shelf = new RecordShelf(store, `${accountKey}/artist/`, 2);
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
        known.readAt = stored.language === this.#youtube.language ? stored.readAt : 0;
        const topSongs = stored.artist.topSongs.map(withoutLike);
        const videos = stored.artist.videos.map(withoutLike);
        known.state.value = { artist: { ...stored.artist, topSongs, videos }, isComplete: true, problem: null };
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

  /** Carries a change of the followed artists over to the copy. */
  async keepFollowed(id: string, isFollowed: boolean): Promise<void> {
    const known = this.#get(id);
    known.isFollowedMeanwhile = isFollowed;
    const { artist, isComplete } = known.state.value;
    if (!artist) return;
    known.state.value = { ...known.state.value, artist: { ...artist, isFollowed } };
    // A copy counts as whole, so one without all releases is not stored.
    if (isComplete && known.readAt !== null) await this.#store(id, { ...artist, isFollowed }, known.readAt);
  }

  async #store(id: string, artist: Artist, readAt: number) {
    await this.#shelf.writeCopy(id, { artist, readAt, language: this.#youtube.language });
  }

  async #read(id: string, known: Known) {
    known.isFollowedMeanwhile = undefined;
    try {
      const page = await this.#youtube.artist(id);
      // A stored copy stays on screen until the fresh one is complete.
      if (!known.state.value.artist) known.state.value = { artist: page, isComplete: false, problem: null };
      const releases = await readAllReleases(this.#youtube, page);
      const isFollowed = known.isFollowedMeanwhile ?? page.isFollowed;
      const artist = { ...page, isFollowed, releases };
      known.readAt = this.#now();
      known.state.value = { artist, isComplete: true, problem: null };
      await this.#store(id, artist, known.readAt);
    } catch (error) {
      known.state.value = { ...known.state.value, problem: reportProblem(error) };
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

/** All releases of an artist: those on the page and those in the full lists it leads to. */
async function readAllReleases(youtube: YouTubeMusic, page: Artist): Promise<AlbumInfo[]> {
  return mergeReleases(await Promise.all(page.moreReleases.map((list) => youtube.releases(list))), page);
}

/** The releases of the full lists and of the page, each once. */
export function mergeReleases(lists: AlbumInfo[][], page: Artist): AlbumInfo[] {
  const merged = new Map<string, AlbumInfo>();
  // The full lists come first, since they name the kind that the page leaves out.
  for (const release of [...lists.flat(), ...page.releases])
    if (!merged.has(release.id)) merged.set(release.id, release);
  return [...merged.values()];
}
