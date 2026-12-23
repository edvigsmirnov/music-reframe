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

export type AlbumInfo = {
  id: string;
  title: string;
  cover: string | null;
  /** YouTube's own word in its own language, such as "Album", "EP" or "Single"; null when it says none. */
  kind: string | null;
  artists: Named[];
  year: number | null;
  /** The playlist YouTube Music keeps for the album; null when it names none. */
  playlistId: string | null;
};

export type Album = AlbumInfo & {
  songs: Song[];
};

/** An artist or a playlist in a list, with the line YouTube Music writes below the name. */
export type Listed = { id: string; name: string; cover: string | null; facts: string };

/** An album, an artist or a playlist in a list. The id of a playlist is written without "VL". */
export type FoundPlace = { kind: "album"; album: AlbumInfo } | { kind: "artist" | "playlist"; item: Listed };

/** One result of a search. */
export type Found = { kind: "song" | "video"; song: Song; facts: string } | FoundPlace;

/** Asks for the full list behind a shelf that shows its start. */
export type MoreList = { browseId: string; params: string | null };

/** What starts a radio. */
export type RadioStart = { playlistId: string; videoId?: string };

export type Artist = {
  id: string;
  name: string;
  cover: string | null;
  facts: string;
  topSongs: Song[];
  /** The playlist with all songs, most played first; null when the top songs are all there is. */
  allSongsId: string | null;
  releases: AlbumInfo[];
  /** Full lists of releases; empty when `releases` holds them all. */
  moreReleases: MoreList[];
  videos: Song[];
  similar: Listed[];
  radio: RadioStart | null;
  /** The channel to follow, which can differ from the artist's page; null when the artist cannot be followed. */
  channelId: string | null;
  isFollowed: boolean;
};

export type Account = {
  name: string;
  handle: string | null;
  picture: string | null;
};

/** A part of a longer list; `next` asks for the following part. */
export type Page<Item> = { items: Item[]; next: string | null };
