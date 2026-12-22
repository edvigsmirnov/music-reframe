import { computed, type ReadonlySignal, type Signal, signal } from "@preact/signals";
import { createContext } from "preact";
import { useContext } from "preact/hooks";
import { Albums } from "../library/albums.ts";
import { Artists } from "../library/artists.ts";
import { LibraryPlaces } from "../library/library-places.ts";
import { Playlists } from "../library/playlists.ts";
import { Search } from "../library/search.ts";
import { type SongList, SongLists } from "../library/song-lists.ts";
import { YouTubeMusic } from "../library/youtube-music.ts";
import type { PageLink } from "../page-link.ts";
import { Player } from "../player/player.ts";
import { findOwnSongs, matchesWords, type OwnSong } from "../rules/matching.ts";
import {
  browseIdOf,
  isSamePlace,
  listsSongs,
  type MusicPlace,
  type Place,
  placeOf,
  type SongPlace,
  searchOf,
} from "../rules/places.ts";
import { orderPlaylists } from "../rules/playlist-order.ts";
import { type Presence, presenceIn } from "../rules/same-song.ts";
import type { RecordStore } from "../storage/storage.ts";
import { texts } from "../texts/en.ts";
import type { Account, Found, PlaylistInfo, Song } from "../youtube/types.ts";
import { LibraryView } from "./library-view.ts";
import { ListView } from "./list-view.ts";
import { Menu } from "./menu.ts";
import { Messages } from "./messages.ts";
import { type BrowserHistory, OpenLists } from "./open-lists.ts";
import { translateAddress } from "./page-address.ts";
import { type Detail, RightSide } from "./right-side.ts";
import { SearchField } from "./search-field.ts";
import type { Settings } from "./settings.ts";

const SIGNED_OUT_KEY = "signed-out";

/** What the interface needs from the place it runs in. */
export type Surroundings = {
  link: PageLink;
  store: RecordStore;
  settings: Settings;
  history: BrowserHistory;
  placeVideo(box: DOMRect | null): void;
  /** Hides our screen, so the page below shows. */
  showNormalPage(): void;
};

export type Dialog = "settings" | "keys";

export type App = {
  readonly settings: Settings;
  readonly isSignedIn: boolean;
  readonly playlists: Playlists;
  readonly albums: Albums;
  readonly artists: Artists;
  readonly search: Search;
  readonly searchField: SearchField;
  readonly player: Player;
  readonly lists: OpenLists;
  readonly right: RightSide;
  readonly menu: Menu;
  readonly messages: Messages;
  readonly dialog: Signal<Dialog | null>;
  /** Null until it is known, and when nobody is signed in. */
  readonly account: ReadonlySignal<Account | null>;
  /** The playlists in the chosen order, pinned ones first; null until the first ones are known. */
  readonly orderedPlaylists: ReadonlySignal<PlaylistInfo[] | null>;
  /** Whether the open playlist has a song; no other list is compared with. */
  readonly presence: ReadonlySignal<(song: Song) => Presence>;
  /** What the user's own playlists hold of the typed words. */
  findOwn(typed: string): { playlists: PlaylistInfo[]; songs: OwnSong[] };
  /** Opens an artist or an album on the right, a playlist in the middle, and plays a song or a video. */
  openFound(found: Found): void;
  /** Takes over the place of the browser's address, after a visit to the normal page. */
  followAddress(): Promise<void>;
  /** Shows the list of the entry the browser moved to in its history. */
  followHistory(): Promise<void>;
  /** Shows a place in the middle. */
  openList(place: Place): void;
  /** Shows something in the right column, beside the open list. */
  openDetail(detail: Detail): void;
  /** Plays the open list in the order on screen, from the row at `index`. */
  playView(view: ListView, index: number): void;
  /** Plays a list as it is, whether it is open or not. */
  playPlace(place: MusicPlace, index?: number): Promise<void>;
  /** Plays songs that are all there; those after the one at `index` follow. */
  playSongs(songs: Song[], index: number, title: string, place?: Place): Promise<void>;
  /** Shows YouTube Music's own page at the open list. The music goes on. */
  showNormalPage(): void;
  /** Shows YouTube Music's own settings, which open only in its own page. */
  showPageSettings(): void;
  /** Tells where YouTube's video belongs on screen; null hides it. */
  placeVideo(box: DOMRect | null): void;
};

export async function createApp(surroundings: Surroundings): Promise<App> {
  const { link, store, settings, history, placeVideo } = surroundings;
  const accountKey = await link.call("accountKey", null);
  const youtube = new YouTubeMusic(link);
  const playlists = new Playlists(youtube, store, accountKey ?? SIGNED_OUT_KEY);
  const albums = new Albums(youtube, store, accountKey ?? SIGNED_OUT_KEY);

  const artists = new Artists(youtube, store, accountKey ?? SIGNED_OUT_KEY);

  const search = new Search(youtube);

  const player = new Player(link);
  link.listen((event) => player.hear(event));

  const libraryPlaces = new LibraryPlaces(youtube, store, accountKey ?? SIGNED_OUT_KEY);
  const songLists = new SongLists(playlists, albums, artists);
  const makeView = (place: Place) => {
    if (!listsSongs(place)) {
      libraryPlaces.open(place.id);
      return new LibraryView(place, libraryPlaces.section(place.id), () => libraryPlaces.read(place.id));
    }
    const list = songLists.of(place);
    list.open().then(() => {
      // An address that leads to no playlist must not open again at the next start.
      if (place.kind !== "playlist" || !list.content.value.playlist) return;
      settings.playlistOpenedAt.value = { ...settings.playlistOpenedAt.value, [place.id]: Date.now() };
    });
    return new ListView(place, list, albums);
  };
  const lists = new OpenLists(history, makeView);
  await translateAddress(history, youtube);
  const startAddress = history.address;
  lists.start(accountKey ? { kind: "playlist", id: lastOpened(settings) } : null);

  const account = signal<Account | null>(null);
  if (accountKey) {
    playlists.openList().then(() => playlists.readMissing());
    youtube.account().then(
      (found) => {
        account.value = found;
      },
      (error) => console.error("Music ReFrame could not read the account:", error),
    );
  }

  const right = new RightSide();
  const openList = (place: Place) => {
    lists.open(place);
    if (accountKey) playlists.refreshList();
  };
  const sources = { playlist: playlists, album: albums, artist: artists };
  const openDetail = (detail: Detail) => {
    right.open(detail);
    if (detail.kind === "search") search.open(detail.id, null);
    else sources[detail.kind].open(detail.id);
  };
  const openSearchOf = (address: string) => {
    const typed = searchOf(address);
    if (typed) openDetail({ kind: "search", id: typed });
  };

  const playSongs: App["playSongs"] = (songs, index, title, place) =>
    player.playFrom(songs, index, { title, place: place ?? null });
  const openFound = (found: Found) => {
    if ("song" in found) playSongs([found.song], 0, found.song.title);
    else if (found.kind === "album") openDetail({ kind: "album", id: found.album.id });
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

  /** Plays the songs of a list that are there, and puts the others behind them once they have arrived. */
  const play = async (place: SongPlace, list: SongList, songs: () => Song[], index: number) => {
    const { playlist, isComplete } = list.content.value;
    if (!playlist) return;
    const title = place.kind === "library" ? texts.librarySources[place.id] : playlist.title;
    const source = { title, place };
    await player.playFrom(songs(), index, source);
    if (isComplete) return;
    // Waits for the reading that is under way; reading the list again would ask for its first songs twice.
    await list.open();
    await player.extend(songs(), source);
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
    search,
    searchField,
    player,
    lists,
    right,
    menu: new Menu(),
    messages: new Messages(),
    dialog: signal(null),
    account,
    orderedPlaylists: computed(() => {
      const use = {
        order: settings.playlistOrder.value,
        pinned: settings.pinnedPlaylists.value,
        openedAt: settings.playlistOpenedAt.value,
      };
      return playlists.list.value && orderPlaylists(playlists.list.value, use);
    }),
    presence,
    findOwn(typed) {
      const known = (playlists.list.value ?? []).flatMap(({ id }) => playlists.playlist(id).value.playlist ?? []);
      return { playlists: ownPlaylists(typed), songs: findOwnSongs(typed, known) };
    },
    openFound,
    async followAddress() {
      await translateAddress(history, youtube);
      const { address } = history;
      pagePlace = placeOf(address);
      lists.start(null);
      openSearchOf(address);
    },
    async followHistory() {
      await translateAddress(history, youtube);
      lists.followHistory();
    },
    openList,
    openDetail,
    async playView(view, index) {
      const rows = view.keepArrangement();
      await play(view.place, view.list, () => rows().map(({ entry }) => entry.song), index);
    },
    async playPlace(place, index = 0) {
      const list = songLists.of(place);
      await list.openStart();
      await play(place, list, () => list.content.value.playlist?.entries.map(({ song }) => song) ?? [], index);
    },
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
      link.call("showPageBar", null);
      surroundings.showNormalPage();
      link.call("openPageSettings", null);
    },
  };
}

/** The playlist opened last, or Liked Music, which every account has. */
function lastOpened(settings: Settings): string {
  const opened = Object.entries(settings.playlistOpenedAt.value).toSorted(([, a], [, b]) => b - a);
  return opened[0]?.[0] ?? "LM";
}

const AppContext = createContext<App | null>(null);
export const AppProvider = AppContext.Provider;

export function useApp(): App {
  const app = useContext(AppContext);
  if (!app) throw new Error("a view is drawn outside the app");
  return app;
}
