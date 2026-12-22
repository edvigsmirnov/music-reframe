import type { Entry, Song } from "../src/youtube/types.ts";

/** An entry with a song made up from the facts a test cares about; the id names the entry and the video. */
export function entry(id: string, facts: Partial<Song> = {}): Entry {
  const song: Song = {
    videoId: id,
    title: id,
    artists: [],
    album: null,
    seconds: null,
    cover: null,
    like: "none",
    isAvailable: true,
    ...facts,
  };
  return { entryId: id, song };
}

export const named = (name: string) => ({ id: null, name });
