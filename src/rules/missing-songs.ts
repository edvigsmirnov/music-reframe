import type { Song } from "../youtube/types.ts";
import { type Presence, songKey } from "./same-song.ts";

/**
 * The songs of these releases that a list has in no version, each once and in the order of the releases. A song on
 * several of them comes from the one with the most songs, so from an album before a single; YouTube names the kinds of
 * releases in the user's language, so they cannot be told by name.
 */
export function missingSongs(releases: readonly { songs: Song[] }[], presence: (song: Song) => Presence): Song[] {
  const chosen = new Map<string, Song>();
  for (const { songs } of releases.toSorted((a, b) => b.songs.length - a.songs.length)) {
    for (const song of songs) {
      const key = songKey(song);
      if (song.isAvailable && !chosen.has(key) && presence(song) === null) chosen.set(key, song);
    }
  }
  const missing = new Set(chosen.values());
  return releases.flatMap(({ songs }) => songs).filter((song) => missing.delete(song));
}
