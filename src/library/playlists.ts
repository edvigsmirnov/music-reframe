import { batch, computed, type ReadonlySignal, type Signal, signal } from "@preact/signals";
import { LIKED_MUSIC } from "../rules/places.ts";
import { RecordShelf, type RecordStore } from "../storage/storage.ts";
import type { PlaylistStart } from "../youtube/playlist.ts";
import type { Entry, PlaylistInfo, Song } from "../youtube/types.ts";
import { waitFor } from "./wait-for.ts";
import { withoutLike } from "./without-like.ts";
import { type Problem, reportProblem, type YouTubeMusic } from "./youtube-music.ts";

const MINUTE_MS = 60_000;
const LIST_FRESH_MS = 5 * MINUTE_MS;
const SONGS_FRESH_MS = MINUTE_MS;
/** A playlist with more songs is read in full only when its start changed, or after an hour. */
const LARGE_PLAYLIST_SONGS = 500;
const LARGE_FRESH_MS = 60 * MINUTE_MS;

export type Playlist = Omit<PlaylistStart, "songs"> & { id: string; entries: Entry[] };

type StoredList = { playlists: PlaylistInfo[]; readAt: number };
type StoredPlaylist = {
  playlist: Playlist;
  /** When its start was last compared with YouTube Music. */
  checkedAt: number;
  /** When all its songs were last read. */
  readAt: number;
};

export type PlaylistState = {
  /** Null until a stored copy or the first answer is there. */
  playlist: Playlist | null;
  /** False while the songs of a playlist without a stored copy still arrive. */
  isComplete: boolean;
  problem: Problem | null;
};
const NOTHING_YET: PlaylistState = { playlist: null, isComplete: false, problem: null };

/** Show the edits under way on what YouTube Music has; without any they give the same object back. */
export type ShowEdits = {
  playlist: (id: string, state: PlaylistState) => PlaylistState;
  list: (list: PlaylistInfo[]) => PlaylistInfo[];
};

type Known = {
  state: Signal<PlaylistState>;
  shown: ReadonlySignal<PlaylistState>;
  stored: StoredPlaylist | null;
  loading?: Promise<void>;
  reading?: Promise<void>;
  /** Whether the user changed the playlist since the last reading began, so its answers may be older. */
  hasChanged?: boolean;
};

type ListChange = (list: PlaylistInfo[]) => PlaylistInfo[];

/** The playlists of one account: the stored copy at once, the fresh one after it. */
export class Playlists {
  /** With the edits under way; null until a stored copy or the first answer is there. */
  readonly list: ReadonlySignal<PlaylistInfo[] | null>;
  readonly listProblem: ReadonlySignal<Problem | null>;
  #list = signal<PlaylistInfo[] | null>(null);
  #listProblem = signal<Problem | null>(null);
  #listReadAt = 0;
  #listReading: Promise<void> | undefined;
  /** Those made since the last reading of the list began, which its answer may not hold yet. */
  #listChanges: ListChange[] = [];
  #known = new Map<string, Known>();
  #showEdits = signal<ShowEdits>({ playlist: (_, state) => state, list: (list) => list });
  #youtube: YouTubeMusic;
  #lists: RecordShelf<StoredList>;
  #songs: RecordShelf<StoredPlaylist>;
  #now: () => number;

  constructor(youtube: YouTubeMusic, store: RecordStore, accountKey: string, now: () => number = Date.now) {
    this.#youtube = youtube;
    this.#lists = new RecordShelf(store, `${accountKey}/`, 1);
    this.#songs = new RecordShelf(store, `${accountKey}/playlist/`, 3);
    this.#now = now;
    this.list = computed(() => this.#list.value && this.#showEdits.value.list(this.#list.value));
    this.listProblem = this.#listProblem;
  }

  /** Shows the stored list, then the fresh one. */
  async openList(): Promise<void> {
    const stored = await this.#lists.read("playlists");
    if (stored && !this.#list.value) {
      this.#list.value = stored.playlists;
      this.#listReadAt = stored.readAt;
    }
    await this.readList();
  }

  /** Reads the list again when it is older than five minutes. */
  async refreshList(): Promise<void> {
    if (this.#now() - this.#listReadAt >= LIST_FRESH_MS) await this.readList();
  }

  readList(): Promise<void> {
    this.#listReading ??= this.#readList().finally(() => {
      this.#listReading = undefined;
    });
    return this.#listReading;
  }

  async #readList() {
    this.#listChanges = [];
    try {
      const read = await this.#youtube.playlistList();
      const playlists = this.#listChanges.reduce((list, change) => change(list), read);
      this.#listReadAt = this.#now();
      batch(() => {
        this.#list.value = playlists;
        this.#listProblem.value = null;
      });
      await this.#lists.writeCopy("playlists", { playlists, readAt: this.#listReadAt });
    } catch (error) {
      this.#listProblem.value = reportProblem(error);
    }
  }

  /** The playlist with the edits under way. */
  playlist(id: string): ReadonlySignal<PlaylistState> {
    return this.#get(id).shown;
  }

  /** `show` reads the signals that tell of the edits, so every playlist and the list follow them. */
  showEditsWith(show: ShowEdits) {
    this.#showEdits.value = show;
  }

  /** Shows the stored copy, then reads the playlist again when the copy is older than a minute. */
  async open(id: string): Promise<void> {
    const known = this.#get(id);
    await this.#load(id, known);
    const isFresh = known.stored && this.#now() - known.stored.checkedAt < SONGS_FRESH_MS;
    if (!isFresh || known.state.value.problem) await this.read(id);
  }

  /** Opens a playlist and waits only until its first songs are there, or until it could not be read. */
  openStart(id: string): Promise<void> {
    return waitFor(this.playlist(id), ({ playlist }) => playlist !== null, this.open(id));
  }

  read(id: string): Promise<void> {
    const known = this.#get(id);
    known.reading ??= this.#read(id, known).finally(() => {
      known.reading = undefined;
    });
    return known.reading;
  }

  /**
   * The playlist as YouTube Music has it, without the edits under way; throws when it cannot be read. A reading younger
   * than `maxAgeMs` counts too. The songs of a large playlist whose start did not change are taken from the stored copy
   * unless `isWhole` is set.
   */
  async readNow(id: string, { maxAgeMs = 0, isWhole = true } = {}): Promise<Playlist> {
    const known = this.#get(id);
    while (known.reading) await known.reading;
    const { stored } = known;
    if (stored && !known.hasChanged && this.#now() - stored.readAt < maxAgeMs) return stored.playlist;
    const fetching = this.#fetch(id, known, isWhole);
    known.reading = fetching.then(
      () => {},
      // Whoever opened the playlist meanwhile waits for this reading and is to learn that it failed.
      (error) => this.#fail(known, error),
    );
    known.reading.then(() => {
      known.reading = undefined;
    });
    return fetching;
  }

  /** Puts a playlist that was just made into the list, before YouTube Music lists it. */
  async addToList(playlist: PlaylistInfo): Promise<void> {
    await this.#changeList((list) => [playlist, ...list.filter(({ id }) => id !== playlist.id)]);
  }

  /** Takes a deleted playlist out of the list, and its copy out of the storage. */
  async removeFromList(id: string): Promise<void> {
    await this.#changeList((list) => list.filter((playlist) => playlist.id !== id));
    await this.#songs.removeCopy(id);
  }

  /** Counts as a reading, since YouTube Music lists the change a little later. A list that is not there yet stays so. */
  async #changeList(change: ListChange) {
    this.#listChanges.push(change);
    if (!this.#list.value) return;
    const playlists = change(this.#list.value);
    this.#list.value = playlists;
    this.#listReadAt = this.#now();
    await this.#lists.writeCopy("playlists", { playlists, readAt: this.#listReadAt });
  }

  /** Reads every playlist whose stored copy is missing or has another number of songs, one request at a time. */
  async readMissing(): Promise<void> {
    for (const { id, songCount } of this.#list.value ?? []) {
      const known = this.#get(id);
      await this.#load(id, known);
      const stored = known.stored?.playlist;
      // YouTube Music also counts songs it hides, so the count it gave with the songs is as good as their number.
      if (stored && [null, stored.songCount, stored.entries.length].includes(songCount)) continue;
      await this.read(id);
      if (known.state.value.problem === "unreachable") return;
    }
  }

  /** Carries likes, the last one last, over to the copy of Liked Music, where the song liked last stands first. */
  async keepLiked(songs: Song[], isLiked: boolean): Promise<void> {
    const known = this.#get(LIKED_MUSIC);
    known.hasChanged = true;
    await this.#load(LIKED_MUSIC, known);
    // Without a whole copy the next reading brings the change.
    if (!known.stored) return;
    const { playlist } = known.stored;
    const changedIds = new Set(songs.map(({ videoId }) => videoId));
    const others = playlist.entries.filter(({ song }) => !changedIds.has(song.videoId));
    const liked = songs.toReversed().map((song): Entry => {
      return { entryId: rowIdOf(song, 1), song: { ...song, like: "like" } };
    });
    const entries = isLiked ? [...liked, ...others] : others;
    const songCount = playlist.songCount && playlist.songCount + entries.length - playlist.entries.length;
    await this.#keep(LIKED_MUSIC, known, { ...known.stored, playlist: { ...playlist, songCount, entries } });
  }

  #get(id: string): Known {
    let known = this.#known.get(id);
    if (!known) {
      const state = signal(NOTHING_YET);
      known = { state, stored: null, shown: computed(() => this.#showEdits.value.playlist(id, state.value)) };
      this.#known.set(id, known);
    }
    return known;
  }

  #load(id: string, known: Known): Promise<void> {
    known.loading ??= this.#songs.read(id).then((stored) => {
      if (!stored || known.stored) return;
      const entries = stored.playlist.entries.map((entry) => ({ ...entry, song: withoutLike(entry.song) }));
      const playlist = { ...stored.playlist, entries: withLastingIds(entries, stored.playlist.isOwn) };
      known.stored = { ...stored, playlist };
      known.state.value = { playlist, isComplete: true, problem: null };
    });
    return known.loading;
  }

  async #read(id: string, known: Known): Promise<void> {
    try {
      await this.#fetch(id, known, false);
    } catch (error) {
      this.#fail(known, error);
    }
  }

  #fail({ state }: Known, error: unknown) {
    state.value = { ...state.value, problem: reportProblem(error) };
  }

  async #fetch(id: string, known: Known, isWhole: boolean): Promise<Playlist> {
    await this.#load(id, known);
    known.hasChanged = false;
    const { songs, ...head } = await this.#youtube.playlistStart(id);
    const start = withLastingIds(songs.items, head.isOwn);
    const checkedAt = this.#now();
    const { stored } = known;
    if (!isWhole && stored && isUnchangedLarge(stored, start, head.songCount, checkedAt)) {
      const playlist = { id, ...head, entries: stored.playlist.entries };
      return this.#keep(id, known, { playlist, checkedAt, readAt: stored.readAt });
    }
    let entries = start;
    for (let { next } = songs; next; ) {
      // A stored copy stays on screen until the fresh one is complete; without one the songs show as they arrive.
      if (!stored) known.state.value = { playlist: { id, ...head, entries }, isComplete: false, problem: null };
      const page = await this.#youtube.moreSongs(next, entries.length);
      entries = withLastingIds([...entries, ...page.items], head.isOwn);
      next = page.next;
    }
    // The parts read before and after a change can miss a song or hold one twice.
    if (known.hasChanged) return this.#fetch(id, known, isWhole);
    return this.#keep(id, known, { playlist: { id, ...head, entries }, checkedAt, readAt: checkedAt });
  }

  async #keep(id: string, known: Known, stored: StoredPlaylist): Promise<Playlist> {
    const { playlist } = stored;
    batch(() => {
      known.stored = stored;
      known.state.value = { playlist, isComplete: true, problem: null };
      this.#followHead(playlist);
    });
    await this.#songs.writeCopy(id, stored);
    return playlist;
  }

  /** The list of playlists is read less often than a playlist, so it takes over a new name or number of songs. */
  #followHead({ id, title, songCount, entries }: Playlist) {
    const count = songCount ?? entries.length;
    const listed = this.#list.value?.find((playlist) => playlist.id === id);
    if (!listed || (listed.title === title && (listed.songCount === null || listed.songCount === count))) return;
    const follow: ListChange = (list) =>
      list.map((each) => (each.id === id ? { ...each, title, songCount: count } : each));
    this.#listChanges.push(follow);
    this.#list.value = this.#list.value && follow(this.#list.value);
  }
}

const rowIdOf = ({ videoId }: Song, count: number) => `${videoId}#${count}`;

/**
 * Edits need YouTube's row ids, which stay with their songs in the user's own playlists. In others, such as Liked Music,
 * YouTube counts the rows from the top, so an id passes on to another song; there the song and its count name the row.
 */
function withLastingIds(entries: Entry[], isOwn: boolean): Entry[] {
  if (isOwn) return entries;
  const counts = new Map<string, number>();
  return entries.map(({ song }) => {
    const count = (counts.get(song.videoId) ?? 0) + 1;
    counts.set(song.videoId, count);
    return { entryId: rowIdOf(song, count), song };
  });
}

function isUnchangedLarge(stored: StoredPlaylist, start: Entry[], songCount: number | null, now: number): boolean {
  const { entries } = stored.playlist;
  return (
    entries.length > LARGE_PLAYLIST_SONGS &&
    now - stored.readAt < LARGE_FRESH_MS &&
    songCount === stored.playlist.songCount &&
    start.every(({ entryId, song }, index) => {
      const old = entries[index];
      return old?.entryId === entryId && old.song.videoId === song.videoId;
    })
  );
}
