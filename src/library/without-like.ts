import type { Song } from "../youtube/types.ts";

/** For a song of a stored copy, whose like may have changed since it was stored; `Likes` finds it in Liked Music. */
export const withoutLike = (song: Song): Song => ({ ...song, like: "none" });
