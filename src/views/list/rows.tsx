import { untracked, useComputed, useSignalEffect } from "@preact/signals";
import { useRef } from "preact/hooks";
import { clock } from "../../rules/clock.ts";
import type { NumberedEntry } from "../../rules/sorting.ts";
import { useApp } from "../../state/app.ts";
import type { ListView } from "../../state/list-view.ts";
import { texts } from "../../texts/texts.ts";
import { Cover, Cut, IconButton } from "../common.tsx";
import { Icon } from "../icon.tsx";
import { AlbumLink, ArtistLinks, CutLinks, isOnControl, namesOf } from "../links.tsx";
import { useMenus } from "../menus.ts";
import { HeartButton } from "../reaction-buttons.tsx";
import { dropMark, useSongDrop } from "../song-drop.ts";
import { readRange, useVisibleRows } from "../visible-rows.ts";

/** Years are asked for once scrolling rests, not for every row that flies by. */
const YEARS_WAIT_MS = 150;

/** The songs of a list. Only the rows in view are built. */
export function Rows({ view, isLarge }: { view: ListView; isLarge: boolean }) {
  const { albums, playView, edits, editableView, dragging } = useApp();
  const openRowMenu = useRowMenu(view);
  const saving = useComputed(() => edits.savingRows(view.place.id)).value;
  // A place between rows means nothing while the rows stand in another order or some of them are hidden.
  const hasOwnOrder = !view.sort.value && !view.filter.value.trim();
  const songDrop = useSongDrop("list", view.place.id, editableView.value === view && hasOwnOrder);
  const dropPlace = useComputed(() => {
    const target = dragging.playlistTarget.value;
    return target?.side === "list" ? target.place : null;
  }).value;
  const box = useRef<HTMLDivElement>(null);
  const space = useRef<HTMLDivElement>(null);
  const sizer = useRef<HTMLDivElement>(null);
  const { rowHeight, range } = useVisibleRows({
    box,
    space,
    sizer,
    count: () => view.rows.value.length,
    // The place is kept in rows, so the first row stays the first one when the text size changes.
    onRowHeight: (height) => {
      if (box.current) box.current.scrollTop = view.topRow * height;
    },
  });
  const [begin, end] = readRange(range.value);
  const built = view.rows.value.slice(begin, end);

  useSignalEffect(() => {
    const [from, to] = readRange(range.value);
    const ids = view.rows.value.slice(from, to).map(({ entry }) => entry.song.album?.id);
    const wait = setTimeout(() => albums.need(ids.filter((id) => typeof id === "string")), YEARS_WAIT_MS);
    return () => clearTimeout(wait);
  });

  // Only a moved mark scrolls: songs that arrive and the way back to a list leave the rows where they are.
  const lastFocusedId = useRef(view.focusedId.peek());
  useSignalEffect(() => {
    if (view.focusedId.value === lastFocusedId.current) return;
    lastFocusedId.current = view.focusedId.value;
    const index = untracked(() => view.focusedIndex());
    const height = rowHeight.peek();
    if (!box.current || index < 0) return;
    const top = index * height;
    if (top < box.current.scrollTop) box.current.scrollTop = top;
    else if (top + height > box.current.scrollTop + box.current.clientHeight)
      box.current.scrollTop = top + height - box.current.clientHeight;
  });

  const indexAt = (event: Event) => {
    const row = (event.target as Element).closest<HTMLElement>("[data-index]");
    return row ? Number(row.dataset.index) : -1;
  };

  /** For the menu key: it names the list, which has the focus as a whole, and means the marked row. */
  const openMarkedMenu = (event: MouseEvent) => {
    const index = view.focusedIndex();
    const row = box.current?.querySelector(`[data-index="${index}"]`);
    if (!row) return openRowMenu(event, index);
    event.preventDefault();
    const { left: clientX, bottom: clientY } = row.getBoundingClientRect();
    row.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX, clientY }));
  };

  return (
    <div
      class="rows"
      ref={box}
      tabIndex={0}
      role="grid"
      aria-label={texts.songList}
      aria-rowcount={view.rows.value.length}
      aria-activedescendant={view.focusedId.value === null ? undefined : `row-${view.focusedId.value}`}
      onScroll={(event) => {
        if (rowHeight.value) view.topRow = event.currentTarget.scrollTop / rowHeight.value;
      }}
      onClick={(event) =>
        view.select(indexAt(event), { extend: event.shiftKey, toggle: event.ctrlKey || event.metaKey })
      }
      onDblClick={(event) => {
        if (!isOnControl(event) && indexAt(event) >= 0) playView(view, indexAt(event));
      }}
      onContextMenu={(event) => {
        // Read at once: the event names no row any more when the menu is used.
        const index = indexAt(event);
        if (index >= 0) openRowMenu(event, index);
        // Without the right button it was a key.
        else if (event.button !== 2) openMarkedMenu(event);
      }}
      {...songDrop}
    >
      <div class="rows-space" ref={space} style={{ height: `${view.rows.value.length * rowHeight.value}px` }}>
        <div class="row-sizer" ref={sizer} />
        {built.map((row, offset) => (
          <Row
            // The marks of a row are worked out for its song, so another song under the same id needs a row of its own.
            key={`${row.entry.entryId} ${row.entry.song.videoId}`}
            row={row}
            index={begin + offset}
            top={(begin + offset) * rowHeight.value}
            view={view}
            isLarge={isLarge}
            isSaving={saving.has(row.entry.entryId)}
            mark={dropMark(dropPlace, begin + offset)}
          />
        ))}
      </div>
    </div>
  );
}

/** Opens the menu of a row: for all selected songs when it is one of them, else for its own. */
function useRowMenu(view: ListView) {
  const { playView, ownRowsOf } = useApp();
  const { openSongMenu, openSongsMenu } = useMenus();
  return (event: MouseEvent, index: number) => {
    const entry = view.rows.value[index]?.entry;
    if (!entry) return;
    const entries = view.entriesWith(entry);
    const own = ownRowsOf(view, entries);
    if (entries.length === 1) return openSongMenu(event, entry.song, () => playView(view, index), { own });
    const songs = entries.map(({ song }) => song);
    openSongsMenu(event, songs, own);
  };
}

type RowProps = {
  row: NumberedEntry;
  index: number;
  top: number;
  view: ListView;
  isLarge: boolean;
  /** Whether a change of this row still waits for YouTube Music. */
  isSaving: boolean;
  /** The class that draws the line where a drop goes. */
  mark: string;
};

function Row({ row, index, top, view, isLarge, isSaving, mark }: RowProps) {
  const { player, playView, queueActions, dragging, menu, isSignedIn, ownRowsOf } = useApp();
  const openRowMenu = useRowMenu(view);
  const { entryId, song } = row.entry;
  const isSelected = useComputed(() => view.selected.value.has(entryId)).value;
  const isFocused = useComputed(() => view.focusedId.value === entryId).value;
  const isPlaying = useComputed(() => player.song.value?.videoId === song.videoId).value;
  const state = [
    isPlaying && "current",
    isSelected && "selected",
    isFocused && "focused",
    !song.isAvailable && "not-available",
    isSaving && "saving",
    mark,
  ];
  const startDrag = (event: DragEvent) => {
    const entries = view.entriesWith(row.entry);
    const from = ownRowsOf(view, entries);
    dragging.start(event, { songs: entries.map((entry) => entry.song), queuePlace: null, from });
  };
  const artist = (
    <CutLinks title={namesOf(song.artists)} look="artist">
      <ArtistLinks artists={song.artists} />
    </CutLinks>
  );
  return (
    <div
      id={`row-${entryId}`}
      class={`row ${state.filter(Boolean).join(" ")}`}
      role="row"
      aria-rowindex={index + 1}
      aria-selected={isSelected}
      data-index={index}
      title={song.isAvailable ? undefined : texts.notAvailable}
      draggable
      onDragStart={startDrag}
      style={{ top: `${top}px` }}
    >
      <span class="number">
        <span class="number-text">{row.number}</span>
        <button
          type="button"
          class="play"
          tabIndex={-1}
          title={texts.playFromHere}
          aria-label={texts.playFromHere}
          onClick={(event) => {
            event.stopPropagation();
            playView(view, index);
          }}
        >
          <Icon name="play" />
        </button>
      </span>
      <span class="title">
        <Cover address={song.cover} />
        {isLarge ? (
          <span class="lines">
            <Cut text={song.title} />
            {artist}
          </span>
        ) : (
          <Cut text={song.title} />
        )}
        {song.isAvailable && (
          <span class="row-actions">
            <IconButton icon="playNext" label={texts.playNext} onClick={() => queueActions.add([song], "next")} />
            {isSignedIn && (
              <IconButton
                icon="addTo"
                label={texts.addToPlaylist}
                onClick={(event) => menu.pickPlaylist([song], { event })}
              />
            )}
            <IconButton icon="more" label={texts.more} onClick={(event) => openRowMenu(event, index)} />
          </span>
        )}
      </span>
      {!isLarge && artist}
      <CutLinks title={song.album?.name ?? ""} look="album">
        {song.album && <AlbumLink album={song.album} />}
      </CutLinks>
      <Year albumId={song.album?.id ?? null} />
      <HeartButton song={song} />
      <span class="time">{song.seconds === null ? "" : clock(song.seconds)}</span>
    </div>
  );
}

function Year({ albumId }: { albumId: string | null }) {
  const { albums } = useApp();
  return <span class="year">{albumId && albums.album(albumId).value.album?.year}</span>;
}
