import { type ReadonlySignal, type Signal, signal } from "@preact/signals";
import { RecordShelf, type RecordStore } from "../storage/storage.ts";
import type { Album } from "../youtube/types.ts";
import { withoutLike } from "./without-like.ts";
import { type Problem, reportProblem, type YouTubeMusic } from "./youtube-music.ts";

const REQUESTS_AT_ONCE = 4;
const TRY_AGAIN_MS = 60_000;

export type AlbumState = {
  /** Null until the first answer or a stored copy is there. */
  album: Album | null;
  problem: Problem | null;
};
const NOTHING_YET: AlbumState = { album: null, problem: null };

/** An album that cannot be read counts too, so nothing waits for it for ever. */
export const isAnswered = ({ album, problem }: AlbumState) => album !== null || problem !== null;

/** Albums with their songs, asked for once and then kept. */
export class Albums {
  #known = new Map<string, Signal<AlbumState>>();
  /** Albums to ask for; the last one goes first, since it was needed most recently. */
  #waiting: string[] = [];
  #asked = new Set<string>();
  #reading = new Map<string, Promise<void>>();
  #failedAt = new Map<string, number>();
  /** Albums whose stored copy names their kind in another language. */
  #inOtherLanguage = new Set<string>();
  #running = 0;
  #youtube: YouTubeMusic;
  #shelf: RecordShelf<Album & { language?: string }>;
  #now: () => number;

  constructor(youtube: YouTubeMusic, store: RecordStore, accountKey: string, now: () => number = Date.now) {
    this.#youtube = youtube;
    this.#shelf = new RecordShelf(store, `${accountKey}/album/`, 5);
    this.#now = now;
  }

  album(id: string): ReadonlySignal<AlbumState> {
    return this.#get(id);
  }

  /**
   * For an album the user opens: it does not wait for the others, nor for a minute after a failure. It is there
   * sooner when the playlist YouTube Music keeps for it is given. A known album shows at once, and is read again when
   * songs of it are not available, since YouTube Music lists some albums before their release day, or when the copy is
   * in another language.
   */
  async open(id: string, playlistId: string | null = null): Promise<void> {
    await this.#load([id]);
    const { album } = this.#get(id).value;
    const isWhole = album?.songs.every(({ isAvailable }) => isAvailable);
    if (!isWhole || this.#inOtherLanguage.has(id)) await this.read(id, playlistId);
  }

  /** Asks YouTube Music for an album again; the copy on screen stays until the answer is there. */
  read(id: string, playlistId: string | null = null): Promise<void> {
    let reading = this.#reading.get(id);
    if (!reading) {
      reading = this.#read(id, playlistId).finally(() => this.#reading.delete(id));
      this.#reading.set(id, reading);
    }
    return reading;
  }

  /** Takes the albums from the store, and asks YouTube Music for those that are not there. */
  async need(ids: string[]): Promise<void> {
    const wanted = [...new Set(ids)].filter((id) => !this.#isKnown(id));
    await this.#load(wanted);
    const missing = wanted.filter((id) => !this.#isKnown(id) && !this.#reading.has(id) && !this.#failedLately(id));
    this.#waiting = [...this.#waiting.filter((id) => !missing.includes(id)), ...missing.reverse()];
    while (this.#running < REQUESTS_AT_ONCE && this.#waiting.length) this.#work();
  }

  /** Looks once for each album in the store. */
  async #load(ids: string[]) {
    const unasked = ids.filter((id) => !this.#asked.has(id));
    for (const id of unasked) this.#asked.add(id);
    const stored = await this.#shelf.readMany(unasked);
    for (const [id, { language, ...album }] of stored) {
      if (language !== this.#youtube.language) this.#inOtherLanguage.add(id);
      this.#get(id).value = { album: { ...album, songs: album.songs.map(withoutLike) }, problem: null };
    }
  }

  #isKnown(id: string): boolean {
    return this.#get(id).value.album !== null;
  }

  #failedLately(id: string): boolean {
    const failedAt = this.#failedAt.get(id);
    return failedAt !== undefined && this.#now() - failedAt < TRY_AGAIN_MS;
  }

  async #work() {
    this.#running++;
    for (let id = this.#waiting.pop(); id; id = this.#waiting.pop()) {
      // The user can have opened an album while it waited.
      if (!this.#isKnown(id)) await this.read(id);
    }
    this.#running--;
  }

  async #read(id: string, playlistId: string | null) {
    try {
      const album = await this.#youtube.album(id, playlistId);
      this.#get(id).value = { album, problem: null };
      this.#inOtherLanguage.delete(id);
      await this.#shelf.writeCopy(id, { ...album, language: this.#youtube.language });
    } catch (error) {
      this.#failedAt.set(id, this.#now());
      this.#get(id).value = { ...this.#get(id).value, problem: reportProblem(error) };
    }
  }

  #get(id: string): Signal<AlbumState> {
    let state = this.#known.get(id);
    if (!state) {
      state = signal(NOTHING_YET);
      this.#known.set(id, state);
    }
    return state;
  }
}
