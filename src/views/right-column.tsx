import { useApp } from "../state/app.ts";
import { texts } from "../texts/texts.ts";
import { DetailsPane } from "./details/details-pane.tsx";
import { QueuePane } from "./queue-pane.tsx";
import { QueueResizer, Resizer } from "./resizer.tsx";

/** Details above the queue. Without details the queue has the column to itself. */
export function RightColumn() {
  const { settings, right, dragging } = useApp();
  const open = right.current.value;
  const isFolded = open !== null && !settings.isQueueUnfolded.value && !dragging.unfoldsQueue.value;
  return (
    <aside class={`right ${open ? "" : "queue-alone"}`} aria-label={texts.rightColumn}>
      {open && <DetailsPane open={open} />}
      {open && !isFolded && <QueueResizer height={settings.queueHeightPx} />}
      <QueuePane isFolded={isFolded} canFold={open !== null} />
      <Resizer side="right" width={settings.rightWidthPx} />
    </aside>
  );
}
