import { useApp } from "../state/app.ts";
import type { DropTarget } from "../state/dragging.ts";

/**
 * The place between two rows that the pointer is nearest to: 0 above the first row, null away from the rows. The rows
 * name their own place in a data attribute, `data-index` or `data-place`.
 */
export function placeBetweenRows(event: DragEvent, attribute: "index" | "place"): number | null {
  const row = (event.target as Element).closest<HTMLElement>(`[data-${attribute}]`);
  if (!row) return null;
  const { top, height } = row.getBoundingClientRect();
  const isBelowMiddle = event.clientY > top + height / 2;
  return Number(row.dataset[attribute]) + (isBelowMiddle ? 1 : 0);
}

/** The class of the row at `index` that draws the line where a drop goes. */
export function dropMark(target: number | null, index: number): string {
  if (target === index) return "drop-before";
  return target === index + 1 ? "drop-after" : "";
}

/** Lets an element take dragged songs into a playlist, between its rows where it has rows with a `data-index`. */
export function useSongDrop(side: DropTarget["side"], playlistId: string, isAllowed: boolean) {
  const { dragging, editing, songsOf } = useApp();
  if (!isAllowed) return {};
  const accept = (event: DragEvent) => {
    const dragged = dragging.songs.value;
    if (!dragged) return;
    event.preventDefault();
    const isMoving = dragged.from?.playlistId === playlistId || (event.shiftKey && dragged.from);
    if (event.dataTransfer) event.dataTransfer.dropEffect = isMoving ? "move" : "copy";
    dragging.aimAt({ side, playlistId, place: placeBetweenRows(event, "index") });
  };
  return {
    // The browser refuses a drop right after the pointer reached another row unless "dragenter" was accepted too.
    onDragEnter: accept,
    onDragOver: accept,
    onDragLeave: (event: DragEvent) => {
      const isInside = (event.currentTarget as Element).contains(event.relatedTarget as Node | null);
      if (!isInside) dragging.leave({ side, playlistId });
    },
    onDrop: (event: DragEvent) => {
      const dragged = dragging.songs.value;
      if (!dragged) return;
      event.preventDefault();
      const place = placeBetweenRows(event, "index");
      dragging.end();
      const songs = dragged.place ? songsOf(dragged.place) : dragged.songs;
      editing.drop({ songs, from: dragged.from ?? null }, playlistId, place, event.shiftKey);
    },
  };
}
