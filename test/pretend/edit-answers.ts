import type { DemoEntry, DemoPlaylist } from "./music.ts";

/** One change of a playlist as a request holds it; each kind uses some of the parts. */
export type EditAction = {
  action: string;
  addedVideoId?: string;
  dedupeOption?: string;
  setVideoId?: string;
  movedSetVideoIdSuccessor?: string;
  playlistName?: string;
  playlistPrivacy?: DemoPlaylist["privacy"];
};

export const refusalAnswer = (code: number) => ({ error: { code, message: "Sorry, something went wrong." } });

export function editAnswer(added: DemoEntry[]) {
  const playlistEditResults = added.map(({ id, song }) => ({
    playlistEditVideoAddedResultData: { videoId: song.id, setVideoId: id },
  }));
  return { status: "STATUS_SUCCEEDED", ...(added.length ? { playlistEditResults } : {}) };
}
