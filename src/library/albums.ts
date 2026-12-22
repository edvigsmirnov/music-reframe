import { type ReadonlySignal, type Signal, signal } from "@preact/signals";
import { type RecordStore, Shelf } from "../storage/storage.ts";
import type { AlbumFacts } from "../youtube/album.ts";
import type { YouTubeMusic } from "./youtube-music.ts";

const REQUESTS_AT_ONCE = 4;
const TRY_AGAIN_MS = 60_000;

const UNREADABLE: AlbumFacts = { year: null, tracks: [] };

/** Year and track order of albums, asked for once and then kept. */
export class Albums {
  #facts = new Map<string, Signal<AlbumFacts | null>>();
  /** Albums to ask for; the last one goes first, since it was needed most recently. */
  #waiting: string[] = [];
  #asked = new Set<string>();
  #reading = new Set<string>();
  #failedAt = new Map<string, number>();
  #running = 0;
  #youtube: YouTubeMusic;
  #shelf: Shelf<AlbumFacts>;
  #now: () => number;

  constructor(youtube: YouTubeMusic, store: RecordStore, accountKey: string, now: () => number = Date.now) {
    this.#youtube = youtube;
    this.#shelf = new Shelf(store, `${accountKey}/album/`, 1);
    this.#now = now;
  }

  /** Null until the album was asked for and answered; without a year and tracks when that failed. */
  facts(id: string): ReadonlySignal<AlbumFacts | null> {
    return this.#get(id);
  }

  /** Takes the albums from the store, and asks YouTube Music for those that are not there. */
  async need(ids: string[]): Promise<void> {
    const wanted = [...new Set(ids)].filter((id) => !this.#isKnown(id));
    const unasked = wanted.filter((id) => !this.#asked.has(id));
    for (const id of unasked) this.#asked.add(id);
    const stored = await this.#shelf.readMany(unasked);
    for (const [id, facts] of stored) this.#get(id).value = facts;
    const missing = wanted.filter((id) => !this.#isKnown(id) && !this.#reading.has(id) && !this.#failedLately(id));
    this.#waiting = [...this.#waiting.filter((id) => !missing.includes(id)), ...missing.reverse()];
    while (this.#running < REQUESTS_AT_ONCE && this.#waiting.length) this.#work();
  }

  #isKnown(id: string): boolean {
    const facts = this.#get(id).value;
    return facts !== null && facts !== UNREADABLE;
  }

  #failedLately(id: string): boolean {
    const failedAt = this.#failedAt.get(id);
    return failedAt !== undefined && this.#now() - failedAt < TRY_AGAIN_MS;
  }

  async #work() {
    this.#running++;
    for (let id = this.#waiting.pop(); id; id = this.#waiting.pop()) {
      this.#reading.add(id);
      try {
        const facts = await this.#youtube.albumFacts(id);
        this.#get(id).value = facts;
        await this.#shelf.writeCopy(id, facts);
      } catch {
        this.#failedAt.set(id, this.#now());
        this.#get(id).value = UNREADABLE;
      }
      this.#reading.delete(id);
    }
    this.#running--;
  }

  #get(id: string): Signal<AlbumFacts | null> {
    let facts = this.#facts.get(id);
    if (!facts) {
      facts = signal(null);
      this.#facts.set(id, facts);
    }
    return facts;
  }
}
