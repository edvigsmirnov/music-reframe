import { list, need, part, picture, runsText, text } from "./answer.ts";
import { readArtists, readSeconds } from "./song.ts";
import type { Song } from "./types.ts";

/** The songs of the page's own queue. */
export function readQueue(items: unknown): Song[] {
  if (!Array.isArray(items)) throw new Error("the page's queue is no list");
  return items.map(readQueueItem);
}

function readQueueItem(item: unknown): Song {
  const row = need(
    part(item, "playlistPanelVideoRenderer") ??
      part(item, "playlistPanelVideoWrapperRenderer", "primaryRenderer", "playlistPanelVideoRenderer"),
    "a song of the queue",
  );
  const byline = list(row, "longBylineText", "runs");
  const album = byline.find((run) => text(run, "navigationEndpoint", "browseEndpoint", "browseId")?.startsWith("MPRE"));
  return {
    videoId: need(text(row, "videoId"), "the id of a song of the queue"),
    title: need(runsText(part(row, "title")), "the title of a song of the queue"),
    artists: readArtists(byline),
    album: album
      ? { id: text(album, "navigationEndpoint", "browseEndpoint", "browseId"), name: text(album, "text") ?? "" }
      : null,
    seconds: readSeconds(runsText(part(row, "lengthText"))),
    cover: picture(part(row, "thumbnail")),
    like: "none",
    isAvailable: true,
  };
}
