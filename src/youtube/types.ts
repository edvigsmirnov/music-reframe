export type Named = {
  /** YouTube's id, or null for a name without a page of its own. */
  id: string | null;
  name: string;
};

export type Like = "like" | "dislike" | "none";

export type Song = {
  videoId: string;
  title: string;
  artists: Named[];
  album: Named | null;
  seconds: number | null;
  cover: string | null;
  like: Like;
  isAvailable: boolean;
};

/** One row of a playlist. The same song twice is two entries. */
export type Entry = {
  /** YouTube's id of the row; unique in its playlist only, since playlists repeat each other's ids. */
  entryId: string;
  song: Song;
};

export type Privacy = "PRIVATE" | "UNLISTED" | "PUBLIC";

export type PlaylistInfo = {
  id: string;
  title: string;
  cover: string | null;
  /** Null when YouTube Music does not say how many songs it has. */
  songCount: number | null;
};

export type Account = {
  name: string;
  handle: string | null;
  picture: string | null;
};

/** A part of a longer list; `next` asks for the following part. */
export type Page<Item> = { items: Item[]; next: string | null };
