import { useRef } from "preact/hooks";
import { useApp } from "../../state/app.ts";
import type { OpenDetail } from "../../state/right-side.ts";
import { texts } from "../../texts/en.ts";
import { Notice } from "../list/list-states.tsx";
import { Card, PlaceActions, SongRow } from "../small-rows.tsx";
import { readRange, useVisibleRows } from "../visible-rows.ts";
import { useScrollBox, Waiting } from "./details-pane.tsx";

/** A second playlist beside the open list. */
export function PlaylistDetail({ open }: { open: OpenDetail }) {
  const { playlists } = useApp();
  const { id } = open.detail;
  const { playlist, isComplete, problem } = playlists.playlist(id).value;
  if (!playlist) return <Waiting problem={problem} retry={() => playlists.read(id)} />;
  const { title, entries, cover } = playlist;
  const seconds = entries.reduce((sum, { song }) => sum + (song.seconds ?? 0), 0);
  const count = texts.songs(entries.length);
  const facts = isComplete ? [count, texts.duration(seconds)].join(" · ") : texts.readSoFar(count);
  return (
    <>
      <Card title={title} cover={cover} facts={facts} />
      <PlaceActions place={{ kind: "playlist", id }} title={title} isEmpty={!entries.length} />
      <Notice problem={problem} isComplete={isComplete} retry={() => playlists.read(id)} />
      {entries.length ? <PlaylistRows id={id} /> : <p class="empty">{texts.emptyPlaylist}</p>}
    </>
  );
}

function PlaylistRows({ id }: { id: string }) {
  const { playlists, lists, playPlace } = useApp();
  const entries = playlists.playlist(id).value.playlist?.entries ?? [];
  const space = useRef<HTMLDivElement>(null);
  const sizer = useRef<HTMLDivElement>(null);
  const { rowHeight, range } = useVisibleRows({ box: useScrollBox(), space, sizer, count: () => entries.length });
  const [begin, end] = readRange(range.value);
  const isOpenList = lists.isOpen({ kind: "playlist", id });
  return (
    <div class="rows-space" ref={space} style={{ height: `${entries.length * rowHeight.value}px` }}>
      <div class="small-row-sizer" ref={sizer} />
      {entries.slice(begin, end).map(({ entryId, song }, offset) => (
        <SongRow
          key={entryId}
          song={song}
          track={begin + offset + 1}
          hasArtists
          isCompared={!isOpenList}
          top={(begin + offset) * rowHeight.value}
          play={() => playPlace({ kind: "playlist", id }, begin + offset)}
        />
      ))}
    </div>
  );
}
