import { useLayoutEffect, useRef } from "preact/hooks";
import { useApp } from "../../state/app.ts";
import type { LibraryView } from "../../state/library-view.ts";
import { texts } from "../../texts/en.ts";
import { Empty } from "../common.tsx";
import { FoundPlaceRow, idOfPlace } from "../small-rows.tsx";
import { LibraryHead, SectionChoices } from "./list-head.tsx";
import { LoadingRows, Notice, Unreadable } from "./list-states.tsx";

/** The albums or the artists of the library. */
export function LibraryPane({ view }: { view: LibraryView }) {
  const { settings } = useApp();
  const isLarge = settings.largeRowLists.value.includes("library");
  const { places, problem, isComplete } = view.content.value;
  return (
    <main class={`list ${isLarge ? "large" : ""}`}>
      {places && <Notice problem={problem} isComplete={isComplete} retry={view.read} />}
      <LibraryHead view={view} />
      <SectionChoices chosen={view.place.id} />
      <LibraryBody view={view} />
    </main>
  );
}

function LibraryBody({ view }: { view: LibraryView }) {
  const { places, problem } = view.content.value;
  if (!places && problem) return <Unreadable problem={problem} retry={view.read} />;
  if (!places) return <LoadingRows />;
  if (places.length === 0) return <Empty>{texts.emptyLibrary[view.place.id]}</Empty>;
  if (view.shown.value.length === 0) return <Empty>{texts.noMatch(view.filter.value)}</Empty>;
  return <PlaceRows key={view} view={view} />;
}

function PlaceRows({ view }: { view: LibraryView }) {
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (box.current) box.current.scrollTop = view.scrollTop;
  }, []);
  return (
    <div
      class="rows library-rows"
      data-rows
      tabIndex={-1}
      ref={box}
      role="group"
      aria-label={texts.librarySections[view.place.id]}
      onScroll={(event) => {
        view.scrollTop = event.currentTarget.scrollTop;
      }}
    >
      {view.shown.value.map((found) => (
        <FoundPlaceRow key={idOfPlace(found)} found={found} />
      ))}
    </div>
  );
}
