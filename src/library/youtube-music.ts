import type { PageLink } from "../page-link.ts";
import type { Move } from "../rules/arranging.ts";
import type { RequestPath } from "../shared/messages.ts";
import { readAccount } from "../youtube/account.ts";
import { readBrowseId } from "../youtube/address.ts";
import { namesVideos, readAlbum, withRecordings } from "../youtube/album.ts";
import { MissingPage, RefusedRequest, refusalIn, UnreadableAnswer } from "../youtube/answer.ts";
import { readArtist, readReleases } from "../youtube/artist.ts";
import {
  addition,
  type HeadChange,
  headChanges,
  move,
  readAddedIds,
  readNewPlaylistId,
  removal,
} from "../youtube/edits.ts";
import { readLibraryPlaces, readPlaylistList } from "../youtube/library.ts";
import {
  type PlaylistStart,
  readLibrarySongs,
  readMoreSongs,
  readPlaylist,
  readPlaylistSongs,
} from "../youtube/playlist.ts";
import { readRadio } from "../youtube/queue.ts";
import { readPublishDay } from "../youtube/release-date.ts";
import {
  readMoreFound,
  readSearch,
  readSearchOfKind,
  readSuggestions,
  SEARCH_PARAMS,
  type SearchKind,
  type Suggestions,
} from "../youtube/search.ts";
import { type MoodGroup, readHome, readMoods, readShelves, type Shelf } from "../youtube/shelves.ts";
import {
  type Credit,
  type Lyrics,
  readCredits,
  readLyrics,
  readRelated,
  readSongPages,
  type SongPages,
} from "../youtube/song-details.ts";
import type {
  Account,
  Album,
  AlbumInfo,
  Artist,
  Entry,
  Found,
  FoundPlace,
  Like,
  MoreList,
  Page,
  PlaylistInfo,
  Privacy,
  RadioStart,
  Song,
} from "../youtube/types.ts";

/**
 * Why something could not be read: YouTube Music does not have it, or changed the form of its answers. "unreachable" is
 * for everything else: no answer came, or YouTube Music refused to give one.
 */
export type Problem = "missing" | "changed" | "unreachable";

export function problemOf(error: unknown): Problem {
  if (error instanceof MissingPage || (error instanceof RefusedRequest && error.code === 404)) return "missing";
  return error instanceof UnreadableAnswer ? "changed" : "unreachable";
}

/** The problem to show to the user. Its exact reason goes to the browser's console. */
export function reportProblem(error: unknown): Problem {
  console.error("Music ReFrame could not read an answer of YouTube Music:", error);
  return problemOf(error);
}

const LIKE_PATHS = { like: "/like/like", dislike: "/like/dislike", none: "/like/removelike" } as const;
/** Asks for songs without videos in between, as the page's own radios do. */
const RADIO_PARAMS = "wAEB";

/** Asks YouTube Music for lists and reads the answers. */
export class YouTubeMusic {
  /** The language of the words in the answers, such as "de-DE". A stored copy of them holds only for this language. */
  readonly language: string;
  #link: PageLink;

  constructor(link: PageLink, language = "en") {
    this.#link = link;
    this.language = language;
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

  /** With the album's playlist known before, its recordings are asked for together with the page, not after it. */
  async album(id: string, knownPlaylistId: string | null = null): Promise<Album> {
    const early = knownPlaylistId === null ? null : this.#allSongs(knownPlaylistId);
    // A page without videos needs no recordings, so nobody waits for an answer that fails.
    early?.catch(() => {});
    const answer = await this.#browse({ browseId: id });
    const album = readAlbum(answer, id);
    if (!album.playlistId || !namesVideos(answer)) return album;
    try {
      const isAsked = early !== null && album.playlistId === knownPlaylistId;
      return withRecordings(album, await (isAsked ? early : this.#allSongs(album.playlistId)));
    } catch (error) {
      // Without an answer the whole album is asked for again, since it is kept for good.
      if (!(error instanceof UnreadableAnswer)) throw error;
      console.error("Music ReFrame plays the videos of an album in place of its recordings:", error);
      return album;
    }
  }

  async #allSongs(playlistId: string): Promise<Song[]> {
    const { items, next } = readPlaylistSongs(await this.#browse({ browseId: `VL${playlistId}` }));
    for (let token = next; token; ) {
      const page = await this.moreSongs(token, items.length);
      items.push(...page.items);
      token = page.next;
    }
    return items.map(({ song }) => song);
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

  async songPages(videoId: string): Promise<SongPages> {
    return readSongPages(await this.#ask("/next", { videoId, isAudioOnly: true }));
  }

  /** Null when the page says that there are none. */
  async lyrics(page: string): Promise<Lyrics | null> {
    return readLyrics(await this.#browse({ browseId: page }));
  }

  async related(page: string): Promise<Shelf[]> {
    return readRelated(await this.#browse({ browseId: page }));
  }

  async credits(videoId: string): Promise<Credit[]> {
    return readCredits(await this.#browse({ browseId: `MPTC${videoId}` }));
  }

  async radio(start: RadioStart): Promise<Page<Song>> {
    return readRadio(await this.#ask("/next", { ...start, params: RADIO_PARAMS }));
  }

  async moreRadio(start: RadioStart, next: string): Promise<Page<Song>> {
    return readRadio(await this.#ask("/next", { ...start, params: RADIO_PARAMS, continuation: next }));
  }

  async home(): Promise<Page<Shelf>> {
    return readHome(await this.#browse({ browseId: "FEmusic_home" }));
  }

  async moreHome(next: string): Promise<Page<Shelf>> {
    return readHome(await this.#browse({ continuation: next }));
  }

  async charts(): Promise<Shelf[]> {
    return readShelves(await this.#browse({ browseId: "FEmusic_charts" }), "the charts");
  }

  async moods(): Promise<MoodGroup[]> {
    return readMoods(await this.#browse({ browseId: "FEmusic_moods_and_genres" }));
  }

  /** The playlists of a mood or genre. */
  async mood(params: string): Promise<Shelf[]> {
    const answer = await this.#browse({ browseId: "FEmusic_moods_and_genres_category", params });
    return readShelves(answer, "the playlists of a mood");
  }

  /** The day YouTube published a song, such as "2026-12-17"; null when it does not say. */
  async publishDay(videoId: string): Promise<string | null> {
    return readPublishDay(await this.#ask("/player", { videoId }));
  }

  async setLike(videoId: string, like: Like): Promise<void> {
    await this.#ask(LIKE_PATHS[like], { target: { videoId } });
  }

  async setFollowed(channelId: string, isFollowed: boolean): Promise<void> {
    await this.#ask(isFollowed ? "/subscription/subscribe" : "/subscription/unsubscribe", { channelIds: [channelId] });
  }

  /** Adds songs at the end, also those that are there already, and gives the ids of their rows. */
  async addSongs(playlistId: string, videoIds: string[]): Promise<string[]> {
    return readAddedIds(await this.#edit(playlistId, videoIds.map(addition)), videoIds.length);
  }

  /** Makes the moves one after the other. */
  async moveRows(playlistId: string, moves: Move[]): Promise<void> {
    await this.#edit(playlistId, moves.map(move));
  }

  async removeRows(playlistId: string, rows: Entry[]): Promise<void> {
    await this.#edit(playlistId, rows.map(removal));
  }

  async changeHead(playlistId: string, change: HeadChange): Promise<void> {
    await this.#edit(playlistId, headChanges(change));
  }

  /** Gives the id of the new playlist, which cannot be read for a second or two. */
  async createPlaylist(title: string, privacyStatus: Privacy): Promise<string> {
    return readNewPlaylistId(await this.#ask("/playlist/create", { title, description: "", privacyStatus }));
  }

  async deletePlaylist(playlistId: string): Promise<void> {
    await this.#ask("/playlist/delete", { playlistId });
  }

  /** YouTube Music makes all of the changes or, when it refuses one of them, none. */
  #edit(playlistId: string, actions: object[]): Promise<unknown> {
    return this.#ask("/browse/edit_playlist", { playlistId, actions });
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
    const answer: unknown = JSON.parse(await this.#link.call("request", { path, body }));
    const refusal = refusalIn(answer);
    if (refusal !== null) throw new RefusedRequest(path, refusal);
    return answer;
  }
}
