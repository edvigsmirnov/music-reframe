import { useComputed } from "@preact/signals";
import type { ComponentChildren } from "preact";
import { clock } from "../rules/clock.ts";
import type { MusicPlace } from "../rules/places.ts";
import { useApp } from "../state/app.ts";
import type { OwnRows } from "../state/edit-actions.ts";
import { texts } from "../texts/texts.ts";
import type { Found, FoundPlace, Song } from "../youtube/types.ts";
import { Cover, Cut, IconButton } from "./common.tsx";
import { Icon } from "./icon.tsx";
import { ArtistLinks, isOnControl, namesOf } from "./links.tsx";
import { useMenus } from "./menus.ts";
import { FollowButton } from "./reaction-buttons.tsx";

/** Moves the focus along with a click, so the arrow keys go on from the clicked row. */
export const focusRow = (event: MouseEvent) => {
  if (!isOnControl(event)) (event.currentTarget as HTMLElement).focus();
};

type SongRowProps = {
  song: Song;
  play: () => void;
  /** Its place on an album or in a playlist. */
  track?: number;
  hasCover?: boolean;
  hasArtists?: boolean;
  /** A second line below the title. */
  note?: ComponentChildren;
  /** Marks a song the open playlist has; left out where every song is one of it. */
  isCompared?: boolean;
  /** Whether a change of this row still waits for YouTube Music. */
  isSaving?: boolean;
  /** Marks a song that was put here last. */
  isPlaced?: boolean;
  /** The row in a playlist the user can change, for moving and removing it. */
  own?: OwnRows | null;
  /** The place among the rows, for drops between them. */
  index?: number;
  /** The class that draws the line where a drop goes. */
  mark?: string;
  top?: number;
};

/** A song in a small row, as in the right column or in a block of the page Recommended. A double click plays it. */
export function SongRow({ song, play, isCompared = true, isSaving, isPlaced, top, ...shown }: SongRowProps) {
  const { track, hasCover, hasArtists, note, own = null, index, mark } = shown;
  const { player, presence, queueActions, dragging } = useApp();
  const { openSongMenu } = useMenus();
  const isPlaying = useComputed(() => player.song.value?.videoId === song.videoId).value;
  const songPresence = isCompared ? presence.value(song) : null;
  const title = hasArtists ? `${song.title} · ${namesOf(song.artists)}` : song.title;
  const state = [
    isPlaying && "current",
    !song.isAvailable && "not-available",
    isSaving && "saving",
    isPlaced && "placed",
    mark,
  ];
  return (
    <div
      class={`small-row ${state.filter(Boolean).join(" ")}`}
      tabIndex={-1}
      data-row="song"
      style={top === undefined ? undefined : { top: `${top}px` }}
      data-index={index}
      draggable={song.isAvailable || own !== null}
      onDragStart={(event) => dragging.start(event, { songs: [song], queuePlace: null, from: own })}
      onMouseDown={focusRow}
      onDblClick={(event) => !isOnControl(event) && play()}
      onContextMenu={(event) => openSongMenu(event, song, play, { own })}
    >
      {track !== undefined && <span class="track">{track}</span>}
      {hasCover && <Cover address={song.cover} />}
      <span class="main cut" title={title}>
        {song.title}
        {hasArtists && (
          <span class="by">
            <ArtistLinks artists={song.artists} />
          </span>
        )}
        {note && <div class="side cut">{note}</div>}
      </span>
      {songPresence === "here" && (
        <span class="here" role="img" title={texts.inOpenPlaylist} aria-label={texts.inOpenPlaylist}>
          <Icon name="check" />
        </span>
      )}
      {songPresence === "other version" && (
        <span class="other-version" title={texts.otherVersionHint}>
          {texts.otherVersion}
        </span>
      )}
      {isCompared && songPresence !== "here" && song.isAvailable && <AddButton song={song} />}
      <button
        type="button"
        class="hover-action"
        tabIndex={-1}
        title={texts.playNext}
        aria-label={texts.playNext}
        onClick={() => queueActions.add([song], "next")}
      >
        <Icon name="playNext" />
      </button>
      <PlayButton title={song.title} play={play} />
      <span class="side">{song.seconds !== null && clock(song.seconds)}</span>
    </div>
  );
}

/** Adds a song to the end of the open playlist; there is none for a list the user cannot change. */
function AddButton({ song }: { song: Song }) {
  const { editableView, editing } = useApp();
  const view = editableView.value;
  const title = view?.content.value.playlist?.title;
  if (!view || title === undefined) return null;
  return (
    <button
      type="button"
      class="hover-action"
      tabIndex={-1}
      title={texts.addToNamed(title)}
      aria-label={texts.addNamedTo(song.title, title)}
      onClick={() => editing.add([song], view.place.id)}
    >
      <Icon name="plus" />
    </button>
  );
}

export const PlayButton = ({ title, play }: { title: string; play: () => void }) => (
  <button
    type="button"
    class="hover-action"
    tabIndex={-1}
    title={texts.play}
    aria-label={texts.playNamed(title)}
    onClick={play}
  >
    <Icon name="play" />
  </button>
);

type PlaceRowProps = {
  place: MusicPlace;
  title: string;
  cover: string | null;
  facts: string;
  /** The playlist of an album, where the row knows it; the album opens sooner with it. */
  playlistId?: string | null;
  /** Stands before the cover, such as the button that unfolds a release. */
  before?: ComponentChildren;
  /** Stands at the end of the row, such as a date. */
  after?: ComponentChildren;
};

/**
 * What a click on a row opens can take the place of the row, and would then get the second click of a double click. This
 * keeps that click from it, and does what the row does on a double click.
 */
function takeDoubleClick(row: HTMLElement, play: () => void) {
  const screen = row.getRootNode();
  const end = () => {
    for (const name of ["click", "dblclick"]) screen.removeEventListener(name, take, true);
  };
  const take = (event: Event) => {
    const isNextFirstClick = event.type === "click" && (event as MouseEvent).detail < 2;
    if (isNextFirstClick || row.isConnected) return end();
    event.stopPropagation();
    event.preventDefault();
    if (event.type !== "dblclick") return;
    end();
    play();
  };
  for (const name of ["click", "dblclick"]) screen.addEventListener(name, take, true);
}

/** An album, an artist or a playlist. A click opens it, a double click plays it. */
export function PlaceRow({ place, title, cover, facts, playlistId = null, before, after }: PlaceRowProps) {
  const { openList, openAlbum, openDetail, playPlace, dragging } = useApp();
  const { openPlaceMenu } = useMenus();
  const open = () => {
    if (place.kind === "playlist") openList(place);
    else if (place.kind === "album") openAlbum({ id: place.id, playlistId });
    else openDetail(place);
  };
  return (
    <div
      class="small-row place-row"
      tabIndex={-1}
      data-row="place"
      role="link"
      draggable
      onDragStart={(event) => dragging.start(event, { songs: [], place, queuePlace: null }, title)}
      onMouseDown={focusRow}
      onClick={(event) => {
        if (isOnControl(event)) return;
        if (event.detail === 1) takeDoubleClick(event.currentTarget, () => playPlace(place));
        open();
      }}
      onDblClick={(event) => !isOnControl(event) && playPlace(place)}
      onContextMenu={(event) => openPlaceMenu(event, place, title)}
    >
      {before}
      <Cover address={cover} isRound={place.kind === "artist"} />
      <span class="main cut">
        <Cut text={title} />
        <div class="side cut">{facts || "\u00a0"}</div>
      </span>
      {place.kind === "artist" && <FollowButton key={place.id} id={place.id} name={title} />}
      <PlayButton title={title} play={() => playPlace(place)} />
      {after}
    </div>
  );
}

/** An album, an artist or a playlist as YouTube Music lists it. */
export function FoundPlaceRow({ found }: { found: FoundPlace }) {
  if (found.kind === "album") {
    const { id, title, cover, kind, artists, year, playlistId } = found.album;
    const facts = [kind ?? texts.kinds.album, namesOf(artists), year].filter(Boolean).join(" · ");
    return <PlaceRow place={{ kind: "album", id }} title={title} cover={cover} facts={facts} playlistId={playlistId} />;
  }
  const { id, name, cover, facts } = found.item;
  return <PlaceRow place={{ kind: found.kind, id }} title={name} cover={cover} facts={facts} />;
}

export const idOfPlace = (found: FoundPlace) => (found.kind === "album" ? found.album.id : found.item.id);

type FoundRowsProps = {
  /** Names the songs in the queue. */
  source: string;
  found: Found[];
  /** For narrow rows: the artists of a song stand below its title. */
  hasArtistsBelow?: boolean;
};

/** Mixed rows. A song plays with the songs of the same rows after it. */
export function FoundRows({ source, found, hasArtistsBelow = false }: FoundRowsProps) {
  const { playSongs } = useApp();
  const songs = found.flatMap((each) => ("song" in each ? [each.song] : []));
  return found.map((each) => {
    if (!("song" in each)) return <FoundPlaceRow key={idOfPlace(each)} found={each} />;
    const { song, facts, kind } = each;
    const artistsBelow = hasArtistsBelow && <ArtistLinks artists={song.artists} />;
    return (
      <SongRow
        key={`${kind} ${song.videoId}`}
        song={song}
        hasCover
        hasArtists={kind === "song" && !hasArtistsBelow}
        note={kind === "video" ? facts : artistsBelow}
        play={() => playSongs(songs, songs.indexOf(song), source)}
      />
    );
  });
}

type CardProps = { title: string; cover: string | null; facts: ComponentChildren; isRound?: boolean };

/** The head of an opened album, artist or playlist. */
export const Card = ({ title, cover, facts, isRound }: CardProps) => (
  <div class="card">
    <Cover address={cover} isRound={isRound} />
    <div class="card-names">
      <h2 title={title}>{title}</h2>
      <div class="muted">{facts}</div>
    </div>
  </div>
);

type PlaceActionsProps = {
  place: MusicPlace;
  title: string;
  isEmpty?: boolean;
  /** Stands before the menu. */
  children?: ComponentChildren;
};

/** Play, shuffle and the menu, below the head of an opened album, artist or playlist. */
export function PlaceActions({ place, title, isEmpty, children }: PlaceActionsProps) {
  const { playPlace, shufflePlace, queueActions } = useApp();
  const { openPlaceMenu } = useMenus();
  return (
    <div class="actions">
      <button type="button" class="pill main" disabled={isEmpty} onClick={() => playPlace(place)}>
        <Icon name="play" />
        {texts.play}
      </button>
      <button type="button" class="pill" disabled={isEmpty} onClick={() => shufflePlace(place)}>
        {texts.shuffle}
      </button>
      {place.kind === "artist" && (
        <button type="button" class="pill" onClick={() => queueActions.startRadio(place, title)}>
          {texts.radio}
        </button>
      )}
      {place.kind === "artist" && <FollowButton key={place.id} id={place.id} name={title} />}
      {children}
      <IconButton
        icon="more"
        label={texts.menuOf(place.kind)}
        onClick={(event) => openPlaceMenu(event, place, title)}
      />
    </div>
  );
}
