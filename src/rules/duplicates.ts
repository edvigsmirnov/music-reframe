import type { Entry, Song } from "../youtube/types.ts";
import { songKey } from "./same-song.ts";

/** One of the rows that hold the same song; `number` is its place in the playlist, from 1. */
export type Copy = { playlistId: string; entry: Entry; number: number };
/** The rows of one song in their order; `key` stays the same while rows come and go. */
export type CopyGroup = { key: string; copies: Copy[] };
type List = { id: string; entries: Entry[] };

/** Without an artist a title says too little, so only the same recording counts. */
const keyOf = (song: Song) => (song.artists.length ? songKey(song) : song.videoId);

/** The songs that stand more than once inside a playlist, or with `isAcross` anywhere in these playlists. */
export function duplicateGroups(lists: List[], isAcross: boolean): CopyGroup[] {
  const copies = lists.flatMap(({ id, entries }) =>
    entries.map((entry, index): Copy => ({ playlistId: id, entry, number: index + 1 })),
  );
  const groups = Map.groupBy(copies, ({ playlistId, entry }) =>
    isAcross ? keyOf(entry.song) : `${playlistId} ${keyOf(entry.song)}`,
  );
  return [...groups].flatMap(([key, group]) => (group.length > 1 ? [{ key, copies: group }] : []));
}

/**
 * The copy suggested to keep first: one that plays, from the release with the most songs, else the first in the
 * playlist.
 */
export function suggestedFirst(copies: Copy[], songsOnRelease: (song: Song) => number): Copy[] {
  return copies.toSorted(
    ({ entry: { song: a } }, { entry: { song: b } }) =>
      Number(b.isAvailable) - Number(a.isAvailable) || songsOnRelease(b) - songsOnRelease(a),
  );
}
