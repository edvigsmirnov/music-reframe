import { list, need, text } from "./answer.ts";
import type { Entry, Privacy } from "./types.ts";

// The parts of a request that changes a playlist, and what its answer holds.

/** The most letters YouTube Music allows in the name of a playlist. */
export const MAX_TITLE_LETTERS = 150;

export type HeadChange = { title?: string; privacy?: Privacy };

/** The option turns off YouTube's own check, which refuses all songs of a request when one of them is there already. */
export const addition = (videoId: string) => ({
  action: "ACTION_ADD_VIDEO",
  addedVideoId: videoId,
  dedupeOption: "DEDUPE_OPTION_SKIP",
});

/** Without a follower the row goes to the end. */
export const move = ({ id, before }: { id: string; before: string | null }) => ({
  action: "ACTION_MOVE_VIDEO_BEFORE",
  setVideoId: id,
  ...(before === null ? {} : { movedSetVideoIdSuccessor: before }),
});

export const removal = ({ entryId, song }: Entry) => ({
  action: "ACTION_REMOVE_VIDEO",
  setVideoId: entryId,
  removedVideoId: song.videoId,
});

export const headChanges = ({ title, privacy }: HeadChange) => [
  ...(title === undefined ? [] : [{ action: "ACTION_SET_PLAYLIST_NAME", playlistName: title }]),
  ...(privacy === undefined ? [] : [{ action: "ACTION_SET_PLAYLIST_PRIVACY", playlistPrivacy: privacy }]),
];

/** The ids of the rows of added songs, in the order of the request. */
export function readAddedIds(answer: unknown, count: number): string[] {
  const ids = list(answer, "playlistEditResults")
    .map((result) => text(result, "playlistEditVideoAddedResultData", "setVideoId"))
    .filter((id) => id !== null);
  return need(ids.length === count ? ids : null, "the rows of added songs");
}

export const readNewPlaylistId = (answer: unknown) => need(text(answer, "playlistId"), "the id of a new playlist");
