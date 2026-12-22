import type { Entry, Song } from "../youtube/types.ts";

export const SORT_COLUMNS = ["title", "artist", "album", "year", "time"] as const;
export type SortColumn = (typeof SORT_COLUMNS)[number];
export type Sort = { column: SortColumn; isDescending: boolean };

/** An entry with its number in the list's own order. */
export type NumberedEntry = { entry: Entry; number: number };
/** What sorting needs to know of an album; its songs stand in track order. */
export type AlbumFacts = { year: number | null; songs: readonly Pick<Song, "videoId" | "title">[] };
export type FactsOf = (albumId: string) => AlbumFacts | null;

const names = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });

type SortKey = {
  value: string | number | null;
  album: string;
  albumId: string;
  track: number;
  row: NumberedEntry;
};

/** Ascending, then descending, then the list's own order again. */
export function nextSort(sort: Sort | null, column: SortColumn): Sort | null {
  if (sort?.column !== column) return { column, isDescending: false };
  return sort.isDescending ? null : { column, isDescending: true };
}

/**
 * Songs equal in the sorted column by artist, album or year stay together by album in track order, whichever way the
 * column goes. Songs without a value come last both ways.
 */
export function sortEntries(rows: NumberedEntry[], { column, isDescending }: Sort, factsOf: FactsOf): NumberedEntry[] {
  const keepsAlbums = column === "artist" || column === "album" || column === "year";
  const keys = rows.map((row): SortKey => {
    const { song } = row.entry;
    const facts = song.album?.id ? factsOf(song.album.id) : null;
    return {
      value: sortValue(song, column, facts),
      album: song.album?.name ?? "",
      albumId: song.album?.id ?? "",
      track: trackOf(song, facts),
      row,
    };
  });
  keys.sort((a, b) => {
    if (a.value === null || b.value === null) return Number(a.value === null) - Number(b.value === null);
    const byColumn = compareValues(a.value, b.value);
    if (byColumn) return isDescending ? -byColumn : byColumn;
    if (!keepsAlbums) return 0;
    return names.compare(a.album, b.album) || compareIds(a.albumId, b.albumId) || a.track - b.track;
  });
  return keys.map(({ row }) => row);
}

function sortValue(song: Song, column: SortColumn, facts: AlbumFacts | null): string | number | null {
  const values = {
    title: song.title,
    artist: song.artists[0]?.name ?? null,
    album: song.album?.name ?? null,
    year: facts?.year ?? null,
    time: song.seconds,
  };
  return values[column];
}

function compareValues(a: string | number, b: string | number): number {
  return typeof a === "number" && typeof b === "number" ? a - b : names.compare(String(a), String(b));
}

const compareIds = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** The place on its album; unknown tracks come after the known ones. A video of a song has another id, so its title counts. */
function trackOf({ videoId, title }: Song, facts: AlbumFacts | null): number {
  const tracks = facts?.songs ?? [];
  const byId = tracks.findIndex((track) => track.videoId === videoId);
  const index = byId >= 0 ? byId : tracks.findIndex((track) => track.title === title);
  return index >= 0 ? index : tracks.length;
}
