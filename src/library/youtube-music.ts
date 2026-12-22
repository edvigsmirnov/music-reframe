import type { PageLink } from "../page-link.ts";
import { readAccount } from "../youtube/account.ts";
import { type AlbumFacts, readAlbumFacts } from "../youtube/album.ts";
import { UnreadableAnswer } from "../youtube/answer.ts";
import { readPlaylistList } from "../youtube/library.ts";
import { type PlaylistStart, readMoreSongs, readPlaylist } from "../youtube/playlist.ts";
import type { Account, Entry, Page, PlaylistInfo } from "../youtube/types.ts";

/** Why something could not be read: YouTube changed the form of its answers, or no answer came. */
export type Problem = "changed" | "unreachable";

export const problemOf = (error: unknown): Problem => (error instanceof UnreadableAnswer ? "changed" : "unreachable");

/** Asks YouTube Music for lists and reads the answers. */
export class YouTubeMusic {
  #link: PageLink;

  constructor(link: PageLink) {
    this.#link = link;
  }

  async playlistList(): Promise<PlaylistInfo[]> {
    const first = readPlaylistList(await this.#browse({ browseId: "FEmusic_liked_playlists" }));
    const playlists = [...first.items];
    for (let { next } = first; next; ) {
      const page = readPlaylistList(await this.#browse({ continuation: next }));
      playlists.push(...page.items);
      next = page.next;
    }
    return playlists;
  }

  async playlistStart(id: string): Promise<PlaylistStart> {
    return readPlaylist(await this.#browse({ browseId: `VL${id}` }));
  }

  /** The songs after the first `position` ones; `next` comes from the part before. */
  async moreSongs(next: string, position: number): Promise<Page<Entry>> {
    return readMoreSongs(await this.#browse({ continuation: next }), position);
  }

  async albumFacts(id: string): Promise<AlbumFacts> {
    return readAlbumFacts(await this.#browse({ browseId: id }));
  }

  /** Null when nobody is signed in. */
  async account(): Promise<Account | null> {
    return readAccount(JSON.parse(await this.#link.call("request", { path: "/account/account_menu", body: {} })));
  }

  async #browse(body: Record<string, unknown>): Promise<unknown> {
    return JSON.parse(await this.#link.call("request", { path: "/browse", body }));
  }
}
