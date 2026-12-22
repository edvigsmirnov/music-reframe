import { useApp } from "../../state/app.ts";
import type { ListView } from "../../state/list-view.ts";
import { toggled } from "../../state/settings.ts";
import { texts } from "../../texts/en.ts";
import { IconButton } from "../common.tsx";
import { Icon } from "../icon.tsx";
import { usePlaylistMenu } from "../sidebar.tsx";

export function ListHead({ view }: { view: ListView }) {
  const { lists, settings, playView } = useApp();
  const openPlaylistMenu = usePlaylistMenu();
  const { playlist } = view.content.value;
  const title = playlist?.title ?? "";
  const isLarge = settings.largeRowLists.value.includes("songs");
  return (
    <div class="list-head">
      <span class="history-buttons">
        <IconButton icon="left" label={texts.back} isDisabled={!lists.canGoBack.value} onClick={() => lists.back()} />
        <IconButton
          icon="right"
          label={texts.forward}
          isDisabled={!lists.canGoForward.value}
          onClick={() => lists.forward()}
        />
      </span>
      <div class="titles cut">
        <h1 class="cut" title={title}>
          {title}
        </h1>
        <Facts view={view} />
      </div>
      {playlist && (
        <>
          <button type="button" class="pill main" disabled={!playlist.entries.length} onClick={() => playView(view, 0)}>
            <Icon name="play" />
            {texts.play}
          </button>
          <input
            type="search"
            class="song-filter"
            placeholder={texts.filter}
            aria-label={texts.filterSongs}
            value={view.filter.value}
            onInput={(event) => {
              view.filter.value = event.currentTarget.value;
            }}
          />
          <IconButton
            icon="rows"
            label={isLarge ? texts.largeRows : texts.denseRows}
            isOn={isLarge}
            onClick={() => {
              settings.largeRowLists.value = toggled(settings.largeRowLists.value, "songs");
            }}
          />
          <IconButton
            icon="more"
            label={texts.playlistMenu}
            onClick={(event) => openPlaylistMenu(event, view.place.id)}
          />
        </>
      )}
    </div>
  );
}

function Facts({ view }: { view: ListView }) {
  const { playlist, isComplete } = view.content.value;
  const years = view.yearProgress.value;
  if (!playlist) return <div class="meta">{"\u00a0"}</div>;
  const count = playlist.entries.length;
  const facts = [
    isComplete ? texts.songs(count) : texts.songsRead(count),
    isComplete && texts.duration(view.totalSeconds.value),
    playlist.id === "LM" ? texts.likedNote : !playlist.isOwn && texts.readOnly,
    years && texts.yearProgress(years.known, years.total),
  ];
  return <div class="meta cut">{facts.filter(Boolean).join(" · ")}</div>;
}
