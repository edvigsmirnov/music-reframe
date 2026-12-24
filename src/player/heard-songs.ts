import { RecordShelf, type RecordStore } from "../storage/storage.ts";

const KEPT_SONGS = 200;

/** The ids of the songs heard last, kept over restarts, so shuffle can play them later than the others. */
export class HeardSongs {
  /** The last heard song first. */
  #ids: string[] = [];
  #shelf: RecordShelf<string[]>;

  constructor(store: RecordStore, accountKey: string) {
    this.#shelf = new RecordShelf(store, `${accountKey}/`, 1);
  }

  async load(): Promise<void> {
    const stored = (await this.#shelf.read("heard")) ?? [];
    // A song can start before the stored ones are there.
    this.#ids = [...new Set([...this.#ids, ...stored])].slice(0, KEPT_SONGS);
  }

  add(videoId: string) {
    this.#ids = [videoId, ...this.#ids.filter((id) => id !== videoId)].slice(0, KEPT_SONGS);
    this.#shelf.writeCopy("heard", this.#ids);
  }

  /** At most half as many as there are songs to order: when all of them count as heard, none comes later. */
  forOrderOf(songs: { videoId: string }[]): ReadonlySet<string> {
    const wanted = new Set(songs.map(({ videoId }) => videoId));
    const heard = this.#ids.filter((id) => wanted.has(id));
    return new Set(heard.slice(0, Math.floor(wanted.size / 2)));
  }
}
