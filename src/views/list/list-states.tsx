import type { Problem } from "../../library/youtube-music.ts";
import { texts } from "../../texts/en.ts";
import { Empty } from "../common.tsx";

const TryAgain = ({ retry }: { retry: () => void }) => (
  <button type="button" class="pill" onClick={retry}>
    {texts.tryAgain}
  </button>
);

type NoticeProps = { problem: Problem | null; isComplete: boolean; retry: () => void };

/** Says that the list on screen could not be read again, or not to its end. */
export function Notice({ problem, isComplete, retry }: NoticeProps) {
  if (!problem) return null;
  const unreachable = isComplete ? texts.storedCopy : texts.partlyRead;
  return (
    <div class="notice" role="status">
      <span>{problem === "changed" ? texts.listChanged : unreachable}</span>
      <TryAgain retry={retry} />
    </div>
  );
}

/** Stands in for a list that could not be read at all. */
export const Unreadable = ({ problem, retry }: { problem: Problem; retry: () => void }) => (
  <Empty>
    <p>{problem === "changed" ? texts.listChanged : texts.listUnreachable}</p>
    <TryAgain retry={retry} />
  </Empty>
);

const LOADING_ROWS = Array.from({ length: 14 }, (_, index) => index);

export const LoadingRows = () => (
  <div class="rows" role="status" aria-label={texts.loading}>
    {LOADING_ROWS.map((index) => (
      <div key={index} class="row loading">
        <span />
        <span class="bar" />
        <span class="bar" />
        <span class="bar album" />
      </div>
    ))}
  </div>
);
