import type { Song } from "../youtube/types.ts";

/** Lower case, without accents and the spaces around it. */
export const plain = (text: string) => text.normalize("NFKD").replace(/\p{M}/gu, "").trim().toLowerCase();

/** Whether the text holds the typed words as they stand, whatever their case and accents. Nothing typed matches everything. */
export const matches = (typed: string, text: string) => plain(text).includes(plain(typed));

/** Whether the text holds each typed word, in any order. */
export function matchesWords(typed: string, text: string): boolean {
  const searched = plain(text);
  return plain(typed)
    .split(/\s+/)
    .every((word) => searched.includes(word));
}

export const songText = ({ title, artists, album }: Song) =>
  [title, ...artists.map(({ name }) => name), album?.name ?? ""].join(" ");

type OwnPlaylist = { id: string; title: string; entries: readonly { song: Song }[] };
export type OwnSong = { song: Song; playlistTitles: string[] };

/** The songs of the playlists that match, each once with the playlists it is in. Matches in the title come first. */
export function findOwnSongs(typed: string, playlists: readonly OwnPlaylist[]): OwnSong[] {
  const found = new Map<string, OwnSong>();
  for (const { title, entries } of playlists) {
    for (const { song } of entries) {
      const known = found.get(song.videoId);
      if (known) {
        if (known.playlistTitles.at(-1) !== title) known.playlistTitles.push(title);
      } else if (matchesWords(typed, songText(song))) {
        found.set(song.videoId, { song, playlistTitles: [title] });
      }
    }
  }
  const isInTitle = ({ song }: OwnSong) => matchesWords(typed, song.title);
  return [...found.values()].toSorted((a, b) => Number(isInTitle(b)) - Number(isInTitle(a)));
}
