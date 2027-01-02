import { useComputed, useSignalEffect } from "@preact/signals";
import { useRef } from "preact/hooks";
import { useApp } from "../../state/app.ts";
import type { OpenDetail } from "../../state/right-side.ts";
import { texts } from "../../texts/texts.ts";
import { DuplicatesButton } from "../duplicates-button.tsx";
import { Notice } from "../list/list-states.tsx";
import { Card, PlaceActions, SongRow } from "../small-rows.tsx";
import { dropMark, useSongDrop } from "../song-drop.ts";
import { readRange, useVisibleRows } from "../visible-rows.ts";
import { useScrollBox, Waiting } from "./detail-parts.tsx";

/** A second playlist beside the open list. */
export function PlaylistDetail({ open }: { open: OpenDetail }) {
  const { playlists } = useApp();
  const { id } = open.detail;
  const { playlist, isComplete, problem } = playlists.playlist(id).value;
  const songDrop = useSongDrop("right", id, playlist?.isOwn ?? false);
  if (!playlist) return <Waiting problem={problem} retry={() => playlists.read(id)} />;
  const { title, entries, cover, collaborators } = playlist;
  const seconds = entries.reduce((sum, { song }) => sum + (song.seconds ?? 0), 0);
  const count = texts.songs(entries.length);
  const facts = [
    ...(isComplete ? [count, texts.duration(seconds)] : [texts.readSoFar(count)]),
    collaborators && texts.sharedPlaylist(collaborators),
  ];
  return (
    <div class="drop-room" {...songDrop}>
      <Card title={title} cover={cover} facts={facts.filter(Boolean).join(" · ")} />
      <PlaceActions place={{ kind: "playlist", id }} title={title} isEmpty={!entries.length}>
        {isComplete && <DuplicatesButton playlist={playlist} />}
      </PlaceActions>
      <Notice problem={problem} isComplete={isComplete} retry={() => playlists.read(id)} />
      {entries.length > 0 && <PlaylistRows id={id} />}
      {!entries.length && <p class="empty">{playlist.isOwn ? texts.emptyOwnPlaylist : texts.emptyPlaylist}</p>}
    </div>
  );
}

function PlaylistRows({ id }: { id: string }) {
  const { playlists, lists, playPlace, edits, editing, dragging } = useApp();
  const { entries = [], isOwn = false } = playlists.playlist(id).value.playlist ?? {};
  const space = useRef<HTMLDivElement>(null);
  const sizer = useRef<HTMLDivElement>(null);
  const box = useScrollBox();
  const { rowHeight, range, scrollToRow } = useVisibleRows({ box, space, sizer, count: () => entries.length });
  const [begin, end] = readRange(range.value);
  const saving = useComputed(() => edits.savingRows(id)).value;
  const placed = editing.placed.value?.playlistId === id ? editing.placed.value.videoIds : null;

  useSignalEffect(() => {
    if (editing.scrollsToPlaced.value !== id || !rowHeight.value) return;
    const videoIds = editing.placed.peek()?.videoIds;
    const rows = playlists.playlist(id).peek().playlist?.entries ?? [];
    const index = rows.findIndex(({ song }) => videoIds?.has(song.videoId));
    if (index >= 0) scrollToRow(index);
    editing.scrollsToPlaced.value = null;
  });
  const dropPlace = useComputed(() => {
    const target = dragging.playlistTarget.value;
    return target?.side === "right" ? target.place : null;
  }).value;
  const isOpenList = lists.isOpen({ kind: "playlist", id });
  return (
    <div class="rows-space" ref={space} style={{ height: `${entries.length * rowHeight.value}px` }}>
      <div class="small-row-sizer" ref={sizer} />
      {entries.slice(begin, end).map(({ entryId, song }, offset) => (
        <SongRow
          // The mark of the playing song is worked out for this song, so another one under the same id needs a row of its own.
          key={`${entryId} ${song.videoId}`}
          song={song}
          own={isOwn ? { playlistId: id, entries: [{ entryId, song }] } : null}
          index={begin + offset}
          mark={dropMark(dropPlace, begin + offset)}
          track={begin + offset + 1}
          hasArtists
          isCompared={!isOpenList}
          isSaving={saving.has(entryId)}
          isPlaced={placed?.has(song.videoId)}
          top={(begin + offset) * rowHeight.value}
          play={() => playPlace({ kind: "playlist", id }, begin + offset)}
        />
      ))}
    </div>
  );
}
