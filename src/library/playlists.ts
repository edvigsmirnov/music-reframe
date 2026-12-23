import { batch, type ReadonlySignal, type Signal, signal } from "@preact/signals";
import { LIKED_MUSIC } from "../rules/places.ts";
import { type RecordStore, Shelf } from "../storage/storage.ts";
import type { PlaylistStart } from "../youtube/playlist.ts";
import type { Entry, PlaylistInfo, Song } from "../youtube/types.ts";
import { waitFor } from "./wait-for.ts";
import { withoutLike } from "./without-like.ts";
import { type Problem, problemOf, type YouTubeMusic } from "./youtube-music.ts";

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

type Known = {
  state: Signal<PlaylistState>;
  stored: StoredPlaylist | null;
  loading?: Promise<void>;
  reading?: Promise<void>;
  /** Whether the user changed the playlist since the last reading began, so its answers may be older. */
  hasChanged?: boolean;
};

/** The playlists of one account: the stored copy at once, the fresh one after it. */
export class Playlists {
  /** Null until a stored copy or the first answer is there. */
  readonly list: ReadonlySignal<PlaylistInfo[] | null>;
  readonly listProblem: ReadonlySignal<Problem | null>;
  #list = signal<PlaylistInfo[] | null>(null);
  #listProblem = signal<Problem | null>(null);
  #listReadAt = 0;
  #listReading: Promise<void> | undefined;
  #known = new Map<string, Known>();
  #youtube: YouTubeMusic;
  #lists: Shelf<StoredList>;
  #songs: Shelf<StoredPlaylist>;
  #now: () => number;

  constructor(youtube: YouTubeMusic, store: RecordStore, accountKey: string, now: () => number = Date.now) {
    this.#youtube = youtube;
    this.#lists = new Shelf(store, `${accountKey}/`, 1);
    this.#songs = new Shelf(store, `${accountKey}/playlist/`, 2);
    this.#now = now;
    this.list = this.#list;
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
    try {
      const playlists = await this.#youtube.playlistList();
      this.#listReadAt = this.#now();
      batch(() => {
        this.#list.value = playlists;
        this.#listProblem.value = null;
      });
      await this.#lists.writeCopy("playlists", { playlists, readAt: this.#listReadAt });
    } catch (error) {
      this.#listProblem.value = problemOf(error);
    }
  }

  playlist(id: string): ReadonlySignal<PlaylistState> {
    return this.#get(id).state;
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

  /** Carries a like over to the copy of Liked Music, where the song liked last stands first. */
  async keepLiked(song: Song, isLiked: boolean): Promise<void> {
    const known = this.#get(LIKED_MUSIC);
    known.hasChanged = true;
    await this.#load(LIKED_MUSIC, known);
    // Without a whole copy the next reading brings the change.
    if (!known.stored) return;
    const { playlist } = known.stored;
    const others = playlist.entries.filter((entry) => entry.song.videoId !== song.videoId);
    const liked: Entry = { entryId: `liked-${song.videoId}`, song: { ...song, like: "like" } };
    const entries = isLiked ? [liked, ...others] : others;
    const songCount = playlist.songCount && playlist.songCount + entries.length - playlist.entries.length;
    await this.#keep(LIKED_MUSIC, known, { ...known.stored, playlist: { ...playlist, songCount, entries } });
  }

  #get(id: string): Known {
    let known = this.#known.get(id);
    if (!known) {
      known = { state: signal(NOTHING_YET), stored: null };
      this.#known.set(id, known);
    }
    return known;
  }

  #load(id: string, known: Known): Promise<void> {
    known.loading ??= this.#songs.read(id).then((stored) => {
      if (!stored || known.stored) return;
      const entries = stored.playlist.entries.map((entry) => ({ ...entry, song: withoutLike(entry.song) }));
      const playlist = { ...stored.playlist, entries };
      known.stored = { ...stored, playlist };
      known.state.value = { playlist, isComplete: true, problem: null };
    });
    return known.loading;
  }

  async #read(id: string, known: Known): Promise<void> {
    await this.#load(id, known);
    known.hasChanged = false;
    try {
      const { songs, ...head } = await this.#youtube.playlistStart(id);
      const checkedAt = this.#now();
      const { stored } = known;
      if (stored && isUnchangedLarge(stored, songs.items, head.songCount, checkedAt)) {
        const playlist = { id, ...head, entries: stored.playlist.entries };
        await this.#keep(id, known, { playlist, checkedAt, readAt: stored.readAt });
        return;
      }
      let entries = songs.items;
      for (let { next } = songs; next; ) {
        // A stored copy stays on screen until the fresh one is complete; without one the songs show as they arrive.
        if (!stored) known.state.value = { playlist: { id, ...head, entries }, isComplete: false, problem: null };
        const page = await this.#youtube.moreSongs(next, entries.length);
        entries = [...entries, ...page.items];
        next = page.next;
      }
      // The parts read before and after a change can miss a song or hold one twice.
      if (known.hasChanged) return this.#read(id, known);
      await this.#keep(id, known, { playlist: { id, ...head, entries }, checkedAt, readAt: checkedAt });
    } catch (error) {
      known.state.value = { ...known.state.value, problem: problemOf(error) };
    }
  }

  async #keep(id: string, known: Known, stored: StoredPlaylist) {
    known.stored = stored;
    known.state.value = { playlist: stored.playlist, isComplete: true, problem: null };
    await this.#songs.writeCopy(id, stored);
  }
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
