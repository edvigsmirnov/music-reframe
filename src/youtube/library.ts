import { findPart, list, need, nextToken, part, picture, readCount, runsText, text } from "./answer.ts";
import type { Page, PlaylistInfo } from "./types.ts";

/** The playlists of the library: the first part, or a following one. */
export function readPlaylistList(answer: unknown): Page<PlaylistInfo> {
  const grid = need(
    part(answer, "continuationContents", "gridContinuation") ?? findPart(answer, "gridRenderer"),
    "the list of playlists",
  );
  const items = list(grid, "items");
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

/** The line below a name ends with a count such as "240 songs"; some tiles have none. */
function readSongCount(tile: unknown): number | null {
  return readCount(text(list(tile, "subtitle", "runs").at(-1), "text"));
}
