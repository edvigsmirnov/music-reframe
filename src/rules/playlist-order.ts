import type { PlaylistInfo } from "../youtube/types.ts";

export const PLAYLIST_ORDERS = ["youtube", "name", "count", "opened"] as const;
export type PlaylistOrder = (typeof PLAYLIST_ORDERS)[number];

export type PlaylistUse = {
  order: PlaylistOrder;
  pinned: readonly string[];
  /** When each playlist was last opened, in milliseconds. */
  openedAt: Readonly<Record<string, number>>;
};

const byName = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });

/** The pinned playlists first, each part in the chosen order. */
export function orderPlaylists(playlists: PlaylistInfo[], { order, pinned, openedAt }: PlaylistUse): PlaylistInfo[] {
  const compare: Record<PlaylistOrder, (a: PlaylistInfo, b: PlaylistInfo) => number> = {
    youtube: () => 0,
    name: (a, b) => byName.compare(a.title, b.title),
    count: (a, b) => (b.songCount ?? 0) - (a.songCount ?? 0),
    opened: (a, b) => (openedAt[b.id] ?? 0) - (openedAt[a.id] ?? 0),
  };
  const ordered = playlists.toSorted(compare[order]);
  const isPinned = ({ id }: PlaylistInfo) => pinned.includes(id);
  return [...ordered.filter(isPinned), ...ordered.filter((playlist) => !isPinned(playlist))];
}
