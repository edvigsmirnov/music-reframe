import { computed, type ReadonlySignal, type Signal, signal } from "@preact/signals";
import { createContext } from "preact";
import { useContext } from "preact/hooks";
import { Albums } from "../library/albums.ts";
import { Playlists } from "../library/playlists.ts";
import { YouTubeMusic } from "../library/youtube-music.ts";
import type { PageLink } from "../page-link.ts";
import { Player } from "../player/player.ts";
import { isSamePlace, type Place, placeOf } from "../rules/places.ts";
import { orderPlaylists } from "../rules/playlist-order.ts";
import type { RecordStore } from "../storage/storage.ts";
import type { Account, PlaylistInfo, Song } from "../youtube/types.ts";
import { ListView } from "./list-view.ts";
import { Menu } from "./menu.ts";
import { Messages } from "./messages.ts";
import { type BrowserHistory, OpenLists } from "./open-lists.ts";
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
  readonly player: Player;
  readonly lists: OpenLists;
  readonly menu: Menu;
  readonly messages: Messages;
  readonly dialog: Signal<Dialog | null>;
  /** Null until it is known, and when nobody is signed in. */
  readonly account: ReadonlySignal<Account | null>;
  /** The playlists in the chosen order, pinned ones first; null until the first ones are known. */
  readonly orderedPlaylists: ReadonlySignal<PlaylistInfo[] | null>;
  /** In a narrow window the right column lies over the list and opens on demand. */
  readonly isRightShown: Signal<boolean>;
  openPlaylist(id: string): void;
  /** Plays the open list in the order on screen, from the row at `index`. */
  playView(view: ListView, index: number): void;
  playPlaylist(id: string): Promise<void>;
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

  const player = new Player(link);
  link.listen((event) => player.hear(event));

  const makeView = (place: Place) => {
    playlists.open(place.id).then(() => {
      // An address that leads to no playlist must not open again at the next start.
      if (!playlists.playlist(place.id).value.playlist) return;
      settings.playlistOpenedAt.value = { ...settings.playlistOpenedAt.value, [place.id]: Date.now() };
    });
    return new ListView(place, playlists.playlist(place.id), albums);
  };
  const lists = new OpenLists(history, makeView);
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

  /** Plays the songs of a playlist that are there, and puts the others behind them once they have arrived. */
  const play = async (id: string, songs: () => Song[], index: number) => {
    const { playlist, isComplete } = playlists.playlist(id).value;
    if (!playlist) return;
    const source = { title: playlist.title, playlistId: id };
    await player.playFrom(songs(), index, source);
    if (isComplete) return;
    await playlists.read(id);
    await player.extend(songs(), source);
  };

  /** The list the page itself shows; at the start both show the place of the address. */
  let pagePlace = placeOf(history.address);

  return {
    settings,
    isSignedIn: accountKey !== null,
    playlists,
    albums,
    player,
    lists,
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
    isRightShown: signal(false),
    openPlaylist(id) {
      lists.open({ kind: "playlist", id });
      if (accountKey) playlists.refreshList();
    },
    async playView(view, index) {
      const rows = view.keepArrangement();
      await play(view.place.id, () => rows().map(({ entry }) => entry.song), index);
    },
    async playPlaylist(id) {
      await playlists.openStart(id);
      await play(id, () => playlists.playlist(id).value.playlist?.entries.map(({ song }) => song) ?? [], 0);
    },
    placeVideo,
    showNormalPage() {
      const place = lists.view.value?.place;
      if (place && !(pagePlace && isSamePlace(place, pagePlace))) link.call("openInPage", { playlistId: place.id });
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
