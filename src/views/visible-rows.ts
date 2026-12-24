import { useComputed, useSignal } from "@preact/signals";
import type { RefObject } from "preact";
import { useLayoutEffect } from "preact/hooks";

/** Rows built above and below the visible ones, so a scroll step shows no gap. */
const ROWS_AROUND = 8;

type LongList = {
  /** The element that scrolls. */
  box: RefObject<HTMLElement | null>;
  /** The element as high as all rows; other parts of the box can stand above it. */
  space: RefObject<HTMLElement | null>;
  /** A hidden element as high as one row, inside `space`. */
  sizer: RefObject<HTMLElement | null>;
  count: () => number;
  /** Runs when the height of a row is known or changed, before anything is painted. */
  onRowHeight?: (height: number) => void;
};

/** Finds the rows of a long list that are in view, so only those are built. */
export function useVisibleRows({ box, space, sizer, count, onRowHeight }: LongList) {
  const rowHeight = useSignal(0);
  const boxHeight = useSignal(0);
  const scrollTop = useSignal(0);
  const spaceTop = useSignal(0);

  useLayoutEffect(() => {
    const measure = () => {
      const height = sizer.current?.getBoundingClientRect().height ?? 0;
      if (!box.current || !space.current || !height) return;
      boxHeight.value = box.current.clientHeight;
      spaceTop.value =
        space.current.getBoundingClientRect().top - box.current.getBoundingClientRect().top + box.current.scrollTop;
      if (height === rowHeight.value) return;
      rowHeight.value = height;
      space.current.style.setProperty("height", `${count() * height}px`);
      onRowHeight?.(height);
      scrollTop.value = box.current.scrollTop;
    };
    measure();
    const observer = new ResizeObserver(measure);
    for (const element of [box.current, sizer.current]) if (element) observer.observe(element);
    const follow = () => {
      scrollTop.value = box.current?.scrollTop ?? 0;
    };
    const scrolled = box.current;
    scrolled?.addEventListener("scroll", follow, { passive: true });
    return () => {
      observer.disconnect();
      scrolled?.removeEventListener("scroll", follow);
    };
  }, []);

  // As text, so scrolling inside a row draws nothing again.
  const range = useComputed(() => {
    if (!rowHeight.value) return "0 0";
    const top = scrollTop.value - spaceTop.value;
    const first = Math.floor(top / rowHeight.value);
    const last = Math.ceil((top + boxHeight.value) / rowHeight.value);
    return `${Math.max(0, first - ROWS_AROUND)} ${Math.max(0, last + ROWS_AROUND)}`;
  });
  /** Brings a row to the middle of the box. Call it once the height of a row is known. */
  const scrollToRow = (index: number) => {
    if (!box.current) return;
    const rowTop = spaceTop.peek() + index * rowHeight.peek();
    box.current.scrollTop = rowTop - (box.current.clientHeight - rowHeight.peek()) / 2;
  };
  return { rowHeight, range, scrollToRow };
}

/** The first and the one after the last place of a range. */
export function readRange(range: string): [begin: number, end: number] {
  const [begin = 0, end = 0] = range.split(" ").map(Number);
  return [begin, end];
}
