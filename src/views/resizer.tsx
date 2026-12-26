import type { Signal } from "@preact/signals";
import { useState } from "preact/hooks";
import { texts } from "../texts/texts.ts";

/** The list keeps this width while a side grows; style.css applies the same limit when the window shrinks. */
const MIN_LIST_WIDTH_PX = 360;

type Side = "left" | "right";
const MIN_WIDTH_PX: Record<Side, number> = { left: 160, right: 280 };
/** The details keep this height while the queue below them grows, and the queue the other one. */
const MIN_DETAILS_HEIGHT_PX = 140;
const MIN_QUEUE_HEIGHT_PX = 120;

/** The movable border between the list and the column at the given side. */
export function Resizer({ side, width }: { side: Side; width: Signal<number | null> }) {
  const move = (event: PointerEvent) => {
    const column = (event.currentTarget as Element).parentElement as HTMLElement;
    const list = column.parentElement?.querySelector(".list") as HTMLElement;
    const box = column.getBoundingClientRect();
    const wanted = side === "left" ? event.clientX - box.left : box.right - event.clientX;
    const isOverList = getComputedStyle(column).position === "absolute";
    const most = isOverList ? innerWidth : box.width + list.offsetWidth - MIN_LIST_WIDTH_PX;
    width.value = Math.round(Math.max(MIN_WIDTH_PX[side], Math.min(most, wanted)));
  };

  return <Handle size={width} move={move} />;
}

/** The movable border between the details and the unfolded queue below them. */
export function QueueResizer({ height }: { height: Signal<number | null> }) {
  const move = (event: PointerEvent) => {
    const column = ((event.currentTarget as Element).parentElement as HTMLElement).getBoundingClientRect();
    const most = column.height - MIN_DETAILS_HEIGHT_PX;
    height.value = Math.round(Math.max(MIN_QUEUE_HEIGHT_PX, Math.min(most, column.bottom - event.clientY)));
  };
  return <Handle size={height} move={move} look="horizontal" />;
}

type HandleProps = {
  size: Signal<number | null>;
  move: (event: PointerEvent) => void;
  /** A class of the style sheet. */
  look?: string;
};

function Handle({ size, move, look = "" }: HandleProps) {
  const [isActive, setActive] = useState(false);
  return (
    <div
      role="presentation"
      class={`resizer ${look} ${isActive ? "active" : ""}`}
      title={texts.resize}
      onDblClick={() => {
        size.value = null;
      }}
      onPointerDown={(event) => {
        event.currentTarget.setPointerCapture(event.pointerId);
        setActive(true);
      }}
      onPointerMove={(event) => isActive && move(event)}
      onLostPointerCapture={() => setActive(false)}
    />
  );
}
