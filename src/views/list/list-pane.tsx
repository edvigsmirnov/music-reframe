import { useApp } from "../../state/app.ts";
import { DuplicatesView } from "../../state/duplicates-view.ts";
import { LibraryView } from "../../state/library-view.ts";
import type { ListView } from "../../state/list-view.ts";
import { RecommendedView } from "../../state/recommended-view.ts";
import { ReleasesView } from "../../state/releases-view.ts";
import { texts } from "../../texts/texts.ts";
import { Empty } from "../common.tsx";
import { useSongDrop } from "../song-drop.ts";
import { ColumnHeads } from "./column-heads.tsx";
import { DuplicatesPane } from "./duplicates-pane.tsx";
import { LibraryPane } from "./library-pane.tsx";
import { ListHead, SectionChoices } from "./list-head.tsx";
import { LoadingRows, Notice, Unreadable } from "./list-states.tsx";
import { RecommendedPane } from "./recommended-pane.tsx";
import { ReleasesPane } from "./releases-pane.tsx";
import { Rows } from "./rows.tsx";
import { SelectionBar } from "./selection-bar.tsx";

export function ListPane() {
  const { lists, isSignedIn, showNormalPage } = useApp();
  const view = lists.view.value;
  if (view instanceof RecommendedView) return <RecommendedPane view={view} />;
  if (view instanceof ReleasesView) return <ReleasesPane view={view} />;
  if (view instanceof LibraryView) return <LibraryPane view={view} />;
  if (view instanceof DuplicatesView) return <DuplicatesPane view={view} />;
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
  const { problem, playlist, isComplete } = view.content.value;
  return (
    <main class={`list ${isLarge ? "large" : ""}`}>
      {playlist && <Notice problem={problem} isComplete={isComplete} retry={() => view.list.read()} />}
      <ListHead view={view} />
      {view.place.kind === "library" && <SectionChoices chosen={view.place.id} />}
      <ColumnHeads view={view} isLarge={isLarge} />
      <ListBody view={view} isLarge={isLarge} />
      <SelectionBar view={view} />
    </main>
  );
}

function EmptyPlaylist({ id }: { id: string }) {
  const { editing } = useApp();
  const isOwn = editing.isEditable(id);
  return (
    <div class="drop-room" {...useSongDrop("list", id, isOwn)}>
      <Empty>{isOwn ? texts.emptyOwnPlaylist : texts.emptyPlaylist}</Empty>
    </div>
  );
}

function ListBody({ view, isLarge }: { view: ListView; isLarge: boolean }) {
  const { place } = view;
  const { playlist, problem } = view.content.value;
  if (!playlist && problem) return <Unreadable problem={problem} retry={() => view.list.read()} />;
  if (!playlist) return <LoadingRows />;
  if (playlist.entries.length === 0) {
    if (place.kind === "library") return <Empty>{texts.emptyLibrary[place.id]}</Empty>;
    return place.kind === "playlist" ? <EmptyPlaylist id={place.id} /> : <Empty>{texts.noSongs}</Empty>;
  }
  if (view.rows.value.length === 0) return <Empty>{texts.noMatch(view.filter.value)}</Empty>;
  // A list of its own per view, so each one starts at its own scroll position.
  return <Rows key={view} view={view} isLarge={isLarge} />;
}
