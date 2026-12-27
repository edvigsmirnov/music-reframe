import { computed, effect, type ReadonlySignal, type Signal, signal, untracked } from "@preact/signals";
import { createContext } from "preact";
import { useContext } from "preact/hooks";
import { Albums } from "../library/albums.ts";
import { Artists } from "../library/artists.ts";
import { type Edit, Edits } from "../library/edits.ts";
import { Follows } from "../library/follows.ts";
import { LibraryPlaces } from "../library/library-places.ts";
import { Likes } from "../library/likes.ts";
import { NewReleases } from "../library/new-releases.ts";
import { Playlists } from "../library/playlists.ts";
import { Radio, radioOfSong } from "../library/radio.ts";
import { Recommendations } from "../library/recommendations.ts";
import { Search } from "../library/search.ts";
import { SongDetails, type SongPart } from "../library/song-details.ts";
import { type SongList, SongLists } from "../library/song-lists.ts";
import { YouTubeMusic } from "../library/youtube-music.ts";
import type { PageLink } from "../page-link.ts";
import { HeardSongs } from "../player/heard-songs.ts";
import { Player } from "../player/player.ts";
import { findOwnSongs, matchesWords, type OwnSong } from "../rules/matching.ts";
import {
  browseIdOf,
  isSamePlace,
  LIKED_MUSIC,
  listsSongs,
  type MusicPlace,
  type Place,
  placeOf,
  type SongPlace,
  searchOf,
} from "../rules/places.ts";
import { orderPlaylists } from "../rules/playlist-order.ts";
import { type Presence, presenceIn } from "../rules/same-song.ts";
import { randomOrder, spreadOrder } from "../rules/shuffle.ts";
import type { RecordStore } from "../storage/storage.ts";
import { pageLanguage, texts } from "../texts/texts.ts";
import type { Account, AlbumInfo, Entry, Found, PlaylistInfo, Song } from "../youtube/types.ts";
import { Dragging } from "./dragging.ts";
import { DuplicatesView } from "./duplicates-view.ts";
import { ALL_EDITS, EditActions, type OwnRows } from "./edit-actions.ts";
import { LibraryView } from "./library-view.ts";
import { ListView } from "./list-view.ts";
import { Menu } from "./menu.ts";
import { type BrowserHistory, OpenLists } from "./open-lists.ts";
import { translateAddress } from "./page-address.ts";
import { PlaylistFiles, type SaveFile } from "./playlist-files.ts";
import { QueueActions } from "./queue-actions.ts";
import { Reactions } from "./reactions.ts";
import { RecommendedView } from "./recommended-view.ts";
import { ReleasesView } from "./releases-view.ts";
import { type Detail, type DetailKind, RightSide } from "./right-side.ts";
import { ScreenMessages } from "./screen-messages.ts";
import { SearchField } from "./search-field.ts";
import type { Settings } from "./settings.ts";

const SIGNED_OUT_KEY = "signed-out";

/** What the interface needs from the place it runs in. */
export type Surroundings = {
  saveFile: SaveFile;
  link: PageLink;
  store: RecordStore;
  settings: Settings;
  history: BrowserHistory;
  placeVideo(box: DOMRect | null): void;
  /** Hides our screen, so the page below shows. */
  showNormalPage(): void;
};

/** A detail that its kind and id are enough to open. */
type DetailExceptSong = { kind: Exclude<DetailKind, "song">; id: string };

/** `deleting` asks before the playlist of this id is deleted. */
export type Dialog = "settings" | "keys" | { deleting: string };

export type App = {
  readonly settings: Settings;
  readonly isSignedIn: boolean;
  readonly playlists: Playlists;
  readonly albums: Albums;
  readonly artists: Artists;
  readonly newReleases: NewReleases;
  readonly recommendations: Recommendations;
  readonly search: Search;
  readonly songDetails: SongDetails;
  readonly searchField: SearchField;
  readonly player: Player;
  readonly queueActions: QueueActions;
  readonly reactions: Reactions;
  readonly edits: Edits;
  readonly editing: EditActions;
  readonly files: PlaylistFiles;
  readonly dragging: Dragging;
  readonly lists: OpenLists;
  readonly right: RightSide;
  readonly menu: Menu;
  readonly messages: ScreenMessages;
  readonly dialog: Signal<Dialog | null>;
  /** Null until it is known, and when nobody is signed in. */
  readonly account: ReadonlySignal<Account | null>;
  /** The playlists in the chosen order, pinned ones first; null until the first ones are known. */
  readonly orderedPlaylists: ReadonlySignal<PlaylistInfo[] | null>;
  /** Whether the open playlist has a song; no other list is compared with. */
  readonly presence: ReadonlySignal<(song: Song) => Presence>;
  /** The open playlist when the user can change it. */
  readonly editableView: ReadonlySignal<ListView | null>;
  /** Rows of a list as rows that can leave it; null when the user cannot change that list. */
  ownRowsOf(view: ListView, entries: Entry[]): OwnRows | null;
  /** All songs of a place, read first when needed; none when they cannot all be read. */
  songsOf(place: MusicPlace): Promise<Song[]>;
  areAllLiked(songs: Song[]): boolean;
  /** Makes an empty playlist and opens it, unless the user went on to another list meanwhile. */
  createPlaylist(title: string): Promise<void>;
  /** Removes rows from their playlist; in the open list the mark moves on to the row after them. */
  removeRows(rows: OwnRows): void;
  /** What the user's own playlists hold of the typed words. */
  findOwn(typed: string): { playlists: PlaylistInfo[]; songs: OwnSong[] };
  /** Opens an artist or an album on the right, a playlist in the middle, and plays a song or a video. */
  openFound(found: Found): void;
  /** Takes over the place of the browser's address and what the page repeats, after a visit to the normal page. */
  followAddress(): Promise<void>;
  /** Shows the list of the entry the browser moved to in its history. */
  followHistory(): Promise<void>;
  /** Shows a place in the middle. */
  openList(place: Place): void;
  /** Shows a place, a search or a mood in the right column, beside the open list. */
  openDetail(detail: DetailExceptSong): void;
  /** Shows an album in the right column; it is there sooner than by its id alone. */
  openAlbum(album: Pick<AlbumInfo, "id" | "playlistId">): void;
  /** Shows a song in the right column, with the part chosen last unless one is given. */
  openSong(song: Song, part?: SongPart): void;
  /** Plays the open list in the order on screen, from the row at `index`; without one it starts as shuffle says. */
  playView(view: ListView, index?: number): void;
  /** Turns shuffle on and plays the open list. */
  shuffleView(view: ListView): void;
  /** Plays a list as it is, whether it is open or not; without `index` it starts as shuffle says. */
  playPlace(place: MusicPlace, index?: number): Promise<void>;
  /** Turns shuffle on and plays a list. */
  shufflePlace(place: MusicPlace): Promise<void>;
  /** Plays songs that are all there; those after the one at `index` follow. */
  playSongs(songs: Song[], index: number, title: string, place?: Place): Promise<void>;
  /** Shows YouTube Music's own page at the open list. The music goes on. */
  showNormalPage(): void;
  /** Opens the window with YouTube Music's own settings, which the page draws above our screen. */
  showPageSettings(): void;
  /** Tells where YouTube's video belongs on screen; null hides it. */
  placeVideo(box: DOMRect | null): void;
};

export async function createApp(surroundings: Surroundings): Promise<App> {
  const { link, store, settings, history, placeVideo, saveFile } = surroundings;
  const accountKey = await link.call("accountKey", null);
  /** Whose records are kept, also when nobody is signed in. */
  const storeKey = accountKey ?? SIGNED_OUT_KEY;
  const youtube = new YouTubeMusic(link, pageLanguage);
  const playlists = new Playlists(youtube, store, storeKey);
  const albums = new Albums(youtube, store, storeKey);

  const artists = new Artists(youtube, store, storeKey);

  const search = new Search(youtube);

  const heard = new HeardSongs(store, storeKey);
  heard.load();
  const shuffled = <Item extends Song>(songs: Item[], heardLately: ReadonlySet<string>) =>
    settings.shuffleKind.value === "random"
      ? randomOrder(songs, Math.random)
      : spreadOrder(songs, heardLately, Math.random);
  const player = new Player(link, {
    mix: (songs) => shuffled(songs, heard.forOrderOf(songs)),
    similarTo: ({ videoId }) => (settings.isAutoplayOn.value ? new Radio(youtube, radioOfSong(videoId)) : null),
    onStart: ({ videoId }) => heard.add(videoId),
  });
  link.listen((event) => player.hear(event));
  const followPage = () =>
    player.followPage().catch((error) => console.error("Music ReFrame could not read the page's queue:", error));
  followPage();
  effect(() => {
    if (settings.isAutoplayOn.value) untracked(() => player.continueAtEnd());
  });
  const messages = new ScreenMessages();

  const libraryPlaces = new LibraryPlaces(youtube, store, storeKey);
  const songLists = new SongLists(playlists, albums, artists);
  const likes = new Likes(youtube, playlists);
  const showingHistory = { label: texts.showHistory, run: () => openDetail({ kind: "history", id: ALL_EDITS }) };
  const sayStopped = ({ label, problem }: Edit) =>
    messages.say(texts.editStopped(label, texts.editProblems[problem ?? "unreachable"]), showingHistory);
  const edits = new Edits({
    youtube,
    playlists,
    likes,
    store,
    accountKey: storeKey,
    askAccount: () => link.call("accountKey", null),
    onStop: sayStopped,
    onLeftOut: ({ label }, counts) => messages.say(texts.editWithLeftOut(label, counts), showingHistory),
  });
  const follows = new Follows(youtube, artists, libraryPlaces);
  const newReleases = new NewReleases({ youtube, albums, library: libraryPlaces, follows }, store, storeKey);
  const recommendations = new Recommendations(youtube, store, storeKey);
  const reactions = new Reactions({
    likes,
    follows,
    newReleases,
    messages,
    likeByEdit: (song, like) => editing.likeAll([song], like),
  });
  const queueActions = new QueueActions({ player, youtube, songLists, albums, artists, messages });
  /** When each playlist was last opened in this account, which cannot open those of another one. */
  const openedAt = computed(() => settings.playlistOpenedAt.value[storeKey] ?? {});
  const keepOpenedAt = (times: Record<string, number>) => {
    settings.playlistOpenedAt.value = { ...settings.playlistOpenedAt.value, [storeKey]: times };
  };
  const makeView = (place: Place) => {
    if (place.kind === "page") {
      if (place.id === "releases") return new ReleasesView(newReleases);
      const view = new RecommendedView({ recommendations, settings, language: youtube.language });
      view.open();
      return view;
    }
    if (place.kind === "duplicates") {
      const view = new DuplicatesView(place, { playlists, albums });
      view.open();
      return view;
    }
    if (!listsSongs(place)) {
      libraryPlaces.open(place.id);
      return new LibraryView(place, libraryPlaces.section(place.id), () => libraryPlaces.read(place.id));
    }
    const list = songLists.of(place);
    list.open().then(() => {
      // An address that leads to no playlist must not open again at the next start.
      if (place.kind !== "playlist" || !list.content.value.playlist) return;
      keepOpenedAt({ ...openedAt.value, [place.id]: Date.now() });
    });
    return new ListView(place, list, albums);
  };
  const lists = new OpenLists(history, makeView);
  await translateAddress(history, youtube);
  const startAddress = history.address;
  lists.start(accountKey ? { kind: "playlist", id: lastOpened(openedAt.value) } : null);

  const account = signal<Account | null>(null);
  if (accountKey) {
    // The hearts and the follow buttons need both, wherever they show.
    playlists.open(LIKED_MUSIC);
    libraryPlaces.open("followed");
    edits.load();
    playlists.openList().then(() => playlists.readMissing());
    youtube.account().then(
      (found) => {
        account.value = found;
      },
      (error) => console.error("Music ReFrame could not read the account:", error),
    );
  }

  const right = new RightSide();
  const editing = new EditActions({
    edits,
    playlists,
    lists,
    right,
    messages,
    likeOf: (song) => likes.of(song),
    // A saved order stays, so what was heard lately does not count for it.
    shuffled: (entries) =>
      shuffled(
        entries.map(({ entryId, song }) => ({ ...song, entryId })),
        new Set(),
      ).map(({ entryId, ...song }) => ({ entryId, song })),
  });
  const openList = (place: Place) => {
    lists.open(place);
    if (accountKey) playlists.refreshList();
  };
  const sources = { playlist: playlists, album: albums, artist: artists };
  const songDetails = new SongDetails(youtube);
  const openSong = (song: Song, part?: SongPart) => {
    if (part) settings.songPart.value = part;
    songDetails.remember(song);
    right.open({ kind: "song", id: song.videoId });
  };
  /** The id of the opened song; null while something else is open. */
  const openedSongId = computed(() => {
    const detail = right.current.value?.detail;
    return detail?.kind === "song" ? detail.id : null;
  });
  effect(() => {
    const id = openedSongId.value;
    const part = settings.songPart.value;
    if (id) untracked(() => songDetails.open(id, part));
  });
  // Nothing goes on showing a playlist that is deleted, and the next start does not open it.
  const leavePlaylists = (deleted: ReadonlySet<string>, place: Place | undefined, detail: Detail | undefined) => {
    const opened = Object.entries(openedAt.value);
    const others = opened.filter(([id]) => !deleted.has(id));
    if (others.length < opened.length) keepOpenedAt(Object.fromEntries(others));
    const isGone = (place?.kind === "playlist" || place?.kind === "duplicates") && deleted.has(place.id);
    if (isGone) lists.replace({ kind: "playlist", id: lastOpened(openedAt.value) });
    if (detail?.kind === "playlist" && deleted.has(detail.id)) right.back();
  };
  effect(() => {
    const deleted = edits.deletedPlaylists.value;
    // The way back can lead to such a playlist, so each opened list and detail is looked at.
    const place = lists.view.value?.place;
    const detail = right.current.value?.detail;
    if (deleted.size) untracked(() => leavePlaylists(deleted, place, detail));
  });
  // Opened details of the playing song go along with the music.
  let playingId: string | undefined;
  effect(() => {
    const song = player.song.value;
    const lastId = playingId;
    playingId = song?.videoId;
    if (!song || !lastId || song.videoId === lastId || openedSongId.peek() !== lastId) return;
    songDetails.remember(song);
    right.replace({ kind: "song", id: song.videoId });
  });
  const openDetail = (detail: DetailExceptSong) => {
    right.open(detail);
    if (detail.kind === "search") search.open(detail.id, null);
    else if (detail.kind === "mood") recommendations.openMood(detail.id);
    else if (detail.kind === "history") edits.load();
    else sources[detail.kind].open(detail.id);
  };
  const openAlbum: App["openAlbum"] = ({ id, playlistId }) => {
    right.open({ kind: "album", id });
    albums.open(id, playlistId);
  };
  const openSearchOf = (address: string) => {
    const typed = searchOf(address);
    if (typed) openDetail({ kind: "search", id: typed });
  };

  const playSongs: App["playSongs"] = (songs, index, title, place) =>
    player.playFrom(songs, index, { title, place: place ?? null });
  const openFound = (found: Found) => {
    if ("song" in found) playSongs([found.song], 0, found.song.title);
    else if (found.kind === "album") openAlbum(found.album);
    else if (found.kind === "artist") openDetail({ kind: "artist", id: found.item.id });
    else openList({ kind: "playlist", id: found.item.id });
  };
  const ownPlaylists = (typed: string) =>
    (playlists.list.value ?? []).filter(({ title }) => matchesWords(typed, title));
  const searchField = new SearchField({
    suggest: (typed) => search.suggestions(typed),
    ownPlaylists,
    search: (typed) => openDetail({ kind: "search", id: typed }),
    choose: (suggestion) => {
      if (suggestion.kind === "result") openFound(suggestion.found);
      else openList({ kind: "playlist", id: suggestion.playlist.id });
    },
  });

  const presence = computed(() => {
    const view = lists.songView.value;
    const entries = view?.place.kind === "playlist" ? view.content.value.playlist?.entries : null;
    return entries ? presenceIn(entries.map(({ song }) => song)) : () => null;
  });
  const editableView = computed(() => {
    const view = lists.songView.value;
    return view?.place.kind === "playlist" && editing.isEditable(view.place.id) ? view : null;
  });

  /**
   * Plays the songs of a list that are there, and brings the others in once they have arrived. "shuffled" starts with
   * any song, and so does no index while shuffle is on.
   */
  const play = async (place: SongPlace, list: SongList, songs: () => Song[], from: number | "shuffled" | undefined) => {
    const { playlist, isComplete } = list.content.value;
    if (!playlist) return;
    const title = place.kind === "library" ? texts.librarySources[place.id] : playlist.title;
    const source = { title, place };
    const isMixed = from === "shuffled" || (from === undefined && player.isShuffled.value);
    if (isMixed) await player.playShuffled(songs(), source, !isComplete);
    else await player.playFrom(songs(), from ?? 0, source, !isComplete);
    if (isComplete) return;
    // Waits for the reading that is under way; reading the list again would ask for its first songs twice.
    await list.open();
    await player.extend(songs(), source);
  };

  const playRows = async (view: ListView, from: number | "shuffled" | undefined) => {
    const rows = view.keepArrangement();
    await play(view.place, view.list, () => rows().map(({ entry }) => entry.song), from);
  };
  const playList = async (place: MusicPlace, from: number | "shuffled" | undefined) => {
    const list = songLists.of(place);
    const isStillWanted = player.claimStart();
    await list.openStart();
    if (!isStillWanted()) return;
    if (!list.content.value.playlist) return messages.say(texts.songsUnread);
    await play(place, list, () => list.content.value.playlist?.entries.map(({ song }) => song) ?? [], from);
  };

  /** The list the page itself shows; at the start both show the place of the address. */
  let pagePlace = placeOf(startAddress);
  openSearchOf(startAddress);

  return {
    settings,
    isSignedIn: accountKey !== null,
    playlists,
    albums,
    artists,
    newReleases,
    recommendations,
    search,
    songDetails,
    searchField,
    player,
    queueActions,
    reactions,
    edits,
    editing,
    files: new PlaylistFiles({ playlists, messages, saveFile }),
    dragging: new Dragging(),
    lists,
    right,
    menu: new Menu(),
    messages,
    dialog: signal(null),
    account,
    orderedPlaylists: computed(() => {
      const use = {
        order: settings.playlistOrder.value,
        pinned: settings.pinnedPlaylists.value,
        openedAt: openedAt.value,
      };
      return playlists.list.value && orderPlaylists(playlists.list.value, use);
    }),
    presence,
    editableView,
    ownRowsOf: (view, entries) => (editableView.value === view ? { playlistId: view.place.id, entries } : null),
    songsOf: (place) => songLists.songsOf(place),
    areAllLiked: (songs) => songs.every((song) => likes.of(song) === "like"),
    async createPlaylist(title) {
      const view = lists.view.value;
      const id = await editing.create(title);
      if (id && lists.view.value === view) openList({ kind: "playlist", id });
    },
    removeRows(rows) {
      const view = editableView.value;
      if (view?.place.id === rows.playlistId) view.leave(rows.entries);
      editing.remove(rows);
    },
    findOwn(typed) {
      const known = (playlists.list.value ?? []).flatMap(({ id }) => playlists.playlist(id).value.playlist ?? []);
      return { playlists: ownPlaylists(typed), songs: findOwnSongs(typed, known) };
    },
    openFound,
    async followAddress() {
      followPage();
      await translateAddress(history, youtube);
      const { address } = history;
      pagePlace = placeOf(address);
      lists.start(null);
      openSearchOf(address);
      if (!accountKey) return;
      // Likes, followed artists and playlists can have changed on the normal page.
      playlists.read(LIKED_MUSIC);
      libraryPlaces.read("followed");
      const view = lists.view.value;
      if (view instanceof LibraryView) view.read();
      else if (view instanceof DuplicatesView) view.readAgain();
      else if (view?.place.kind === "library") playlists.read(browseIdOf(view.place));
      else if (view?.place.kind === "playlist") playlists.read(view.place.id);
      const detail = right.current.value?.detail;
      if (detail?.kind === "playlist") playlists.read(detail.id);
      playlists.readList().then(() => playlists.readMissing());
    },
    async followHistory() {
      await translateAddress(history, youtube);
      lists.followHistory();
    },
    openList,
    openDetail,
    openAlbum,
    openSong,
    playView: (view, index) => playRows(view, index),
    shuffleView: (view) => playRows(view, "shuffled"),
    playPlace: (place, index) => playList(place, index),
    shufflePlace: (place) => playList(place, "shuffled"),
    playSongs,
    placeVideo,
    showNormalPage() {
      const place = lists.view.value?.place;
      if (place && !(pagePlace && isSamePlace(place, pagePlace)))
        link.call("openInPage", { browseId: browseIdOf(place) });
      pagePlace = null;
      link.call("showPageBar", null);
      surroundings.showNormalPage();
    },
    showPageSettings() {
      link.call("openPageSettings", null);
    },
  };
}

/** The playlist opened last, or Liked Music, which every account has. */
function lastOpened(openedAt: Record<string, number>): string {
  const [last] = Object.entries(openedAt).toSorted(([, a], [, b]) => b - a);
  return last?.[0] ?? LIKED_MUSIC;
}

const AppContext = createContext<App | null>(null);
export const AppProvider = AppContext.Provider;

export function useApp(): App {
  const app = useContext(AppContext);
  if (!app) throw new Error("a view is drawn outside the app");
  return app;
}
