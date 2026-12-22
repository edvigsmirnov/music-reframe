import { type ComponentChildren, createContext, type RefObject } from "preact";
import { useContext, useLayoutEffect, useRef } from "preact/hooks";
import type { Problem } from "../../library/youtube-music.ts";
import { useApp } from "../../state/app.ts";
import type { OpenDetail } from "../../state/right-side.ts";
import { texts } from "../../texts/en.ts";
import { Empty, IconButton } from "../common.tsx";
import { AlbumDetail } from "./album-detail.tsx";
import { ArtistDetail } from "./artist-detail.tsx";
import { PlaylistDetail } from "./playlist-detail.tsx";
import { SearchDetail } from "./search-detail.tsx";

const BODIES = { playlist: PlaylistDetail, album: AlbumDetail, artist: ArtistDetail, search: SearchDetail };

const ScrollBox = createContext<RefObject<HTMLElement | null> | null>(null);

/** The element that scrolls the opened detail. */
export function useScrollBox(): RefObject<HTMLElement | null> {
  const box = useContext(ScrollBox);
  if (!box) throw new Error("a detail is drawn outside its pane");
  return box;
}

/** The upper part of the right column: one opened album, artist, playlist or search. */
export function DetailsPane({ open }: { open: OpenDetail }) {
  const { right, lists, openList } = useApp();
  const { kind, id } = open.detail;
  const isInList = lists.isOpen({ kind, id });
  const pane = useRef<HTMLElement>(null);
  const hadFocus = pane.current?.matches(":focus-within") ?? false;
  // The row with the focus leaves the screen with its detail, and the arrow keys would move the open list instead.
  useLayoutEffect(() => {
    const hasLostFocus = hadFocus && !pane.current?.matches(":focus-within");
    if (hasLostFocus) pane.current?.querySelector<HTMLElement>(".section-body")?.focus();
  }, [open]);
  return (
    <section class="details" aria-label={texts.details} ref={pane}>
      <div class="section-head">
        <IconButton icon="left" label={texts.backOnRight} onClick={() => right.back()} />
        <span class="trail cut">
          <b>{texts.kinds[kind]}</b>
          {kind === "search" && ` · ${id}`}
          {isInList && ` · ${texts.alsoInList}`}
        </span>
        {kind !== "search" && !isInList && (
          <IconButton icon="expand" label={texts.openAsList} onClick={() => openList({ kind, id })} />
        )}
        <IconButton icon="close" label={texts.closeDetails} onClick={() => right.close()} />
      </div>
      <DetailBody key={open} open={open} />
    </section>
  );
}

function DetailBody({ open }: { open: OpenDetail }) {
  const box = useRef<HTMLDivElement>(null);
  const Body = BODIES[open.detail.kind];
  // The parts below have their heights by now, since their effects run first.
  useLayoutEffect(() => {
    if (box.current) box.current.scrollTop = open.scrollTop;
  }, []);
  return (
    <div
      class="section-body"
      data-rows
      tabIndex={-1}
      ref={box}
      onScroll={(event) => {
        open.scrollTop = event.currentTarget.scrollTop;
      }}
    >
      <ScrollBox.Provider value={box}>
        <Body open={open} />
      </ScrollBox.Provider>
    </div>
  );
}

/** Stands in for content that is not there yet, or that cannot be read. */
export function Waiting({ problem, retry }: { problem: Problem | null; retry: () => void }) {
  if (!problem) return <Empty>{texts.loading}…</Empty>;
  return (
    <Empty>
      <p>{problem === "changed" ? texts.detailChanged : texts.detailUnreachable}</p>
      <button type="button" class="pill" onClick={retry}>
        {texts.tryAgain}
      </button>
    </Empty>
  );
}

export const Group = ({ title, children }: { title: string; children?: ComponentChildren }) => (
  <div class="group">
    <b>{title}</b>
    <span class="spacer" />
    {children}
  </div>
);
