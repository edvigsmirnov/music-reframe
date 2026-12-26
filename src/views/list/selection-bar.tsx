import { useLayoutEffect, useRef } from "preact/hooks";
import { useApp } from "../../state/app.ts";
import type { ListView } from "../../state/list-view.ts";
import { texts } from "../../texts/texts.ts";
import { IconButton } from "../common.tsx";

type ActionProps = { label: string; hint?: string; run: (event: MouseEvent) => void };

const Action = ({ label, hint, run }: ActionProps) => (
  <button type="button" class="pill" title={hint} onClick={run}>
    {label}
  </button>
);

const GAP_PX = 8;

/** What can be done with the selected songs. Shows from the second one on. */
export const SelectionBar = ({ view }: { view: ListView }) =>
  view.selectedEntries.value.length > 1 && <OpenBar view={view} />;

function OpenBar({ view }: { view: ListView }) {
  const { queueActions, editing, menu, isSignedIn, ownRowsOf, areAllLiked, removeRows } = useApp();
  const bar = useRef<HTMLDivElement>(null);
  // A message stands above the bar, so neither covers the buttons of the other; the bar grows when its buttons wrap.
  useLayoutEffect(() => {
    const element = bar.current;
    const frame = element?.closest<HTMLElement>(".frame");
    if (!element || !frame) return;
    const lift = () => frame.style.setProperty("--message-lift", `${element.offsetHeight + GAP_PX}px`);
    lift();
    const observer = new ResizeObserver(lift);
    observer.observe(element);
    return () => {
      observer.disconnect();
      frame.style.removeProperty("--message-lift");
    };
  }, []);
  const entries = view.selectedEntries.value;
  const songs = entries.map(({ song }) => song);
  const own = ownRowsOf(view, entries);
  const like = areAllLiked(songs) ? "none" : "like";
  return (
    <div class="selection-bar" ref={bar}>
      <span>{texts.selected(entries.length)}</span>
      <Action label={texts.playNext} run={() => queueActions.add(songs, "next")} />
      {isSignedIn && <Action label={texts.addToAnother} run={(event) => menu.pickPlaylist(songs, { event })} />}
      {own && (
        <>
          <Action label={texts.moveToAnother} run={(event) => menu.pickPlaylist(songs, { event, from: own })} />
          <Action label={texts.toTop} hint={texts.moveToTop} run={() => editing.moveToEdge(own, "top")} />
          <Action label={texts.toEnd} hint={texts.moveToEnd} run={() => editing.moveToEdge(own, "end")} />
        </>
      )}
      {isSignedIn && (
        <Action label={like === "like" ? texts.like : texts.unlike} run={() => editing.likeAll(songs, like)} />
      )}
      {own && <Action label={texts.remove} hint={texts.removeKey} run={() => removeRows(own)} />}
      <IconButton icon="close" label={texts.clearSelection} onClick={() => view.clearSelection()} />
    </div>
  );
}
