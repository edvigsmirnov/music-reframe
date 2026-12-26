import { type ComponentChildren, createContext, Fragment, type RefObject } from "preact";
import { useContext } from "preact/hooks";
import type { Problem } from "../../library/youtube-music.ts";
import { texts } from "../../texts/texts.ts";
import type { Shelf } from "../../youtube/shelves.ts";
import { Empty, TryAgain } from "../common.tsx";
import { FoundRows } from "../small-rows.tsx";

export const ScrollBox = createContext<RefObject<HTMLElement | null> | null>(null);

/** The element that scrolls the opened detail. */
export function useScrollBox(): RefObject<HTMLElement | null> {
  const box = useContext(ScrollBox);
  if (!box) throw new Error("a detail is drawn outside its pane");
  return box;
}

/** Stands in for content that is not there yet, or that cannot be read. */
export function Waiting({ problem, retry }: { problem: Problem | null; retry: () => void }) {
  if (!problem) return <Empty>{texts.loading}…</Empty>;
  return (
    <Empty>
      <p>{texts.detailProblems[problem]}</p>
      <TryAgain retry={retry} />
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
