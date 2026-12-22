import type { PageLink } from "../page-link.ts";
import type { RequestPath } from "../shared/messages.ts";
import { readAccount } from "../youtube/account.ts";
import { readBrowseId } from "../youtube/address.ts";
import { readAlbum } from "../youtube/album.ts";
import { UnreadableAnswer } from "../youtube/answer.ts";
import { readArtist, readReleases } from "../youtube/artist.ts";
import { readLibraryPlaces, readPlaylistList } from "../youtube/library.ts";
import { type PlaylistStart, readLibrarySongs, readMoreSongs, readPlaylist } from "../youtube/playlist.ts";
import {
  readMoreFound,
  readSearch,
  readSearchOfKind,
  readSuggestions,
  SEARCH_PARAMS,
  type SearchKind,
  type Suggestions,
} from "../youtube/search.ts";
import type {
  Account,
  Album,
  AlbumInfo,
  Artist,
  Entry,
  Found,
  FoundPlace,
  MoreList,
  Page,
  PlaylistInfo,
} from "../youtube/types.ts";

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

  /** The songs of the library and the history are read like playlists, by the names of their pages. */
  async playlistStart(id: string): Promise<PlaylistStart> {
    if (id.startsWith("FEmusic_")) return readLibrarySongs(await this.#browse({ browseId: id }));
    return readPlaylist(await this.#browse({ browseId: `VL${id}` }));
  }

  /** The first albums or artists of a page of the library. */
  async libraryPlaces(browseId: string): Promise<Page<FoundPlace>> {
    return readLibraryPlaces(await this.#browse({ browseId }));
  }

  async moreLibraryPlaces(next: string): Promise<Page<FoundPlace>> {
    return readLibraryPlaces(await this.#browse({ continuation: next }));
  }

  /** The songs after the first `position` ones; `next` comes from the part before. */
  async moreSongs(next: string, position: number): Promise<Page<Entry>> {
    return readMoreSongs(await this.#browse({ continuation: next }), position);
  }

  async album(id: string): Promise<Album> {
    return readAlbum(await this.#browse({ browseId: id }), id);
  }

  async artist(id: string): Promise<Artist> {
    return readArtist(await this.#browse({ browseId: id }), id);
  }

  async releases({ browseId, params }: MoreList): Promise<AlbumInfo[]> {
    return readReleases(await this.#browse(params ? { browseId, params } : { browseId }));
  }

  async search(typed: string): Promise<Found[]> {
    return readSearch(await this.#ask("/search", { query: typed }));
  }

  async searchOfKind(typed: string, kind: SearchKind): Promise<Page<Found>> {
    return readSearchOfKind(await this.#ask("/search", { query: typed, params: SEARCH_PARAMS[kind] }), kind);
  }

  async moreFound(next: string, kind: SearchKind): Promise<Page<Found>> {
    return readMoreFound(await this.#ask("/search", { continuation: next }), kind);
  }

  async suggestions(typed: string): Promise<Suggestions> {
    return readSuggestions(await this.#ask("/music/get_search_suggestions", { input: typed }));
  }

  /** Null when nobody is signed in. */
  async account(): Promise<Account | null> {
    return readAccount(await this.#ask("/account/account_menu", {}));
  }

  /** What an address of YouTube Music opens, by the name its page uses; null when it opens no page of a list. */
  async browseIdAt(address: string): Promise<string | null> {
    return readBrowseId(await this.#ask("/navigation/resolve_url", { url: address }));
  }

  #browse(body: Record<string, unknown>): Promise<unknown> {
    return this.#ask("/browse", body);
  }

  async #ask(path: RequestPath, body: Record<string, unknown>): Promise<unknown> {
    return JSON.parse(await this.#link.call("request", { path, body }));
  }
}
