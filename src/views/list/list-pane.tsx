import { useApp } from "../../state/app.ts";
import type { ListView } from "../../state/list-view.ts";
import { texts } from "../../texts/en.ts";
import { Empty } from "../common.tsx";
import { ColumnHeads } from "./column-heads.tsx";
import { ListHead } from "./list-head.tsx";
import { Rows } from "./rows.tsx";
import { SelectionBar } from "./selection-bar.tsx";

export function ListPane() {
  const { lists, isSignedIn, showNormalPage } = useApp();
  const view = lists.view.value;
  if (view) return <OpenList view={view} />;
  return (
    <main class="list">
      <Empty>
        {!isSignedIn && <h2>{texts.signInHeading}</h2>}
        <p>{isSignedIn ? texts.chooseList : texts.signInText}</p>
        {!isSignedIn && (
          <button type="button" class="pill main" onClick={() => showNormalPage()}>
            {texts.signInHint}
          </button>
        )}
      </Empty>
    </main>
  );
}

function OpenList({ view }: { view: ListView }) {
  const { settings } = useApp();
  const isLarge = settings.largeRowLists.value.includes("songs");
  return (
    <main class={`list ${isLarge ? "large" : ""}`}>
      <Notice view={view} />
      <ListHead view={view} />
      <ColumnHeads view={view} isLarge={isLarge} />
      <ListBody view={view} isLarge={isLarge} />
      <SelectionBar view={view} />
    </main>
  );
}

/** Says that the songs on screen could not be read again, or not to their end. */
function Notice({ view }: { view: ListView }) {
  const { playlists } = useApp();
  const { problem, playlist, isComplete } = view.content.value;
  if (!problem || !playlist) return null;
  const unreachable = isComplete ? texts.storedCopy : texts.partlyRead;
  return (
    <div class="notice" role="status">
      <span>{problem === "changed" ? texts.listChanged : unreachable}</span>
      <button type="button" class="pill" onClick={() => playlists.read(view.place.id)}>
        {texts.tryAgain}
      </button>
    </div>
  );
}

function ListBody({ view, isLarge }: { view: ListView; isLarge: boolean }) {
  const { playlists } = useApp();
  const { playlist, problem } = view.content.value;
  if (!playlist && problem) {
    return (
      <Empty>
        <p>{problem === "changed" ? texts.listChanged : texts.listUnreachable}</p>
        <button type="button" class="pill" onClick={() => playlists.read(view.place.id)}>
          {texts.tryAgain}
        </button>
      </Empty>
    );
  }
  if (!playlist) return <LoadingRows />;
  if (playlist.entries.length === 0) return <Empty>{texts.emptyPlaylist}</Empty>;
  if (view.rows.value.length === 0) return <Empty>{texts.noMatch(view.filter.value)}</Empty>;
  // A list of its own per view, so each one starts at its own scroll position.
  return <Rows key={view} view={view} isLarge={isLarge} />;
}

const LOADING_ROWS = Array.from({ length: 14 }, (_, index) => index);

const LoadingRows = () => (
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
