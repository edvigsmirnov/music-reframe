import { readAlbumPlaylist, readYear } from "./album.ts";
import { list, need, part, picture, runsText, text, UnreadableAnswer } from "./answer.ts";
import {
  PAGE_TYPE,
  pageId,
  RECORDING,
  readAlbumName,
  readArtists,
  readColumns,
  readSeconds,
  VIDEO_TYPE,
} from "./song.ts";
import type { AlbumInfo, Found, Listed, Song } from "./types.ts";

/** Podcasts are left to the normal page. */
const EPISODE = "MUSIC_VIDEO_TYPE_PODCAST_EPISODE";

/** The parts of a line such as "Song • A & B • 3:45", without the dots between them. */
function splitLine(runs: unknown[]): unknown[][] {
  const parts: unknown[][] = [[]];
  for (const run of runs) {
    if (text(run, "text")?.trim() === "•") parts.push([]);
    else parts.at(-1)?.push(run);
  }
  return parts.filter((each) => each.length > 0);
}

const lineText = (parts: unknown[][]) =>
  parts.map((runs) => runs.map((run) => text(run, "text") ?? "").join("")).join(" · ");

type Row = {
  title: string;
  /** What a click on the row opens or plays. */
  endpoint: unknown;
  line: unknown[];
  /** All texts with their links, where the album of a song may stand. */
  columns: unknown[][];
  cover: string | null;
  /** The picture's button that plays what the row names. */
  playButton: unknown;
};

/** Null for kinds we have no place for: podcasts and the profiles of listeners. */
type ReadRow = Found | null | "unreadable";

/**
 * The results among the rows of one list. One unreadable row is left out; when all are, YouTube changed their form,
 * and an empty list would look as if nothing was there.
 */
export function keepFound(rows: ReadRow[], what: string): Found[] {
  if (rows.length && rows.every((row) => row === "unreadable")) throw new UnreadableAnswer(what);
  return rows.filter((row) => row !== null && row !== "unreadable");
}

/**
 * Album covers come from this server and pictures of videos from ytimg.com, so a recording shows by its cover when the
 * answer does not name its type.
 */
const isAlbumCover = (cover: string | null) => /^(https?:)?\/\/[\w.-]+\.googleusercontent\.com\//.test(cover ?? "");

/** `saysKind`: the line starts with the kind. */
function readFound({ title, endpoint, line, columns, cover, playButton }: Row, saysKind: boolean): ReadRow {
  const parts = splitLine(line);
  const rest = saysKind ? parts.slice(1) : parts;
  const watch = part(endpoint, "watchEndpoint");
  if (watch) {
    const videoId = need(text(watch, "videoId"), "the id of a found song");
    const type = text(watch, ...VIDEO_TYPE);
    if (type === EPISODE) return null;
    const seconds = readSeconds(lineText(parts.slice(-1)));
    const song: Song = {
      videoId,
      title,
      artists: readArtists(rest[0] ?? []),
      album: readAlbumName(columns),
      seconds,
      cover,
      like: "none",
      isAvailable: true,
    };
    return {
      kind: type === RECORDING || isAlbumCover(cover) ? "song" : "video",
      song,
      facts: lineText(seconds === null ? rest : rest.slice(0, -1)),
    };
  }
  const browse = part(endpoint, "browseEndpoint");
  const id = text(browse, "browseId");
  const listed = (kind: "artist" | "playlist", itemId: string): Found => {
    const item: Listed = { id: itemId, name: title, cover, facts: lineText(rest) };
    return { kind, item };
  };
  const pageType = text(browse, ...PAGE_TYPE);
  switch (pageType) {
    case "MUSIC_PAGE_TYPE_ARTIST":
      return listed("artist", need(id, "the id of a found artist"));
    // The library's page of an artist, with the user's songs alone, has the id of the artist behind a prefix.
    case "MUSIC_PAGE_TYPE_LIBRARY_ARTIST":
      return listed("artist", need(id, "the id of an artist of the library").replace(/^MPLA/, ""));
    case "MUSIC_PAGE_TYPE_PLAYLIST":
      return listed("playlist", need(id, "the id of a found playlist").replace(/^VL/, ""));
    case "MUSIC_PAGE_TYPE_ALBUM":
      return {
        kind: "album",
        album: {
          id: need(id, "the id of a found album"),
          title,
          cover,
          ...readAlbumLine(parts),
          playlistId: readAlbumPlaylist(playButton),
        },
      };
    default:
      return pageType ? null : "unreadable";
  }
}

/** The line of an album reads "Single • A & B • 2019"; an artist's own page leaves out the artist, and often the kind. */
function readAlbumLine(parts: unknown[][]): Pick<AlbumInfo, "kind" | "artists" | "year"> {
  // An artist can be named like a year, but the name is a link or stands before the year.
  const years = parts.map((runs) => (runs.some(pageId) ? null : readYear(lineText([runs]))));
  const yearPlace = years.findLastIndex((year) => year !== null);
  const others = parts.filter((_, index) => index !== yearPlace);
  const isKind = others[0] !== undefined && !others[0].some(pageId);
  return {
    kind: isKind ? lineText(others.slice(0, 1)) : null,
    artists: readArtists(others[isKind ? 1 : 0] ?? []),
    year: years[yearPlace] ?? null,
  };
}

/** A row that lacks a part counts as unreadable, so that the others are still read. */
function orUnreadable(read: () => ReadRow): ReadRow {
  try {
    return read();
  } catch (error) {
    if (error instanceof UnreadableAnswer) return "unreadable";
    throw error;
  }
}

/** A row of search results or suggestions. */
export const readFoundRow = (item: unknown, saysKind: boolean) => orUnreadable(() => readRow(item, saysKind));

/** A tile of a shelf or a grid. */
export const readFoundTile = (item: unknown) => orUnreadable(() => readTile(item));

/** The large card YouTube Music shows for its best result. */
export const readFoundCard = (card: unknown) => orUnreadable(() => readCard(card));

function readRow(item: unknown, saysKind: boolean): ReadRow {
  const row = need(part(item, "musicResponsiveListItemRenderer"), "a search result");
  const columns = readColumns(row);
  const play = part(row, "overlay", "musicItemThumbnailOverlayRenderer", "content", "musicPlayButtonRenderer");
  return readFound(
    {
      title: need(text(columns[0]?.[0], "text"), "the title of a search result"),
      endpoint: part(row, "navigationEndpoint") ?? part(play, "playNavigationEndpoint"),
      line: columns[1] ?? [],
      columns: columns.slice(1),
      cover: picture(part(row, "thumbnail")),
      playButton: play,
    },
    saysKind,
  );
}

function readTile(item: unknown): ReadRow {
  const tile = need(part(item, "musicTwoRowItemRenderer"), "a tile");
  const line = list(tile, "subtitle", "runs");
  return readFound(
    {
      title: need(runsText(part(tile, "title")), "the title of a tile"),
      endpoint: part(tile, "navigationEndpoint"),
      line,
      columns: [line],
      cover: picture(part(tile, "thumbnailRenderer")),
      playButton: part(tile, "thumbnailOverlay"),
    },
    false,
  );
}

function readCard(card: unknown): ReadRow {
  const title = need(part(card, "title"), "the title of the best result");
  const line = list(card, "subtitle", "runs");
  return readFound(
    {
      title: need(runsText(title), "the title of the best result"),
      endpoint: part(title, "runs", 0, "navigationEndpoint"),
      line,
      columns: [line],
      cover: picture(part(card, "thumbnail")),
      playButton: part(card, "thumbnailOverlay"),
    },
    true,
  );
}

/** The results YouTube Music shows below the best one, in the same card. */
export function readRowsOfCard(card: unknown, best: ReadRow): ReadRow[] {
  const rows = list(card, "contents").filter((item) => part(item, "musicResponsiveListItemRenderer"));
  if (best === null || best === "unreadable" || best.kind !== "artist")
    return rows.map((row) => readFoundRow(row, false));
  // Below an artist the rows name their kind, and leave out the artist.
  const artists = [{ id: best.item.id, name: best.item.name }];
  return rows.map((row) => {
    const found = readFoundRow(row, true);
    if (found === null || found === "unreadable") return found;
    if (found.kind === "album") return { ...found, album: { ...found.album, artists } };
    return "song" in found ? { ...found, song: { ...found.song, artists } } : found;
  });
}
