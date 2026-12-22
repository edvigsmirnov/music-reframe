import type { PageLink } from "../../src/page-link.ts";
import type { CallName, Calls, PageEvent, RequestPath } from "../../src/shared/messages.ts";
import { SEARCH_KINDS, SEARCH_PARAMS, type SearchKind } from "../../src/youtube/search.ts";
import {
  accountAnswer,
  addressAnswer,
  albumAnswer,
  artistAnswer,
  type DemoArtistPage,
  type DemoFound,
  historyAnswer,
  libraryArtistsAnswer,
  librarySongsAnswer,
  moreFoundAnswer,
  moreLibraryArtistsAnswer,
  moreLibrarySongsAnswer,
  morePlaylistsAnswer,
  moreSongsAnswer,
  playlistAnswer,
  playlistListAnswer,
  releasesAnswer,
  searchAnswer,
  searchOfKindAnswer,
  suggestionsAnswer,
} from "./answers.ts";
import { type DemoMusic, type DemoPlaylist, makeMusic } from "./music.ts";
import { PretendPlayer } from "./pretend-player.ts";

/** What happens to one request: refused with an error, or carried out while its answer never arrives. */
export type Fault = "refuse" | "lose answer";
type RequestBody = Record<string, unknown>;

export const SONGS_PER_ANSWER = 100;
export const PLAYLISTS_PER_ANSWER = 24;
export const FOUND_PER_ANSWER = 20;
export const LIBRARY_PER_ANSWER = 10;
const FOUND_OF_EACH_KIND = 6;

/** The token for the part of a library list after the one that starts at `from`. */
function nextToken(name: string, all: unknown[], from: number): string | null {
  const end = from + LIBRARY_PER_ANSWER;
  return end < all.length ? `${name} ${end}` : null;
}
const ALL_SONGS = "OLAK5uy_";

/** Stands in for YouTube Music behind the link: answers its calls from a made-up library, late or not at all on demand. */
export class PretendYouTube implements PageLink {
  readonly music: DemoMusic;
  readonly player: PretendPlayer;
  /** Every request so far, in order. */
  readonly requests: { path: RequestPath; body: RequestBody }[] = [];
  delayMs = 0;
  isSignedIn = true;
  #faults: { path: RequestPath; fault: Fault }[] = [];

  constructor(music: DemoMusic = makeMusic()) {
    this.music = music;
    this.player = new PretendPlayer(music);
  }

  /** The next request to this address fails in the given way. */
  failNext(path: RequestPath, fault: Fault) {
    this.#faults.push({ path, fault });
  }

  listen(listener: (event: PageEvent) => void) {
    this.player.tell = listener;
  }

  call: PageLink["call"] = async (name, send) => {
    const answers: { [Name in CallName]: (send: Calls[Name]["send"]) => Promise<Calls[Name]["answer"]> } = {
      request: (asked) => this.#request(asked),
      accountKey: async () => (this.isSignedIn ? "demo-account" : null),
      startSongs: async (songs) => this.player.startSongs(songs),
      setUpcoming: async (songs) => this.player.setUpcoming(songs),
      pageQueue: async () => this.player.pageQueue(),
      showPageBar: async () => null,
      openInPage: async () => null,
      openPageSettings: async () => null,
      setPlaying: async (isPlaying) => this.player.change({ isPlaying }),
      seek: async ({ seconds }) => this.player.change({ seconds }),
      setVolume: async ({ percent }) => this.player.change({ volumePercent: percent }),
      setMuted: async (isMuted) => this.player.change({ isMuted }),
    };
    return answers[name](send);
  };

  async #request({ path, body }: Calls["request"]["send"]): Promise<string> {
    this.requests.push({ path, body });
    const faultIndex = this.#faults.findIndex((each) => each.path === path);
    const fault = faultIndex < 0 ? undefined : this.#faults.splice(faultIndex, 1)[0]?.fault;
    if (this.delayMs > 0) await new Promise((resolve) => setTimeout(resolve, this.delayMs));
    if (fault === "refuse") throw new Error(`the pretend YouTube Music refused ${path}`);
    // Text, as from the real link, so nobody holds a part of the pretend library itself.
    const answer = JSON.stringify(this.#answer(path, body));
    if (fault === "lose answer") throw new Error(`no answer to "request" in time`);
    return answer;
  }

  #answer(path: RequestPath, body: RequestBody): object {
    if (path === "/account/account_menu") return accountAnswer(this.isSignedIn);
    if (path === "/browse") return this.#browse(body);
    if (path === "/search") return this.#search(body);
    if (path === "/music/get_search_suggestions") return this.#suggest(String(body.input));
    if (path === "/navigation/resolve_url") return this.#resolve(new URL(String(body.url)));
    throw new Error(`the pretend YouTube Music has no answer for ${path}`);
  }

  /** The public name of an artist is the name without spaces, that of an album its id behind `OLAK5uy_`. */
  #resolve({ pathname, searchParams }: URL): object {
    const artist = this.music.artists.find(({ name }) => decodeURI(pathname) === `/@${name.replaceAll(" ", "")}`);
    if (artist) return addressAnswer(artist.id, "ARTIST");
    const listId = searchParams.get("list") ?? "";
    const album = this.music.albums.find(({ id }) => listId === ALL_SONGS + id);
    if (album) return addressAnswer(album.id, "ALBUM");
    if (pathname === "/playlist") return addressAnswer(`VL${listId}`, "PLAYLIST");
    throw new Error(`the pretend YouTube Music has no address ${pathname}`);
  }

  /** The pages of the library; null for any other page. Its tokens are "library-songs <position>" and the like. */
  #browseLibrary(browseId: unknown): object | null {
    const { songs, albums, artists, followed, history } = this.music.library;
    switch (browseId) {
      case "FEmusic_liked_videos":
        return librarySongsAnswer(songs.slice(0, LIBRARY_PER_ANSWER), nextToken("library-songs", songs, 0));
      case "FEmusic_liked_albums":
        return releasesAnswer(albums);
      case "FEmusic_library_corpus_track_artists":
        return libraryArtistsAnswer(
          artists.slice(0, LIBRARY_PER_ANSWER),
          false,
          nextToken("library-artists", artists, 0),
        );
      case "FEmusic_library_corpus_artists":
        return libraryArtistsAnswer(followed, true, null);
      case "FEmusic_history":
        return historyAnswer([
          { title: "Today", songs: history.slice(0, 30) },
          { title: "Yesterday", songs: history.slice(30) },
        ]);
      default:
        return null;
    }
  }

  #browse({ browseId, continuation, params }: RequestBody): object {
    if (typeof continuation === "string") return this.#continue(continuation);
    const libraryPage = this.#browseLibrary(browseId);
    if (libraryPage) return libraryPage;
    if (browseId === "FEmusic_liked_playlists") {
      const playlists = this.music.playlists.slice(0, PLAYLISTS_PER_ANSWER);
      return playlistListAnswer(playlists, this.#nextPlaylists(PLAYLISTS_PER_ANSWER));
    }
    if (typeof browseId === "string" && browseId.startsWith("VL")) {
      const playlist = this.#playlist(browseId.slice("VL".length));
      return playlistAnswer(playlist, SONGS_PER_ANSWER, this.#nextSongs(playlist.id, SONGS_PER_ANSWER));
    }
    const artist = this.music.artists.find(({ id }) => browseId === id || browseId === `MPAD${id}`);
    if (artist) {
      const page = this.#artistPage(artist.id);
      if (browseId === artist.id) return artistAnswer(page);
      return releasesAnswer(params === "albums" ? page.albums : page.singles);
    }
    const album = this.music.albums.find(({ id }) => id === browseId);
    if (album) return albumAnswer(album);
    throw new Error(`the pretend YouTube Music has no page ${browseId}`);
  }

  /** A token is "<list> <position>": the list is a playlist's id, or "playlists" for the library. */
  #continue(token: string): object {
    const [list = "", position] = token.split(" ");
    const from = Number(position);
    const { songs, artists } = this.music.library;
    const to = from + LIBRARY_PER_ANSWER;
    if (list === "library-songs") return moreLibrarySongsAnswer(songs.slice(from, to), nextToken(list, songs, from));
    if (list === "library-artists")
      return moreLibraryArtistsAnswer(artists.slice(from, to), nextToken(list, artists, from));
    if (list === "playlists") {
      const end = from + PLAYLISTS_PER_ANSWER;
      return morePlaylistsAnswer(this.music.playlists.slice(from, end), this.#nextPlaylists(end));
    }
    return moreSongsAnswer(
      this.#playlist(list),
      from,
      SONGS_PER_ANSWER,
      this.#nextSongs(list, from + SONGS_PER_ANSWER),
    );
  }

  #artistPage(id: string): DemoArtistPage {
    const { artists, albums, songs, videos } = this.music;
    const place = artists.findIndex((each) => each.id === id);
    const artist = artists[place];
    if (!artist) throw new Error(`the pretend YouTube Music has no artist ${id}`);
    const releases = albums.filter((album) => album.artist === artist).toSorted((a, b) => b.year - a.year);
    return {
      artist,
      songs: songs.filter((song) => song.artists.includes(artist)),
      albums: releases.filter(({ type }) => type === "Album"),
      singles: releases.filter(({ type }) => type !== "Album"),
      videos: videos.filter((video) => video.artists.includes(artist)),
      similar: [...artists, ...artists].slice(place + 1, place + 7),
      allSongsId: ALL_SONGS + id,
    };
  }

  /** Everything of one kind whose name, or whose artist's name, holds the typed words. */
  #find(kind: SearchKind, typed: string): DemoFound[] {
    const { artists, albums, songs, videos, playlists } = this.music;
    const holds = (...texts: string[]) => texts.join(" ").toLowerCase().includes(typed.toLowerCase());
    const holdsSong = ({ title, artists: by }: (typeof songs)[number]) => holds(title, ...by.map(({ name }) => name));
    switch (kind) {
      case "song":
        return songs.filter(holdsSong).map((song) => ({ kind, song }));
      case "video":
        return videos.filter(holdsSong).map((song) => ({ kind, song }));
      case "album":
        return albums.filter(({ title, artist }) => holds(title, artist.name)).map((album) => ({ kind, album }));
      case "artist":
        return artists.filter(({ name }) => holds(name)).map((artist) => ({ kind, artist }));
      case "playlist":
        return playlists.filter(({ owner, title }) => owner && holds(title)).map((playlist) => ({ kind, playlist }));
    }
  }

  #search({ query, params, continuation }: RequestBody): object {
    if (typeof continuation === "string") {
      const [kind, from, ...words] = continuation.split(" ");
      const typed = words.join(" ");
      return moreFoundAnswer(...this.#foundPart(kind as SearchKind, typed, Number(from)));
    }
    const typed = String(query);
    const kind = SEARCH_KINDS.find((each) => SEARCH_PARAMS[each] === params);
    if (kind) return searchOfKindAnswer(typed, ...this.#foundPart(kind, typed, 0));
    const some = SEARCH_KINDS.flatMap((each) => this.#find(each, typed).slice(0, FOUND_OF_EACH_KIND));
    return searchAnswer(typed, some);
  }

  /** The results from one place on, and the token for the ones after them. */
  #foundPart(kind: SearchKind, typed: string, from: number): [DemoFound[], string | null] {
    const found = this.#find(kind, typed);
    const end = from + FOUND_PER_ANSWER;
    return [found.slice(from, end), end < found.length ? `${kind} ${end} ${typed}` : null];
  }

  #suggest(typed: string): object {
    const names = [...this.music.artists.map(({ name }) => name), ...this.music.songs.map(({ title }) => title)];
    const phrases = new Set(
      names.map((name) => name.toLowerCase()).filter((name) => name.startsWith(typed.toLowerCase())),
    );
    const results = [...this.#find("artist", typed).slice(0, 2), ...this.#find("song", typed).slice(0, 3)];
    return suggestionsAnswer([...phrases].slice(0, 6), results);
  }

  #nextPlaylists(end: number): string | null {
    return end < this.music.playlists.length ? `playlists ${end}` : null;
  }

  #nextSongs(playlistId: string, end: number): string | null {
    return end < this.#playlist(playlistId).entries.length ? `${playlistId} ${end}` : null;
  }

  #playlist(id: string): DemoPlaylist {
    if (id.startsWith(ALL_SONGS)) {
      const { artist, songs } = this.#artistPage(id.slice(ALL_SONGS.length));
      const entries = songs.map((song) => ({ id: song.id, song }));
      return { id, title: artist.name, owner: artist.name, privacy: "PUBLIC", entries };
    }
    const found = this.music.playlists.find((playlist) => playlist.id === id);
    if (!found) throw new Error(`the pretend YouTube Music has no playlist ${id}`);
    return found;
  }
}
