import { computed, signal } from "@preact/signals";
import { LIKED_MUSIC } from "../rules/places.ts";
import type { Like, Song } from "../youtube/types.ts";
import { InstantChanges } from "./instant-changes.ts";
import type { Playlists } from "./playlists.ts";
import type { YouTubeMusic } from "./youtube-music.ts";

type LikedSong = Pick<Song, "videoId" | "like">;
type PlannedLike = (videoId: string) => Like | undefined;

/** Which songs the user likes and dislikes. */
export class Likes {
  #changes = new InstantChanges<Like>();
  #planned = signal<PlannedLike>(() => undefined);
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

  /** What the song shows: with an edit of many likes under way, what that edit makes of it. */
  of(song: LikedSong): Like {
    return this.#planned.value(song.videoId) ?? this.saved(song);
  }

  /** The like without the edits under way. */
  saved({ videoId, like }: LikedSong): Like {
    const changed = this.#changes.of(videoId);
    if (changed) return changed;
    // Searches, albums of others and radios tell no like, so a song without one is looked up in Liked Music.
    return like === "none" && this.#likedIds.value.has(videoId) ? "like" : like;
  }

  /** Whether an edit under way changes the like of this song. */
  isInEdit({ videoId }: LikedSong): boolean {
    return this.#planned.value(videoId) !== undefined;
  }

  /** `planned` reads the signals that tell of the edits, and gives the like an edit under way sets. */
  showEditsWith(planned: PlannedLike) {
    this.#planned.value = planned;
  }

  /** Shows at once; throws and shows the old state again when YouTube Music refuses. */
  async set(song: Song, like: Like): Promise<void> {
    await this.send(song, like);
    await this.keep([song], like);
  }

  /** Like `set`, but the copy of Liked Music stays as it is until `keep`. */
  async send(song: Song, like: Like): Promise<void> {
    await this.#changes.make(song.videoId, this.saved(song), like, () => this.#youtube.setLike(song.videoId, like));
  }

  /** Carries likes that were sent, in their order, over to the copy of Liked Music. */
  async keep(songs: Song[], like: Like): Promise<void> {
    await this.#playlists.keepLiked(songs, like === "like");
  }
}
