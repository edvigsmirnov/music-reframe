import { useSignal } from "@preact/signals";
import { matches } from "../rules/matching.ts";
import { isSamePlace, type MusicPlace } from "../rules/places.ts";
import { PLAYLIST_ORDERS } from "../rules/playlist-order.ts";
import { useApp } from "../state/app.ts";
import { texts } from "../texts/en.ts";
import type { PlaylistInfo } from "../youtube/types.ts";
import { Cut, IconButton } from "./common.tsx";
import { Icon } from "./icon.tsx";
import { useMenus } from "./menus.ts";
import { Resizer } from "./resizer.tsx";
import { VideoTile } from "./video-tile.tsx";

export function Sidebar() {
  const { settings, isSignedIn } = useApp();
  return (
    <nav class="sidebar" aria-label={texts.library}>
      {isSignedIn && <LibraryButton />}
      {isSignedIn && <PlaylistList />}
      <VideoTile />
      <Resizer side="left" width={settings.sidebarWidthPx} />
    </nav>
  );
}

/** Leads to the songs, albums and artists of the library and to the history. */
function LibraryButton() {
  const { lists, player, openList } = useApp();
  const isOpen = lists.view.value?.place.kind === "library";
  return (
    <div class="places">
      <button
        type="button"
        class={`playlist ${isOpen ? "open" : ""}`}
        aria-current={isOpen}
        onClick={() => openList({ kind: "library", id: "songs" })}
      >
        <Cut text={texts.library} kind="title" />
        {player.queue.value?.source?.place?.kind === "library" && <PlayingSign />}
      </button>
    </div>
  );
}

const PlayingSign = () => (
  <span class="playing" role="img" aria-label={texts.playing}>
    <Icon name="play" />
  </span>
);

function PlaylistList() {
  const { settings, menu, orderedPlaylists, playlists } = useApp();
  const typed = useSignal("");
  const chooseOrder = (event: MouseEvent) =>
    menu.open(event, [
      { heading: texts.playlistOrderHeading },
      ...PLAYLIST_ORDERS.map((order) => ({
        label: texts.playlistOrders[order],
        isChosen: order === settings.playlistOrder.value,
        run: () => {
          settings.playlistOrder.value = order;
        },
      })),
    ]);
  const found = orderedPlaylists.value?.filter(({ title }) => matches(typed.value, title));
  return (
    <>
      <div class="side-head">
        <input
          type="search"
          placeholder={texts.filter}
          aria-label={texts.filterPlaylists}
          value={typed.value}
          onInput={(event) => {
            typed.value = event.currentTarget.value;
          }}
        />
        <IconButton icon="order" label={texts.playlistOrder} onClick={chooseOrder} />
      </div>
      <div class="playlists">
        {found?.map((playlist) => (
          <PlaylistRow key={playlist.id} playlist={playlist} />
        ))}
        {!found && !playlists.listProblem.value && <p class="side-note">{texts.loading}…</p>}
        {!found && playlists.listProblem.value && (
          <p class="side-note">
            {texts.playlistsUnreadable}{" "}
            <button type="button" class="pill" onClick={() => playlists.readList()}>
              {texts.tryAgain}
            </button>
          </p>
        )}
        {found?.length === 0 && typed.value && <p class="side-note">{texts.noMatch(typed.value)}</p>}
      </div>
    </>
  );
}

function PlaylistRow({ playlist: { id, title, songCount } }: { playlist: PlaylistInfo }) {
  const { lists, right, player, openList, playPlace } = useApp();
  const { openPlaceMenu } = useMenus();
  const place: MusicPlace = { kind: "playlist", id };
  const isOpen = lists.isOpen(place);
  const playingPlace = player.queue.value?.source?.place;
  const isPlaying = Boolean(playingPlace && isSamePlace(playingPlace, place));
  return (
    <button
      type="button"
      class={`playlist ${isOpen ? "open" : ""} ${right.isOpen({ kind: "playlist", id }) ? "on-right" : ""}`}
      aria-current={isOpen}
      onClick={() => openList(place)}
      onDblClick={() => playPlace(place)}
      onContextMenu={(event) => openPlaceMenu(event, place, title)}
    >
      <Cut text={title} kind="title" />
      {isPlaying && <PlayingSign />}
      <Count id={id} listed={songCount} />
    </button>
  );
}

/** The songs read are counted where they are known, since the library list tells no count for Liked Music. */
function Count({ id, listed }: { id: string; listed: number | null }) {
  const { playlist, isComplete } = useApp().playlists.playlist(id).value;
  const count = isComplete && playlist ? playlist.entries.length : listed;
  return count === null ? null : <span class="count">{count}</span>;
}
