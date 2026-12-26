import type { Follows } from "../library/follows.ts";
import type { Likes } from "../library/likes.ts";
import type { NewReleases } from "../library/new-releases.ts";
import { texts } from "../texts/texts.ts";
import type { Like, Song } from "../youtube/types.ts";
import type { ScreenMessages } from "./screen-messages.ts";

type Parts = {
  likes: Likes;
  follows: Follows;
  newReleases: NewReleases;
  messages: ScreenMessages;
  /** Sets a like as an edit, after those under way. */
  likeByEdit: (song: Song, like: Like) => Promise<void>;
};

const SAID: Record<Like, (title: string) => string> = {
  like: texts.addedToLiked,
  dislike: texts.disliked,
  none: texts.likeRemoved,
};

/** Likes, dislikes and followed artists as the user changes them, each with a message and a way back. */
export class Reactions {
  #parts: Parts;

  constructor(parts: Parts) {
    this.#parts = parts;
  }

  likeOf(song: Song): Like {
    return this.#parts.likes.of(song);
  }

  isFollowed(artistId: string): boolean {
    return this.#parts.follows.isFollowed(artistId);
  }

  /** Gives the song this like, or takes it away when the song has it already. */
  async toggleLike(song: Song, like: "like" | "dislike"): Promise<void> {
    const before = this.likeOf(song);
    await this.#setLike(song, before === like ? "none" : like, before);
  }

  async toggleFollowed(artistId: string, name: string): Promise<void> {
    await this.#setFollowed(artistId, name, !this.isFollowed(artistId));
  }

  async #setLike(song: Song, like: Like, before: Like) {
    const { likes, messages, likeByEdit } = this.#parts;
    // The edit would set its own like after this one, so the change waits its turn behind it.
    if (likes.isInEdit(song)) return likeByEdit(song, like);
    messages.say(SAID[like](song.title), { label: texts.undo, run: () => this.#setLike(song, before, like) });
    try {
      await likes.set(song, like);
    } catch (error) {
      console.error("Music ReFrame could not change a like:", error);
      messages.say(texts.likeFailed(song.title));
    }
  }

  async #setFollowed(artistId: string, name: string, isFollowed: boolean) {
    const { follows, newReleases, messages } = this.#parts;
    const undo = { label: texts.undo, run: () => this.#setFollowed(artistId, name, !isFollowed) };
    messages.say(isFollowed ? texts.nowFollowing(name) : texts.noLongerFollowing(name), undo);
    try {
      await follows.set(artistId, isFollowed);
      if (isFollowed) newReleases.read();
    } catch (error) {
      console.error("Music ReFrame could not change a followed artist:", error);
      messages.say(texts.followFailed(name));
    }
  }
}
