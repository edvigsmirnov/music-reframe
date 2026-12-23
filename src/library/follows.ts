import { computed } from "@preact/signals";
import type { Artists } from "./artists.ts";
import { InstantChanges } from "./instant-changes.ts";
import type { LibraryPlaces } from "./library-places.ts";
import { waitFor } from "./wait-for.ts";
import type { YouTubeMusic } from "./youtube-music.ts";

/** Which artists the user follows. */
export class Follows {
  #changes = new InstantChanges<boolean>();
  #youtube: Pick<YouTubeMusic, "setFollowed">;
  #artists: Artists;
  #library: LibraryPlaces;
  #listedIds = computed(() => {
    const places = this.#library.section("followed").value.places ?? [];
    return new Set(places.map((each) => (each.kind === "album" ? each.album.id : each.item.id)));
  });

  constructor(youtube: Pick<YouTubeMusic, "setFollowed">, artists: Artists, library: LibraryPlaces) {
    this.#youtube = youtube;
    this.#artists = artists;
    this.#library = library;
  }

  isFollowed(artistId: string): boolean {
    const page = this.#artists.artist(artistId).value.artist;
    return this.#changes.of(artistId) ?? (this.#listedIds.value.has(artistId) || page?.isFollowed === true);
  }

  /** Shows at once; throws and shows the old state again when YouTube Music refuses or the artist cannot be followed. */
  async set(artistId: string, isFollowed: boolean): Promise<void> {
    await this.#changes.make(artistId, this.isFollowed(artistId), isFollowed, async () =>
      this.#youtube.setFollowed(await this.#channelOf(artistId), isFollowed),
    );
    // The list on screen keeps its rows, so an artist unfollowed by mistake is still there to follow again.
    await Promise.all([this.#artists.keepFollowed(artistId, isFollowed), this.#library.expire("followed")]);
  }

  /** Only the page of an artist names the channel to follow. */
  async #channelOf(artistId: string): Promise<string> {
    const state = this.#artists.artist(artistId);
    await waitFor(state, ({ artist }) => artist !== null, this.#artists.open(artistId));
    const channelId = state.value.artist?.channelId;
    if (!channelId) throw new Error(`the page of the artist ${artistId} names no channel to follow`);
    return channelId;
  }
}
