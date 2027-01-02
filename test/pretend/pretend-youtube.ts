import type { PageLink } from "../../src/page-link.ts";
import type { CallName, Calls, PageEvent, RequestPath } from "../../src/shared/messages.ts";
import { SEARCH_KINDS, SEARCH_PARAMS, type SearchKind } from "../../src/youtube/search.ts";
import {
  ALL_SONGS,
  accountAnswer,
  addressAnswer,
  albumAnswer,
  artistAnswer,
  channelOf,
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
  withoutHead,
} from "./answers.ts";
import {
  creditsAnswer,
  type DemoMoods,
  type DemoShelf,
  homeAnswer,
  lyricsAnswer,
  moodsAnswer,
  moreHomeAnswer,
  moreRadioAnswer,
  nextAnswer,
  playerAnswer,
  relatedAnswer,
  shelvesAnswer,
} from "./discovery-answers.ts";
import { type EditAction, editAnswer, refusalAnswer } from "./edit-answers.ts";
import { type DemoEntry, type DemoMusic, type DemoPlaylist, type DemoSong, makeMusic, toEntries } from "./music.ts";
import { PretendPlayer } from "./pretend-player.ts";

/** What happens to one request: it never arrives, nobody is signed in, or it is carried out and its answer never arrives. */
export type Fault = "refuse" | "sign out" | "lose answer";
type RequestBody = Record<string, unknown>;

export const SONGS_PER_ANSWER = 100;
export const PLAYLISTS_PER_ANSWER = 24;
export const FOUND_PER_ANSWER = 20;
export const LIBRARY_PER_ANSWER = 10;
export const RADIO_SONGS_PER_ANSWER = 25;
const SHELVES_PER_ANSWER = 3;
const FOUND_OF_EACH_KIND = 6;

const MOODS: DemoMoods = [
  { title: "Moods & moments", names: ["Focus", "Sleep", "Workout", "Party", "Commute"] },
  { title: "Genres", names: ["Jazz", "Metal", "Folk & acoustic", "Classical", "Indie", "Soundtracks"] },
];
const LYRICS = [
  ...[
    "The harbour lights are going out",
    "One window at a time",
    "I kept your letter in my coat",
    "Folded on the line",
  ],
  ...["", "And if the morning finds us here", "Still looking for the shore", "I'll row a little further out"],
  "And ask for nothing more",
];
const LIKES = { "/like/like": "LIKE", "/like/dislike": "DISLIKE", "/like/removelike": "INDIFFERENT" } as const;

/** The page a call to the link asks for; undefined when the call asks for none. */
export const pageAskedBy = (send: unknown) => (send as { body?: { browseId?: string } } | null)?.body?.browseId;

/** The token for the part of a library list after the one that starts at `from`. */
function nextToken(name: string, all: unknown[], from: number): string | null {
  const end = from + LIBRARY_PER_ANSWER;
  return end < all.length ? `${name} ${end}` : null;
}

/** Stands in for YouTube Music behind the link: answers its calls from a made-up library, late or not at all on demand. */
export class PretendYouTube implements PageLink {
  readonly music: DemoMusic;
  readonly player: PretendPlayer;
  /** Every request so far, in order. */
  readonly requests: { path: RequestPath; body: RequestBody }[] = [];
  /** The rows of the home page; a test or the demo can change them, as YouTube Music does from day to day. */
  home: DemoShelf[];
  delayMs = 0;
  /** How many times a playlist reads as before an edit, as YouTube Music does for a second or so. */
  staleReads = 0;
  isSignedIn = true;
  #faults: { path: RequestPath; fault: Fault }[] = [];
  /** The playlists that still read as they were. */
  #stale = new Map<string, { playlist: DemoPlaylist | null; reads: number }>();
  #lastId = 0;
  /** How many rows each playlist ever got: their ids are counted anew in each, so two playlists share them. */
  #addedRows = new Map<string, number>();

  constructor(music: DemoMusic = makeMusic()) {
    this.music = music;
    this.player = new PretendPlayer(music);
    this.home = homeOf(music);
  }

  /** The next request to this address fails in the given way. */
  failNext(path: RequestPath, fault: Fault) {
    this.#faults.push({ path, fault });
  }

  /** Keeps every answer back until `answer` is called; `pages` names the pages asked for meanwhile. */
  holdAnswers(): { pages: unknown[]; answer: () => void } {
    const pages: unknown[] = [];
    const { promise, resolve } = Promise.withResolvers<void>();
    const { call } = this;
    this.call = async (name, send) => {
      if (name === "request") pages.push(pageAskedBy(send));
      await promise;
      return call(name, send);
    };
    return { pages, answer: resolve };
  }

  /** Resolves when no request is under way and none follows. Only without a delay. */
  async settled(): Promise<void> {
    let count = -1;
    while (count !== this.requests.length) {
      count = this.requests.length;
      await new Promise((resolve) => setImmediate(resolve));
    }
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
      setRepeatOne: async (isOn) => this.player.setRepeatOne(isOn),
      setCaptions: async (areCaptionsOn) => this.player.change({ areCaptionsOn }),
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
    const answer = JSON.stringify(fault === "sign out" ? refusalAnswer(401) : this.#answer(path, body));
    if (fault === "lose answer") throw new Error(`no answer to "request" in time`);
    return answer;
  }

  #answer(path: RequestPath, body: RequestBody): object {
    if (path === "/account/account_menu") return accountAnswer(this.isSignedIn);
    if (path === "/browse") return this.#browse(body);
    if (path === "/search") return this.#search(body);
    if (path === "/music/get_search_suggestions") return this.#suggest(String(body.input));
    if (path === "/navigation/resolve_url") return this.#resolve(new URL(String(body.url)));
    if (path === "/next") return this.#next(body);
    if (path === "/player") return playerAnswer(this.#song(String(body.videoId)).album.releasedOn);
    if (path === "/browse/edit_playlist") return this.#edit(body);
    if (path === "/playlist/create") return this.#create(body);
    if (path === "/playlist/delete") return this.#delete(String(body.playlistId));
    if (path in LIKES) return this.#like(path as keyof typeof LIKES, body);
    if (path === "/subscription/subscribe" || path === "/subscription/unsubscribe") return this.#follow(path, body);
    throw new Error(`the pretend YouTube Music has no answer for ${path}`);
  }

  #findSong(id: string): DemoSong | undefined {
    const { songs, videos } = this.music;
    return songs.find((each) => each.id === id) ?? videos.find((each) => each.id === id);
  }

  #song(id: string): DemoSong {
    const song = this.#findSong(id);
    if (!song) throw new Error(`the pretend YouTube Music has no song ${id}`);
    return song;
  }

  /** All of the changes or, when one of them is refused, none. */
  #edit({ playlistId, actions }: RequestBody): object {
    const playlist = this.#ownPlaylist(String(playlistId));
    if (!playlist) return refusalAnswer(404);
    const changed: DemoPlaylist = { ...playlist, entries: [...playlist.entries] };
    const added: DemoEntry[] = [];
    for (const action of actions as EditAction[]) {
      const code = this.#change(changed, action, added);
      if (code === 200) return { status: "STATUS_FAILED" };
      if (code) return refusalAnswer(code);
    }
    this.#keepStale(playlist.id, { ...playlist });
    Object.assign(playlist, changed);
    return editAnswer(added);
  }

  /** The number of the error for a change that is refused. */
  #change(playlist: DemoPlaylist, action: EditAction, added: DemoEntry[]): number | null {
    const { entries } = playlist;
    const place = entries.findIndex(({ id }) => id === action.setVideoId);
    switch (action.action) {
      case "ACTION_ADD_VIDEO": {
        const song = this.#findSong(action.addedVideoId ?? "");
        if (!song) return 400;
        if (entries.some((entry) => entry.song === song) && action.dedupeOption !== "DEDUPE_OPTION_SKIP") return 200;
        const count = (this.#addedRows.get(playlist.id) ?? 0) + 1;
        this.#addedRows.set(playlist.id, count);
        const entry = { id: `ADDED${count}`, song };
        entries.push(entry);
        added.push(entry);
        return null;
      }
      case "ACTION_REMOVE_VIDEO":
        if (place < 0) return 400;
        entries.splice(place, 1);
        return null;
      case "ACTION_MOVE_VIDEO_BEFORE": {
        const follower = action.movedSetVideoIdSuccessor;
        if (place < 0 || (follower && !entries.some(({ id }) => id === follower))) return 400;
        const [moved] = entries.splice(place, 1) as [DemoEntry];
        entries.splice(follower ? entries.findIndex(({ id }) => id === follower) : entries.length, 0, moved);
        return null;
      }
      case "ACTION_SET_PLAYLIST_NAME":
        playlist.title = action.playlistName ?? "";
        return null;
      case "ACTION_SET_PLAYLIST_PRIVACY":
        playlist.privacy = action.playlistPrivacy ?? "PRIVATE";
        return null;
      default:
        return 400;
    }
  }

  #create({ title, privacyStatus }: RequestBody): object {
    if (!this.isSignedIn) return refusalAnswer(401);
    const id = `PLnew${++this.#lastId}`;
    const privacy = privacyStatus as DemoPlaylist["privacy"];
    // The playlist liked music stays first, as in the library of YouTube Music.
    this.music.playlists.splice(1, 0, { id, title: String(title), owner: null, privacy, entries: [] });
    this.#keepStale(id, null);
    return { playlistId: id };
  }

  #delete(id: string): object {
    const playlist = this.#ownPlaylist(id);
    if (!playlist) return refusalAnswer(404);
    this.music.playlists.splice(this.music.playlists.indexOf(playlist), 1);
    return {};
  }

  #ownPlaylist(id: string): DemoPlaylist | undefined {
    if (!this.isSignedIn) return undefined;
    return this.music.playlists.find((playlist) => playlist.id === id && playlist.owner === null);
  }

  #keepStale(id: string, playlist: DemoPlaylist | null) {
    if (this.staleReads && !this.#stale.has(id)) this.#stale.set(id, { playlist, reads: this.staleReads });
  }

  /** The playlist as it was before an edit while that still shows, null for one that was just made. */
  #takeStale(id: string): DemoPlaylist | null | undefined {
    const stale = this.#stale.get(id);
    if (!stale) return undefined;
    if (--stale.reads === 0) this.#stale.delete(id);
    return stale.playlist;
  }

  /**
   * A liked song stands first in Liked Music; without the like it is gone from there. The row ids count from the top, so
   * they pass on to other songs.
   */
  #like(path: keyof typeof LIKES, { target }: RequestBody): object {
    if (!this.isSignedIn) throw new Error("likes need a sign-in");
    const song = this.#song((target as { videoId: string }).videoId);
    song.like = LIKES[path];
    const liked = this.#playlist("LM");
    const others = liked.entries.map((entry) => entry.song).filter((each) => each !== song);
    liked.entries = toEntries(song.like === "LIKE" ? [song, ...others] : others);
    return {};
  }

  #follow(path: RequestPath, { channelIds }: RequestBody): object {
    if (!this.isSignedIn) throw new Error("following needs a sign-in");
    const { artists, library } = this.music;
    const chosen = artists.filter((artist) => (channelIds as string[]).includes(channelOf(artist)));
    if (!chosen.length) throw new Error(`the pretend YouTube Music has no channel ${channelIds}`);
    library.followed = library.followed.filter((artist) => !chosen.includes(artist));
    if (path.endsWith("/subscribe")) library.followed.push(...chosen);
    return {};
  }

  /** What belongs to a song, or the songs of a radio. A radio repeats its songs in the end, so it never stops. */
  #next({ videoId, playlistId, continuation }: RequestBody): object {
    if (typeof continuation === "string") {
      const [, id = "", from] = continuation.split(" ");
      return moreRadioAnswer(...this.#radioPart(id, Number(from)));
    }
    if (typeof playlistId === "string") {
      const [songs, next] = this.#radioPart(playlistId, 0);
      return nextAnswer(songs, null, next);
    }
    const song = this.#song(String(videoId));
    const hasLyrics = song.album.type !== "Single";
    const pages = { lyrics: hasLyrics ? `MPLYt_${song.id}` : null, related: `MPTRt_${song.id}` };
    return nextAnswer([song], pages, null);
  }

  /** A radio of a song starts with that song; the others mix the artist, or the songs of the list, with similar artists. */
  #radioPart(id: string, from: number): [DemoSong[], string] {
    const all = this.#radioSongs(id);
    const songs = Array.from({ length: RADIO_SONGS_PER_ANSWER }, (_, place) => all[(from + place) % all.length]);
    return [songs.filter((song) => song !== undefined), `radio ${id} ${from + RADIO_SONGS_PER_ANSWER}`];
  }

  #radioSongs(id: string): DemoSong[] {
    const ofArtist = (artistId: string) => {
      const { songs, similar } = this.#artistPage(artistId);
      const others = this.music.songs.filter((song) => song.artists.some((artist) => similar.includes(artist)));
      return [...songs.slice(0, 5), ...others.filter((_, index) => index % 3 === 0)].filter((song) => song.isAvailable);
    };
    const songId = id.match(/^RDAMVM(.+)/)?.[1];
    if (songId) {
      const song = this.#song(songId);
      return [song, ...ofArtist(song.artists[0]?.id ?? "").filter((each) => each !== song)];
    }
    const artistId = id.match(/^RDEM(.+)/)?.[1];
    if (artistId) return ofArtist(artistId);
    const listId = id.match(/^RDAMPL(.+)/)?.[1] ?? "";
    const album = this.music.albums.find((each) => listId === ALL_SONGS + each.id);
    const songs = album?.songs ?? this.#playlist(listId).entries.map(({ song }) => song);
    return [...songs.slice(0, 5), ...ofArtist(songs[0]?.artists[0]?.id ?? "")];
  }

  /** The pages that belong to a song; null for any other page. */
  #browseSong(browseId: string): object | null {
    const [, kind, id = ""] = browseId.match(/^(MPLYt_|MPTRt_|MPTC)(.+)/) ?? [];
    if (!kind) return null;
    const song = this.#song(id);
    if (kind === "MPLYt_") return lyricsAnswer(LYRICS);
    const artist = song.artists[0]?.name ?? "";
    if (kind === "MPTC") {
      const roles = { "Performed by": [artist], "Written by": [artist, "A. Demo"], "Produced by": ["A. Demo"] };
      const isVideo = id.endsWith("-video");
      return creditsAnswer(isVideo ? [] : Object.entries(roles).map(([role, names]) => ({ role, names })));
    }
    const { similar } = this.#artistPage(song.artists[0]?.id ?? "");
    const songs = this.#radioSongs(`RDAMVM${id}`).slice(1, 13);
    return relatedAnswer([
      { title: "You might also like", items: songs.map((each) => ({ kind: "song", song: each })) },
      { title: "Similar artists", items: similar.map((each) => ({ kind: "artist", artist: each })) },
    ]);
  }

  /** The home page, charts, moods and genres; null for any other page. */
  #browseDiscovery(browseId: unknown, mood: unknown): object | null {
    const { playlists, artists } = this.music;
    const asPlaylists = (from: number, to: number) =>
      playlists.slice(from, to).map((playlist): DemoFound => ({ kind: "playlist", playlist }));
    switch (browseId) {
      case "FEmusic_home":
        return homeAnswer(this.home.slice(0, SHELVES_PER_ANSWER), this.#nextHome(SHELVES_PER_ANSWER));
      case "FEmusic_charts":
        return shelvesAnswer([
          { title: "Video charts", items: asPlaylists(8, 11) },
          { title: "Top artists", items: artists.slice(0, 10).map((artist) => ({ kind: "artist", artist })) },
        ]);
      case "FEmusic_moods_and_genres":
        return moodsAnswer(MOODS);
      case "FEmusic_moods_and_genres_category":
        return shelvesAnswer([
          { title: `${mood}: featured playlists`, items: asPlaylists(4, 9) },
          { title: "Community playlists", items: asPlaylists(10, 20) },
        ]);
      default:
        return null;
    }
  }

  #nextHome(end: number): string | null {
    return end < this.home.length ? `home ${end}` : null;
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
    const page = this.#browseDiscovery(browseId, params) ?? this.#browseSong(String(browseId));
    if (page) return page;
    if (browseId === "FEmusic_liked_playlists") {
      const playlists = this.music.playlists.slice(0, PLAYLISTS_PER_ANSWER);
      return playlistListAnswer(playlists, this.#nextPlaylists(PLAYLISTS_PER_ANSWER));
    }
    if (typeof browseId === "string" && browseId.startsWith("VL")) {
      const id = browseId.slice("VL".length);
      const stale = this.#takeStale(id);
      // A playlist that is gone, or was made a moment ago, reads as a page without contents.
      if (stale === null || !this.#hasPlaylist(id)) return {};
      const playlist = stale ?? this.#playlist(id);
      const answer = playlistAnswer(playlist, SONGS_PER_ANSWER, this.#nextSongs(playlist.id, SONGS_PER_ANSWER));
      return this.music.albums.some(({ id }) => playlist.id === ALL_SONGS + id) ? withoutHead(answer) : answer;
    }
    const artist = this.music.artists.find(({ id }) => browseId === id || browseId === `MPAD${id}`);
    if (artist) {
      const page = this.#artistPage(artist.id);
      if (browseId === artist.id) return artistAnswer(page);
      return releasesAnswer(params === "albums" ? page.albums : page.singles);
    }
    const album = this.music.albums.find(({ id }) => id === browseId);
    if (album) return albumAnswer(album, this.music.videos);
    throw new Error(`the pretend YouTube Music has no page ${browseId}`);
  }

  /** A token is "<list> <position>": the list is a playlist's id, or "playlists" for the library. */
  #continue(token: string): object {
    const [list = "", position] = token.split(" ");
    const from = Number(position);
    if (list === "home") {
      const end = from + SHELVES_PER_ANSWER;
      return moreHomeAnswer(this.home.slice(from, end), this.#nextHome(end));
    }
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
      isFollowed: this.music.library.followed.includes(artist),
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

  #hasPlaylist(id: string): boolean {
    return id.startsWith(ALL_SONGS) || this.music.playlists.some((playlist) => playlist.id === id);
  }

  #playlist(id: string): DemoPlaylist {
    const album = this.music.albums.find((each) => id === ALL_SONGS + each.id);
    if (album) {
      const entries = album.songs.map((song) => ({ id: song.id, song }));
      return { id, title: album.title, owner: album.artist.name, privacy: "PUBLIC", entries };
    }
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

function homeOf({ playlists, artists, albums, songs }: DemoMusic): DemoShelf[] {
  const some = <Item>(all: Item[], step: number, count: number) =>
    all.filter((_, index) => index % step === 1).slice(0, count);
  const asAlbums = (step: number, count: number) =>
    some(albums, step, count).map((album): DemoFound => ({ kind: "album", album }));
  const asSongs = (step: number, count: number) =>
    some(songs, step, count).map((song): DemoFound => ({ kind: "song", song }));
  const asPlaylists = (step: number, count: number) =>
    some(playlists, step, count).map((playlist): DemoFound => ({ kind: "playlist", playlist }));
  return [
    { title: "Listen again", line: "Demo Listener", items: [...asPlaylists(9, 3), ...asAlbums(17, 6)] },
    { title: "Quick picks", line: "Start a radio from a song", items: asSongs(53, 16) },
    { title: "Mixes for you", items: asPlaylists(4, 6) },
    { title: "Forgotten favourites", items: asAlbums(11, 8) },
    {
      title: artists[1]?.name ?? "",
      line: "Similar to",
      artist: artists[1],
      items: some(artists, 4, 6).map((artist): DemoFound => ({ kind: "artist", artist })),
    },
    { title: "The hits of 2026", items: asPlaylists(7, 4) },
  ];
}
