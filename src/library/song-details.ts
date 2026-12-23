import { type ReadonlySignal, type Signal, signal } from "@preact/signals";
import type { Shelf } from "../youtube/shelves.ts";
import type { Credit, Lyrics, SongPages } from "../youtube/song-details.ts";
import type { Song } from "../youtube/types.ts";
import { readSingly } from "./single-reading.ts";
import type { Problem, YouTubeMusic } from "./youtube-music.ts";

type Contents = {
  /** Null when YouTube Music has none. */
  lyrics: Lyrics | null;
  credits: Credit[];
  related: Shelf[];
};
export type SongPart = keyof Contents;

export type SongPartState<Part extends SongPart = SongPart> = {
  /** Undefined until the answer is there. */
  content: Contents[Part] | undefined;
  problem: Problem | null;
};
const NOTHING_YET: SongPartState = { content: undefined, problem: null };

type Known = { state: Signal<SongPartState>; reading?: Promise<void> };

/** Lyrics, credits and related music of the songs opened so far. They stay in memory and are read once. */
export class SongDetails {
  #songs = new Map<string, Song>();
  #known = new Map<string, Known>();
  #pages = new Map<string, Promise<SongPages>>();
  #youtube: Pick<YouTubeMusic, "songPages" | "lyrics" | "credits" | "related">;

  constructor(youtube: Pick<YouTubeMusic, "songPages" | "lyrics" | "credits" | "related">) {
    this.#youtube = youtube;
  }

  /** Keeps what the list the song was opened from tells about it. */
  remember(song: Song) {
    this.#songs.set(song.videoId, song);
  }

  /** A song that was remembered. */
  song(videoId: string): Song | undefined {
    return this.#songs.get(videoId);
  }

  part<Part extends SongPart>(videoId: string, part: Part): ReadonlySignal<SongPartState<Part>> {
    // The key names the part, so the state holds the content of that part.
    return this.#get(videoId, part).state as Signal<SongPartState<Part>>;
  }

  /** Reads the part when it is not there yet or could not be read before. */
  async open(videoId: string, part: SongPart): Promise<void> {
    const known = this.#get(videoId, part);
    if (known.state.value.content !== undefined) return;
    await readSingly(known, async () => ({ content: await this.#read(videoId, part), problem: null }));
  }

  async #read(videoId: string, part: SongPart): Promise<Contents[SongPart]> {
    if (part === "credits") return this.#youtube.credits(videoId);
    const { lyrics, related } = await this.#pagesOf(videoId);
    if (part === "lyrics") return lyrics === null ? null : this.#youtube.lyrics(lyrics);
    return related === null ? [] : this.#youtube.related(related);
  }

  /** Lyrics and related music are pages of their own, whose names only the song tells. */
  #pagesOf(videoId: string): Promise<SongPages> {
    let pages = this.#pages.get(videoId);
    if (!pages) {
      pages = this.#youtube.songPages(videoId);
      this.#pages.set(videoId, pages);
      pages.catch(() => this.#pages.delete(videoId));
    }
    return pages;
  }

  #get(videoId: string, part: SongPart): Known {
    const key = `${part} ${videoId}`;
    let known = this.#known.get(key);
    if (!known) {
      known = { state: signal(NOTHING_YET) };
      this.#known.set(key, known);
    }
    return known;
  }
}
