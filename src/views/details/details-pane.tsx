import { type ComponentChildren, createContext, Fragment, type RefObject } from "preact";
import { useContext, useLayoutEffect, useRef } from "preact/hooks";
import type { Problem } from "../../library/youtube-music.ts";
import { useApp } from "../../state/app.ts";
import type { OpenDetail } from "../../state/right-side.ts";
import { texts } from "../../texts/en.ts";
import type { Shelf } from "../../youtube/shelves.ts";
import { Empty, IconButton } from "../common.tsx";
import { FoundRows } from "../small-rows.tsx";
import { AlbumDetail } from "./album-detail.tsx";
import { ArtistDetail } from "./artist-detail.tsx";
import { HistoryDetail } from "./history-detail.tsx";
import { MoodDetail } from "./mood-detail.tsx";
import { PlaylistDetail } from "./playlist-detail.tsx";
import { SearchDetail } from "./search-detail.tsx";
import { SongDetail } from "./song-detail.tsx";

const BODIES = {
  playlist: PlaylistDetail,
  album: AlbumDetail,
  artist: ArtistDetail,
  search: SearchDetail,
  song: SongDetail,
  mood: MoodDetail,
  history: HistoryDetail,
};

const ScrollBox = createContext<RefObject<HTMLElement | null> | null>(null);

/** The element that scrolls the opened detail. */
export function useScrollBox(): RefObject<HTMLElement | null> {
  const box = useContext(ScrollBox);
  if (!box) throw new Error("a detail is drawn outside its pane");
  return box;
}

/** The upper part of the right column: what is opened beside the list. */
export function DetailsPane({ open }: { open: OpenDetail }) {
  const { right, lists, openList, player, recommendations, playlists } = useApp();
  const { kind, id } = open.detail;
  /** The same as a place; null for what cannot open in the middle. */
  const place = kind === "playlist" || kind === "album" || kind === "artist" ? { kind, id } : null;
  const names = {
    search: () => id,
    mood: () => recommendations.moodName(id),
    history: () => playlists.playlist(id).value.playlist?.title,
  };
  const name = kind in names ? names[kind as keyof typeof names]() : null;
  const isInList = place !== null && lists.isOpen(place);
  const isPlaying = kind === "song" && player.song.value?.videoId === id;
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
          <b>{isPlaying ? texts.playingNow : texts.kinds[kind]}</b>
          {name && ` · ${name}`}
          {isInList && ` · ${texts.alsoInList}`}
        </span>
        {place && !isInList && <IconButton icon="expand" label={texts.openAsList} onClick={() => openList(place)} />}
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

export const Shelves = ({ shelves }: { shelves: Shelf[] }) =>
  shelves.map(({ title, found }) => (
    <Fragment key={title}>
      <Group title={title} />
      <FoundRows source={title} found={found} />
    </Fragment>
  ));
