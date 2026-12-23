import type { RadioStart, Song } from "../youtube/types.ts";
import type { YouTubeMusic } from "./youtube-music.ts";

/** Songs that fit a song, an artist or a list. YouTube Music makes them part by part, for as long as it is asked. */
export class Radio {
  #youtube: Pick<YouTubeMusic, "radio" | "moreRadio">;
  #start: RadioStart;
  /** Undefined before the first part, null after the last one. */
  #next: string | null | undefined;

  constructor(youtube: Pick<YouTubeMusic, "radio" | "moreRadio">, start: RadioStart) {
    this.#youtube = youtube;
    this.#start = start;
  }

  /** The next part; empty when the radio has ended. */
  async more(): Promise<Song[]> {
    if (this.#next === null) return [];
    const part = this.#next
      ? await this.#youtube.moreRadio(this.#start, this.#next)
      : await this.#youtube.radio(this.#start);
    this.#next = part.next;
    return part.items;
  }
}

export const radioOfSong = (videoId: string): RadioStart => ({ videoId, playlistId: `RDAMVM${videoId}` });
/** For the playlist of an album too. */
export const radioOfPlaylist = (playlistId: string): RadioStart => ({ playlistId: `RDAMPL${playlistId}` });
