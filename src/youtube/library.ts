import {
  findPart,
  list,
  need,
  needList,
  nextToken,
  pageSections,
  part,
  picture,
  readCount,
  runsText,
  showsMessage,
  text,
} from "./answer.ts";
import { keepFound, readFoundRow, readFoundTile } from "./found.ts";
import { pageId } from "./song.ts";
import type { FoundPlace, Page, PlaylistInfo } from "./types.ts";

/** The playlists of the library: the first part, or a following one. */
export function readPlaylistList(answer: unknown): Page<PlaylistInfo> {
  const grid = part(answer, "continuationContents", "gridContinuation") ?? findPart(answer, "gridRenderer");
  const items = needList(part(grid, "items"), "the list of playlists");
  const playlists = items.map(readPlaylistTile).filter((playlist) => playlist !== null);
  return { items: playlists, next: nextToken(grid, items) };
}

/** Null for the tile that makes a new playlist, which leads nowhere. */
function readPlaylistTile(item: unknown): PlaylistInfo | null {
  const tile = part(item, "musicTwoRowItemRenderer");
  const browseId =
    text(tile, "title", "runs", 0, "navigationEndpoint", "browseEndpoint", "browseId") ??
    text(tile, "navigationEndpoint", "browseEndpoint", "browseId");
  if (!browseId?.startsWith("VL")) return null;
  return {
    id: browseId.slice("VL".length),
    title: need(runsText(part(tile, "title")), "the name of a playlist"),
    cover: picture(part(tile, "thumbnailRenderer")),
    songCount: readSongCount(tile),
  };
}

/** The albums or the artists of the library: the first part, or a following one. */
export function readLibraryPlaces(answer: unknown): Page<FoundPlace> {
  const following = part(answer, "continuationContents");
  if (following) {
    const shelf = part(following, "gridContinuation") ?? part(following, "musicShelfContinuation");
    return readPlaces(need(shelf, "the next part of the library"));
  }
  const sections = pageSections(answer, "a list of the library");
  const shelf = sections
    .map((section) => part(section, "gridRenderer") ?? part(section, "musicShelfRenderer"))
    .find(Boolean);
  // An empty list has a message in place of the rows.
  if (!shelf && sections.some(showsMessage)) return { items: [], next: null };
  return readPlaces(need(shelf, "the albums or artists of the library"));
}

/** Albums stand as tiles in a grid, artists as rows on a shelf. */
function readPlaces(shelf: unknown): Page<FoundPlace> {
  const what = "the albums or artists of the library";
  need(part(shelf, "items") ?? part(shelf, "contents"), what);
  const tiles = list(shelf, "items");
  const rows = list(shelf, "contents");
  const found = keepFound([...tiles.map(readFoundTile), ...rows.map((row) => readFoundRow(row, false))], what);
  const places = found.filter((each) => !("song" in each));
  return { items: places as FoundPlace[], next: nextToken(shelf, [...tiles, ...rows]) };
}

/** The line below a name ends with a count such as "240 songs"; some tiles have none. */
function readSongCount(tile: unknown): number | null {
  const last = list(tile, "subtitle", "runs").at(-1);
  // Without a count the line ends with the owner, whose name can hold a number but is a link.
  return pageId(last) ? null : readCount(text(last, "text"));
}
