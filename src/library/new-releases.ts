import { batch, computed, type ReadonlySignal, signal } from "@preact/signals";
import { type Day, dayAt, daysBefore, yearBefore, yearOf } from "../rules/days.ts";
import { RecordShelf, type RecordStore } from "../storage/storage.ts";
import type { Album, AlbumInfo, Artist } from "../youtube/types.ts";
import type { AlbumState, Albums } from "./albums.ts";
import { mergeReleases } from "./artists.ts";
import type { Follows } from "./follows.ts";
import type { LibraryPlaces } from "./library-places.ts";
import { type Problem, problemOf, type YouTubeMusic } from "./youtube-music.ts";

const DAY_MS = 24 * 60 * 60_000;
/** The page of an artist shows the start of each row of releases, which holds all that came out within these days. */
const PAGE_ENOUGH_MS = 7 * DAY_MS;
const ARTISTS_AT_ONCE = 2;
/** From an artist read for the first time, only releases of the last days count as new to the user. */
const NEW_AT_FIRST_DAYS = 14;

export type Release = {
  album: AlbumInfo;
  day: Day;
  /** The artists whose pages list it. */
  artistIds: string[];
  isSeen: boolean;
};
type StoredReleases = {
  releases: Release[];
  /** When the page of each artist was last asked for, also when it could not be read. */
  readAt: Record<string, number>;
  /** Up to when all releases of each artist are known: the last reading in which nothing was unreadable. */
  completeAt?: Record<string, number>;
  /** The artists whose releases could all be read once. */
  knownArtistIds: string[];
  /** The language of the kinds of the releases. */
  language?: string;
};

export type ReadingProgress = { done: number; total: number };

/** What the followed artists released in the last twelve months. The page of each artist is read once a day. */
export class NewReleases {
  /** The newest first. */
  readonly releases: ReadonlySignal<Release[]>;
  readonly unseen: ReadonlySignal<Release[]>;
  /** How far the reading is; null while nothing is read. */
  readonly progress: ReadonlySignal<ReadingProgress | null>;
  readonly problem: ReadonlySignal<Problem | null>;
  /** When an artist was last read; null before the first time. */
  readonly lastReadAt: ReadonlySignal<number | null>;
  #stored = signal<StoredReleases>({ releases: [], readAt: {}, knownArtistIds: [] });
  #progress = signal<ReadingProgress | null>(null);
  #problem = signal<Problem | null>(null);
  #loading: Promise<void> | undefined;
  #reading: Promise<void> | undefined;
  /** Whether the reading under way asks for all artists. */
  #isReadingAll = false;
  #isAskedAgain = false;
  #isAskedForAll = false;
  #youtube: YouTubeMusic;
  #albums: Albums;
  #library: LibraryPlaces;
  #follows: Follows;
  #shelf: RecordShelf<StoredReleases>;
  #now: () => number;

  constructor(
    parts: { youtube: YouTubeMusic; albums: Albums; library: LibraryPlaces; follows: Follows },
    store: RecordStore,
    accountKey: string,
    now: () => number = Date.now,
  ) {
    this.#youtube = parts.youtube;
    this.#albums = parts.albums;
    this.#library = parts.library;
    this.#follows = parts.follows;
    this.#shelf = new RecordShelf(store, `${accountKey}/`, 2);
    this.#now = now;
    this.progress = this.#progress;
    this.problem = this.#problem;
    this.releases = computed(() => {
      const firstDay = yearBefore(this.#today());
      return this.#stored.value.releases
        .filter(({ day, artistIds }) => day >= firstDay && artistIds.some((id) => this.#follows.isFollowed(id)))
        .toSorted((a, b) => b.day.localeCompare(a.day) || a.album.title.localeCompare(b.album.title));
    });
    this.unseen = computed(() => this.releases.value.filter(({ isSeen }) => !isSeen));
    this.lastReadAt = computed(() => {
      const times = Object.values(this.#stored.value.readAt);
      return times.length ? Math.max(...times) : null;
    });
  }

  /** Reads the followed artists that were not read within a day, or all of them. */
  read({ isForAll = false } = {}): Promise<void> {
    if (this.#reading) {
      this.#isAskedAgain = true;
      this.#isAskedForAll ||= isForAll && !this.#isReadingAll;
    }
    this.#reading ??= this.#readInTurn(isForAll).finally(() => {
      this.#reading = undefined;
    });
    return this.#reading;
  }

  async markSeen(): Promise<void> {
    if (!this.unseen.value.length) return;
    const stored = this.#stored.value;
    await this.#keep({ ...stored, releases: stored.releases.map((release) => ({ ...release, isSeen: true })) });
  }

  #today(): Day {
    return dayAt(this.#now());
  }

  async #readInTurn(isForAll: boolean) {
    await this.#read(isForAll);
    // An artist followed during a reading is not part of it.
    while (this.#isAskedAgain) {
      const isForAllNext = this.#isAskedForAll;
      this.#isAskedAgain = false;
      this.#isAskedForAll = false;
      await this.#read(isForAllNext);
    }
  }

  async #read(isForAll: boolean) {
    this.#isReadingAll = isForAll;
    this.#loading ??= this.#readStored().then((stored) => {
      if (stored) this.#stored.value = stored;
    });
    await this.#loading;
    await this.#library.open("followed");
    const { places, problem } = this.#library.section("followed").value;
    if (!places) {
      this.#problem.value = problem;
      return;
    }
    const followed = places
      .flatMap((each) => (each.kind === "album" ? [] : [each.item.id]))
      .filter((id) => this.#follows.isFollowed(id));
    const { readAt } = this.#stored.value;
    const due = followed.filter((id) => isForAll || this.#now() - (readAt[id] ?? 0) >= DAY_MS);
    this.#progress.value = { done: 0, total: due.length };
    const total = due.length;
    const problems: Problem[] = [];
    const work = async () => {
      // An artist that YouTube Music does not answer for ends the reading; the others wait for the next one.
      for (let id = due.shift(); id && !problems.includes("unreachable"); id = due.shift()) {
        const problem = await this.#readArtist(id);
        if (problem) problems.push(problem);
        this.#progress.value = { done: (this.#progress.value?.done ?? 0) + 1, total };
      }
    };
    await Promise.all(Array.from({ length: ARTISTS_AT_ONCE }, work));
    batch(() => {
      this.#progress.value = null;
      if (problems.includes("unreachable")) this.#problem.value = "unreachable";
      // Some followed channels have no page of an artist, which says nothing about the others.
      else this.#problem.value = problems.length === total && problems.includes("changed") ? "changed" : null;
    });
  }

  /** Adds the releases of the artist that are not known yet. Gives the reason when they could not be read. */
  async #readArtist(artistId: string): Promise<Problem | null> {
    try {
      const page = await this.#youtube.artist(artistId);
      const firstYear = yearOf(yearBefore(this.#today()));
      const { completeAt, knownArtistIds } = this.#stored.value;
      const isFirstTime = !knownArtistIds.includes(artistId);
      const needsAll = this.#now() - (completeAt?.[artistId] ?? 0) >= PAGE_ENOUGH_MS;
      const { releases, problem } = needsAll ? await this.#readLists(page) : { releases: page.releases, problem: null };
      const onPage = new Set(page.releases.map(({ id }) => id));
      let isWhole = problem === null;
      const listed = new Map<string, Release>();
      for (const { id, year } of releases) {
        // A full list goes back to the first release, so one without a year counts only when the page shows it too.
        if (year === null ? !onPage.has(id) : year < firstYear) continue;
        const known = this.#stored.value.releases.find(({ album }) => album.id === id);
        const release = known ? await this.#withKind(known) : await this.#date(id, isFirstTime);
        if (release) listed.set(id, release);
        else isWhole = false;
      }
      await this.#add(artistId, listed, isWhole);
      return problem;
    } catch (error) {
      console.error(`Music ReFrame could not read the releases of the artist ${artistId}:`, error);
      const problem = problemOf(error);
      if (problem !== "unreachable") await this.#add(artistId, new Map(), false);
      return problem;
    }
  }

  /** The releases on the page and in its full lists. A list that cannot be read leaves those of the others. */
  async #readLists(page: Artist): Promise<{ releases: AlbumInfo[]; problem: Problem | null }> {
    const answers = await Promise.allSettled(page.moreReleases.map((list) => this.#youtube.releases(list)));
    const errors = answers.flatMap((answer) => (answer.status === "rejected" ? [answer.reason] : []));
    const lost = errors.find((error) => problemOf(error) === "unreachable");
    if (lost) throw lost;
    for (const error of errors) console.error(`Music ReFrame could not read a list of releases of ${page.id}:`, error);
    const lists = answers.flatMap((answer) => (answer.status === "fulfilled" ? [answer.value] : []));
    return { releases: mergeReleases(lists, page), problem: errors.length ? problemOf(errors[0]) : null };
  }

  /** Joined with what is stored by now, since two artists are read at a time and can share a release. */
  async #add(artistId: string, listed: Map<string, Release>, isWhole: boolean) {
    await this.#keep(
      join(this.#stored.value, {
        releases: [...listed.values()].map((release) => ({ ...release, artistIds: [artistId] })),
        readAt: { [artistId]: this.#now() },
        completeAt: isWhole ? { [artistId]: this.#now() } : {},
        knownArtistIds: isWhole ? [artistId] : [],
      }),
    );
  }

  /** A release from a copy in another language has lost its kind; the page of the album names it. */
  async #withKind(release: Release): Promise<Release> {
    if (release.album.kind !== null) return release;
    const { album } = await this.#openAlbum(release.album.id);
    return { ...release, album: { ...release.album, kind: album?.kind ?? null } };
  }

  /** The copy left by a failed reading can be in another language, so it comes without its kind. */
  async #openAlbum(id: string): Promise<AlbumState> {
    await this.#albums.open(id);
    const { album, problem } = this.#albums.album(id).value;
    return { album: album && problem ? { ...album, kind: null } : album, problem };
  }

  /** Null for an album that cannot be read; it is tried again a day later. */
  async #date(albumId: string, isFirstTime: boolean): Promise<Release | null> {
    const { album, problem } = await this.#openAlbum(albumId);
    if (!album) {
      if (problem === "unreachable") throw new Error(`no answer for the album ${albumId}`);
      return null;
    }
    const { songs, ...info } = album;
    const today = this.#today();
    const isOfEarlierYear = album.year !== null && album.year !== yearOf(today);
    const day = (await this.#publishDay(album)) ?? (isOfEarlierYear ? `${album.year}-01-01` : today);
    const isSeen = isFirstTime && daysBefore(today, day) > NEW_AT_FIRST_DAYS;
    return { album: info, day, artistIds: [], isSeen };
  }

  /** Songs published ahead of their album are older than it, so the newest of three songs dates the album. */
  async #publishDay({ songs }: Album): Promise<Day | null> {
    const chosen = new Set([songs[0], songs[Math.floor(songs.length / 2)], songs.at(-1)]);
    const days = await Promise.all(
      [...chosen].map(async (song) => {
        if (!song) return null;
        return this.#youtube.publishDay(song.videoId).catch((error) => {
          if (problemOf(error) === "unreachable") throw error;
          return null;
        });
      }),
    );
    return (
      days
        .filter((day) => day !== null)
        .toSorted()
        .at(-1) ?? null
    );
  }

  async #keep(stored: StoredReleases) {
    this.#stored.value = stored;
    // Another tab can have stored what was seen or read there.
    const other = await this.#readStored();
    const { releases, ...rest } = other ? join(this.#stored.value, other) : this.#stored.value;
    const firstYear = yearOf(yearBefore(this.#today()));
    const recent = releases.filter(({ album, day }) => (album.year ?? yearOf(day)) >= firstYear);
    this.#stored.value = { releases: recent, ...rest };
    await this.#shelf.writeCopy("new-releases", { ...this.#stored.value, language: this.#youtube.language });
  }

  /** From a copy in another language the kinds are left out, and every artist is due again. */
  async #readStored(): Promise<StoredReleases | null> {
    const stored = await this.#shelf.read("new-releases");
    if (!stored || stored.language === this.#youtube.language) return stored;
    const releases = stored.releases.map((release) => ({ ...release, album: { ...release.album, kind: null } }));
    return { ...stored, releases, readAt: {}, completeAt: {} };
  }
}

/**
 * Each release once, with the artists of both sides, seen when one of them says so, and with its kind when one of them
 * names it.
 */
function join(one: StoredReleases, other: StoredReleases): StoredReleases {
  const releases = new Map(one.releases.map((release) => [release.album.id, release]));
  for (const release of other.releases) {
    const known = releases.get(release.album.id) ?? release;
    const artistIds = [...new Set([...known.artistIds, ...release.artistIds])];
    const album = { ...known.album, kind: known.album.kind ?? release.album.kind };
    releases.set(album.id, { ...known, album, artistIds, isSeen: known.isSeen || release.isSeen });
  }
  const readAt = laterTimes(one.readAt, other.readAt);
  const completeAt = laterTimes(one.completeAt, other.completeAt);
  const knownArtistIds = [...new Set([...one.knownArtistIds, ...other.knownArtistIds])];
  return { releases: [...releases.values()], readAt, completeAt, knownArtistIds };
}

/** The later time of each artist. */
function laterTimes(one: Record<string, number> = {}, other: Record<string, number> = {}): Record<string, number> {
  const times = { ...one };
  for (const [id, time] of Object.entries(other)) times[id] = Math.max(time, times[id] ?? 0);
  return times;
}
