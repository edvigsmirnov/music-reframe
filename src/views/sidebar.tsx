import { useComputed, useSignal } from "@preact/signals";
import type { ComponentChildren } from "preact";
import { matches } from "../rules/matching.ts";
import { isSamePlace, type MusicPlace, type Place } from "../rules/places.ts";
import { PLAYLIST_ORDERS } from "../rules/playlist-order.ts";
import { useApp } from "../state/app.ts";
import { texts } from "../texts/en.ts";
import type { PlaylistInfo } from "../youtube/types.ts";
import { Cut, IconButton } from "./common.tsx";
import { Icon } from "./icon.tsx";
import { useMenus } from "./menus.ts";
import { Resizer } from "./resizer.tsx";
import { useSongDrop } from "./song-drop.ts";
import { VideoTile } from "./video-tile.tsx";

export function Sidebar() {
  const { settings, isSignedIn } = useApp();
  return (
    <nav class="sidebar" aria-label={texts.library}>
      {isSignedIn && <Places />}
      {isSignedIn && <PlaylistList />}
      <VideoTile />
      <Resizer side="left" width={settings.sidebarWidthPx} />
    </nav>
  );
}

const RECOMMENDED = { kind: "page", id: "recommended" } as const;
const RELEASES = { kind: "page", id: "releases" } as const;

/** Leads to the pages, and to the songs, albums and artists of the library. */
function Places() {
  const { lists, player, newReleases } = useApp();
  const isLibraryOpen = lists.view.value?.place.kind === "library";
  const newCount = newReleases.unseen.value.length;
  return (
    <div class="places">
      <PlaceButton place={RECOMMENDED} title={texts.pages.recommended} isOpen={lists.isOpen(RECOMMENDED)} />
      <PlaceButton place={RELEASES} title={texts.pages.releases} isOpen={lists.isOpen(RELEASES)}>
        {newCount > 0 && (
          <span class="new" title={texts.newReleaseCount(newCount)}>
            {newCount}
          </span>
        )}
      </PlaceButton>
      <PlaceButton place={{ kind: "library", id: "songs" }} title={texts.library} isOpen={isLibraryOpen}>
        {player.queue.value?.source?.place?.kind === "library" && <PlayingSign />}
      </PlaceButton>
    </div>
  );
}

type PlaceButtonProps = { place: Place; title: string; isOpen: boolean; children?: ComponentChildren };

function PlaceButton({ place, title, isOpen, children }: PlaceButtonProps) {
  const { openList } = useApp();
  return (
    <button
      type="button"
      class={`playlist ${isOpen ? "open" : ""}`}
      aria-current={isOpen}
      onClick={() => openList(place)}
    >
      <Cut text={title} kind="title" />
      {children}
    </button>
  );
}

const PlayingSign = () => (
  <span class="playing" role="img" aria-label={texts.playing}>
    <Icon name="play" />
  </span>
);

function PlaylistList() {
  const { settings, menu, orderedPlaylists, playlists, createPlaylist } = useApp();
  const typed = useSignal("");
  const newPlaylist = {
    heading: texts.newPlaylistName,
    value: "",
    confirmLabel: texts.createPlaylist,
    confirm: createPlaylist,
  };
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
        <IconButton icon="plus" label={texts.newPlaylist} onClick={(event) => menu.askName(newPlaylist, event)} />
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
  const { lists, right, player, openList, playPlace, dragging, editing } = useApp();
  const { openPlaceMenu } = useMenus();
  const isTarget = useComputed(() => {
    const target = dragging.playlistTarget.value;
    return target?.side === "sidebar" && target.playlistId === id;
  }).value;
  // While songs are dragged, a tick shows where they all are already.
  const hasAllDragged = useComputed(() => {
    const dragged = dragging.songs.value;
    return dragged !== null && editing.hasAll(id, dragged.songs);
  }).value;
  const place: MusicPlace = { kind: "playlist", id };
  const isOpen = lists.isOpen(place);
  const playingPlace = player.queue.value?.source?.place;
  const isPlaying = Boolean(playingPlace && isSamePlace(playingPlace, place));
  const isOnRight = right.isOpen({ kind: "playlist", id });
  return (
    <button
      type="button"
      class={`playlist ${isOpen ? "open" : ""} ${isOnRight ? "on-right" : ""} ${isTarget ? "drop" : ""}`}
      aria-current={isOpen}
      {...useSongDrop("sidebar", id, editing.isEditable(id))}
      onClick={() => openList(place)}
      onDblClick={() => playPlace(place)}
      onContextMenu={(event) => openPlaceMenu(event, place, title)}
    >
      <Cut text={title} kind="title" />
      {isPlaying && <PlayingSign />}
      {hasAllDragged && (
        <span class="has-dragged" role="img" title={texts.hasAllDragged} aria-label={texts.hasAllDragged}>
          <Icon name="check" />
        </span>
      )}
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
