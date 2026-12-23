import { computed } from "@preact/signals";
import { LIKED_MUSIC } from "../rules/places.ts";
import type { Like, Song } from "../youtube/types.ts";
import { InstantChanges } from "./instant-changes.ts";
import type { Playlists } from "./playlists.ts";
import type { YouTubeMusic } from "./youtube-music.ts";

/** Which songs the user likes and dislikes. */
export class Likes {
  #changes = new InstantChanges<Like>();
  #youtube: Pick<YouTubeMusic, "setLike">;
  #playlists: Playlists;
  #likedIds = computed(() => {
    const entries = this.#playlists.playlist(LIKED_MUSIC).value.playlist?.entries ?? [];
    return new Set(entries.map(({ song }) => song.videoId));
  });

  constructor(youtube: Pick<YouTubeMusic, "setLike">, playlists: Playlists) {
    this.#youtube = youtube;
    this.#playlists = playlists;
  }

  /** Searches, albums of others and radios tell no like, so a song without one is looked up in Liked Music. */
  of({ videoId, like }: Pick<Song, "videoId" | "like">): Like {
    const changed = this.#changes.of(videoId);
    if (changed) return changed;
    return like === "none" && this.#likedIds.value.has(videoId) ? "like" : like;
  }

  /** Shows at once; throws and shows the old state again when YouTube Music refuses. */
  async set(song: Song, like: Like): Promise<void> {
    await this.#changes.make(song.videoId, this.of(song), like, () => this.#youtube.setLike(song.videoId, like));
    await this.#playlists.keepLiked(song, like === "like");
  }
}
