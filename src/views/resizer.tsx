import type { Signal } from "@preact/signals";
import { useState } from "preact/hooks";
import { texts } from "../texts/en.ts";

/** The list keeps this width while a side grows; style.css applies the same limit when the window shrinks. */
const MIN_LIST_WIDTH_PX = 360;

type Side = "left" | "right";
const MIN_WIDTH_PX: Record<Side, number> = { left: 160, right: 280 };

/** The movable border between the list and the column at the given side. */
export function Resizer({ side, width }: { side: Side; width: Signal<number | null> }) {
  const [isActive, setActive] = useState(false);

  const move = (event: PointerEvent) => {
    const column = (event.currentTarget as Element).parentElement as HTMLElement;
    const list = column.parentElement?.querySelector(".list") as HTMLElement;
    const box = column.getBoundingClientRect();
    const wanted = side === "left" ? event.clientX - box.left : box.right - event.clientX;
    const isOverList = getComputedStyle(column).position === "absolute";
    const most = isOverList ? innerWidth : box.width + list.offsetWidth - MIN_LIST_WIDTH_PX;
    width.value = Math.round(Math.max(MIN_WIDTH_PX[side], Math.min(most, wanted)));
  };

  return (
    <div
      role="presentation"
      class={`resizer ${isActive ? "active" : ""}`}
      title={texts.resize}
      onDblClick={() => {
        width.value = null;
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
