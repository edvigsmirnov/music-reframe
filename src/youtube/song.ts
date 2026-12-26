import { findPart, list, need, part, picture, runsText, text } from "./answer.ts";
import type { Entry, Like, Named, Song } from "./types.ts";

/** The way from a link to the kind of page it opens. */
export const PAGE_TYPE = ["browseEndpointContextSupportedConfigs", "browseEndpointContextMusicConfig", "pageType"];
/** The way from what a row plays to its kind. */
export const VIDEO_TYPE = ["watchEndpointMusicSupportedConfigs", "watchEndpointMusicConfig", "musicVideoType"];
/** The kind of a recording, against the kinds of videos. */
export const RECORDING = "MUSIC_VIDEO_TYPE_ATV";

const LIKES: Record<string, Like> = { LIKE: "like", DISLIKE: "dislike", INDIFFERENT: "none" };

/** "3:45" or "1:02:03" in seconds; some languages write "3.45". */
export function readSeconds(clock: string | null): number | null {
  if (!clock || !/^\d+([:.]\d\d)+$/.test(clock)) return null;
  return clock.split(/[:.]/).reduce((total, digits) => total * 60 + Number(digits), 0);
}

export const pageId = (run: unknown) => text(run, "navigationEndpoint", "browseEndpoint", "browseId");

/** The artists of a line such as "A, B & C • 1M views": names stand between separators, up to the first dot. */
export function readArtists(runs: unknown[]): Named[] {
  const end = runs.findIndex((run) => text(run, "text")?.trim() === "•");
  return (end < 0 ? runs : runs.slice(0, end))
    .filter((_, index) => index % 2 === 0)
    .map((run) => ({ id: pageId(run), name: text(run, "text") ?? "" }))
    .filter(({ name }) => name !== "");
}

export function readAlbumName(columns: unknown[][]): Named | null {
  const run = columns.flat().find((each) => pageId(each)?.startsWith("MPRE"));
  return run ? { id: pageId(run), name: text(run, "text") ?? "" } : null;
}

/** The texts of a row, column by column. */
export const readColumns = (row: unknown) =>
  list(row, "flexColumns").map((column) => list(column, "musicResponsiveListItemFlexColumnRenderer", "text", "runs"));

/** The length has a column of its own; in a playlist shared with other people it stands among the columns of the facts. */
function readLength(row: unknown, columns: unknown[][]): number | null {
  const clock = runsText(part(row, "fixedColumns", 0, "musicResponsiveListItemFixedColumnRenderer", "text"));
  if (clock !== null) return readSeconds(clock);
  const lengths = columns
    .slice(2)
    .flat()
    // An album can be named like a length, but its name is a link.
    .filter((run) => !pageId(run))
    .map((run) => readSeconds(text(run, "text")));
  return lengths.find((seconds) => seconds !== null) ?? null;
}

/** Begins the id we give to a deleted video, since YouTube sends none. */
const DELETED_VIDEO = "missing-";

export const isDeletedVideo = ({ videoId }: Song) => videoId.startsWith(DELETED_VIDEO);

/** A row of a playlist. `position` names rows for which YouTube gives no id of their own. */
export function readEntry(item: unknown, position: number): Entry {
  const row = need(part(item, "musicResponsiveListItemRenderer"), "a song row");
  const columns = readColumns(row);
  const title = need(text(columns[0]?.[0], "text"), "the title of a song");
  const givenEntryId = text(row, "playlistItemData", "playlistSetVideoId");
  const givenVideoId =
    text(row, "playlistItemData", "videoId") ??
    text(columns[0]?.[0], "navigationEndpoint", "watchEndpoint", "videoId") ??
    text(findPart(part(row, "overlay"), "watchEndpoint"), "videoId");
  const entryId = givenEntryId ?? `${givenVideoId}#${position}`;
  const isGreyedOut = text(row, "musicItemRendererDisplayPolicy") === "MUSIC_ITEM_RENDERER_DISPLAY_POLICY_GREY_OUT";
  const song: Song = {
    // A deleted video leaves a row without a video id; it stays visible and can be removed.
    videoId: givenVideoId ?? `${DELETED_VIDEO}${entryId}`,
    title,
    artists: readArtists(columns[1] ?? []),
    album: readAlbumName(columns),
    seconds: readLength(row, columns),
    cover: picture(part(row, "thumbnail")),
    like: LIKES[text(findPart(part(row, "menu"), "likeButtonRenderer"), "likeStatus") ?? ""] ?? "none",
    isAvailable: givenVideoId !== null && !isGreyedOut,
  };
  return { entryId, song };
}
