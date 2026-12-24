import type { ComponentChildren, ComponentProps } from "preact";
import { useLayoutEffect, useRef } from "preact/hooks";

type PageRowsProps = {
  /** Keeps the place in the rows for the way back. */
  view: { scrollTop: number };
  /** Names the rows for a screen reader. */
  label: string;
  /** Classes of the style sheet, besides that of all rows. */
  look?: string;
  style?: ComponentProps<"div">["style"];
  children: ComponentChildren;
};

/** The rows of a page in the middle. They scroll, and the arrow keys move along them. */
export function PageRows({ view, label, look = "", style, children }: PageRowsProps) {
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (box.current) box.current.scrollTop = view.scrollTop;
  }, []);
  return (
    <div
      class={`rows ${look}`}
      style={style}
      data-rows
      tabIndex={-1}
      ref={box}
      role="group"
      aria-label={label}
      onScroll={(event) => {
        view.scrollTop = event.currentTarget.scrollTop;
      }}
    >
      {children}
    </div>
  );
}
