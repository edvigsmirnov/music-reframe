import { untracked, useComputed, useSignal, useSignalEffect } from "@preact/signals";
import { useLayoutEffect, useRef } from "preact/hooks";
import { clock } from "../../rules/clock.ts";
import type { NumberedEntry } from "../../rules/sorting.ts";
import { useApp } from "../../state/app.ts";
import type { ListView } from "../../state/list-view.ts";
import { texts } from "../../texts/en.ts";
import { Cover, Cut } from "../common.tsx";
import { Icon } from "../icon.tsx";

/** Rows built above and below the visible ones, so a scroll step shows no gap. */
const ROWS_AROUND = 8;
/** Years are asked for once scrolling rests, not for every row that flies by. */
const YEARS_WAIT_MS = 150;

const artistNames = ({ entry }: NumberedEntry) => entry.song.artists.map(({ name }) => name).join(", ");

/** The songs of a list. Only the rows in view are built. */
export function Rows({ view, isLarge }: { view: ListView; isLarge: boolean }) {
  const { albums, playView } = useApp();
  const box = useRef<HTMLDivElement>(null);
  const sizer = useRef<HTMLDivElement>(null);
  const rowHeight = useSignal(0);
  const boxHeight = useSignal(0);
  const scrollTop = useSignal(0);

  // Everything is measured in rows, so the first row stays the first one when the text size changes.
  useLayoutEffect(() => {
    const measure = () => {
      const height = sizer.current?.getBoundingClientRect().height ?? 0;
      if (!box.current || !height) return;
      boxHeight.value = box.current.clientHeight;
      if (height === rowHeight.value) return;
      rowHeight.value = height;
      sizer.current?.parentElement?.style.setProperty("height", `${view.rows.value.length * height}px`);
      box.current.scrollTop = view.topRow * height;
      scrollTop.value = box.current.scrollTop;
    };
    measure();
    const observer = new ResizeObserver(measure);
    for (const element of [box.current, sizer.current]) if (element) observer.observe(element);
    return () => observer.disconnect();
  }, []);

  // As text, so scrolling inside a row draws nothing again.
  const range = useComputed(() => {
    if (!rowHeight.value) return "0 0";
    const first = Math.floor(scrollTop.value / rowHeight.value);
    const last = Math.ceil((scrollTop.value + boxHeight.value) / rowHeight.value);
    return `${Math.max(0, first - ROWS_AROUND)} ${last + ROWS_AROUND}`;
  });
  const [begin = 0, end = 0] = range.value.split(" ").map(Number);
  const built = view.rows.value.slice(begin, end);

  useSignalEffect(() => {
    const [from, to] = range.value.split(" ").map(Number);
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
        scrollTop.value = event.currentTarget.scrollTop;
        if (rowHeight.value) view.topRow = scrollTop.value / rowHeight.value;
      }}
      onClick={(event) =>
        view.select(indexAt(event), { extend: event.shiftKey, toggle: event.ctrlKey || event.metaKey })
      }
      onDblClick={(event) => {
        const isOnButton = (event.target as Element).closest("button");
        if (!isOnButton && indexAt(event) >= 0) playView(view, indexAt(event));
      }}
    >
      <div class="rows-space" style={{ height: `${view.rows.value.length * rowHeight.value}px` }}>
        <div class="row-sizer" ref={sizer} />
        {built.map((row, offset) => (
          <Row
            key={row.entry.entryId}
            row={row}
            index={begin + offset}
            top={(begin + offset) * rowHeight.value}
            view={view}
            isLarge={isLarge}
          />
        ))}
      </div>
    </div>
  );
}

type RowProps = { row: NumberedEntry; index: number; top: number; view: ListView; isLarge: boolean };

function Row({ row, index, top, view, isLarge }: RowProps) {
  const { player, playView } = useApp();
  const { entryId, song } = row.entry;
  const isSelected = useComputed(() => view.selected.value.has(entryId)).value;
  const isFocused = useComputed(() => view.focusedId.value === entryId).value;
  const isPlaying = useComputed(() => player.song.value?.videoId === song.videoId).value;
  const state = [
    isPlaying && "current",
    isSelected && "selected",
    isFocused && "focused",
    !song.isAvailable && "not-available",
  ];
  const artist = <Cut text={artistNames(row)} kind="artist" />;
  return (
    <div
      id={`row-${entryId}`}
      class={`row ${state.filter(Boolean).join(" ")}`}
      role="row"
      aria-rowindex={index + 1}
      aria-selected={isSelected}
      data-index={index}
      title={song.isAvailable ? undefined : texts.notAvailable}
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
      </span>
      {!isLarge && artist}
      <Cut text={song.album?.name ?? ""} kind="album" />
      <Year albumId={song.album?.id ?? null} />
      <span class="heart">
        {song.like === "like" && (
          <span role="img" aria-label={texts.liked}>
            <Icon name="heart" />
          </span>
        )}
      </span>
      <span class="time">{song.seconds === null ? "" : clock(song.seconds)}</span>
    </div>
  );
}

function Year({ albumId }: { albumId: string | null }) {
  const { albums } = useApp();
  return <span class="year">{albumId && albums.facts(albumId).value?.year}</span>;
}
