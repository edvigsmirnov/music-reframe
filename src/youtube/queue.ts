import { findPart, list, need, part, picture, runsText, text } from "./answer.ts";
import { readArtists, readSeconds } from "./song.ts";
import type { Page, Song } from "./types.ts";

/** The songs of the page's own queue. */
export function readQueue(items: unknown): Song[] {
  if (!Array.isArray(items)) throw new Error("the page's queue is no list");
  return items.map(readQueueItem);
}

/** The songs of a radio: the first part, or a following one. A radio goes on for as long as it is asked. */
export function readRadio(answer: unknown): Page<Song> {
  const what = "the songs of a radio";
  const panel = need(
    part(answer, "continuationContents", "playlistPanelContinuation") ?? findPart(answer, "playlistPanelRenderer"),
    what,
  );
  // Besides songs the panel can hold an offer to go on with similar ones.
  const items = list(panel, "contents").filter((item) => songOf(item));
  need(items[0], what);
  return {
    items: items.map(readQueueItem),
    next: text(panel, "continuations", 0, "nextRadioContinuationData", "continuation"),
  };
}

const songOf = (item: unknown) =>
  part(item, "playlistPanelVideoRenderer") ??
  part(item, "playlistPanelVideoWrapperRenderer", "primaryRenderer", "playlistPanelVideoRenderer");

function readQueueItem(item: unknown): Song {
  const row = need(songOf(item), "a song of the queue");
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
