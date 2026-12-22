import { clock } from "../rules/clock.ts";
import { useApp } from "../state/app.ts";
import { texts } from "../texts/en.ts";
import type { Song } from "../youtube/types.ts";
import { Cover, IconButton } from "./common.tsx";
import { Icon } from "./icon.tsx";
import { ArtistLinks, isOnControl, namesOf } from "./links.tsx";
import { useMenus } from "./menus.ts";
import { focusRow } from "./small-rows.tsx";

const SONGS_BEFORE = 1;
const SONGS_AFTER = 100;

type QueuePaneProps = {
  /** Folded, it is one line with the next song; its rows stay built, so the slide has something to show. */
  isFolded: boolean;
  canFold: boolean;
};

/** What plays and what comes next. A double click plays a song of it. */
export function QueuePane({ isFolded, canFold }: QueuePaneProps) {
  const { player, settings } = useApp();
  const queue = player.queue.value;
  const setUnfolded = (isUnfolded: boolean) => {
    settings.isQueueUnfolded.value = isUnfolded;
  };
  const { songs = [], index = 0, source = null } = queue ?? {};
  const upcoming = songs.slice(index + 1);
  const seconds = upcoming.reduce((sum, song) => sum + (song.seconds ?? 0), 0);
  return (
    <section class={`queue ${isFolded ? "folded" : ""}`} aria-label={texts.queue}>
      {isFolded ? (
        <FoldedHead next={upcoming[0]} unfold={() => setUnfolded(true)} />
      ) : (
        (queue || canFold) && (
          <div class="section-head">
            <span class="trail cut">
              <b>{texts.queue}</b>
              {queue && texts.queueFacts(upcoming.length, seconds, source?.title ?? null)}
            </span>
            {canFold && <IconButton icon="down" label={texts.foldQueue} onClick={() => setUnfolded(false)} />}
          </div>
        )
      )}
      <div class="section-body" data-rows inert={isFolded}>
        {queue ? <QueueRows songs={songs} index={index} /> : <p class="empty">{texts.queueEmpty}</p>}
      </div>
    </section>
  );
}

function FoldedHead({ next, unfold }: { next: Song | undefined; unfold: () => void }) {
  return (
    <button
      type="button"
      class="section-head folded-head"
      aria-expanded={false}
      title={texts.unfoldQueue}
      onClick={unfold}
    >
      {next && <Cover address={next.cover} />}
      <span class="trail cut">
        {next ? texts.nextIs : ""}
        <b>{next ? next.title : texts.queue}</b>
        {next ? `  ${namesOf(next.artists)}` : ` · ${texts.nothingNext}`}
      </span>
      <Icon name="up" />
    </button>
  );
}

function QueueRows({ songs, index }: { songs: Song[]; index: number }) {
  const { player } = useApp();
  const { openSongMenu } = useMenus();
  const first = Math.max(0, index - SONGS_BEFORE);
  const hidden = songs.length - (index + 1) - SONGS_AFTER;
  return (
    <>
      {songs.slice(first, index + 1 + SONGS_AFTER).map((song, offset) => {
        const place = first + offset;
        const play = () => player.choose(place);
        return (
          <div
            key={place}
            class={`small-row ${place === index ? "current" : place < index ? "past" : ""}`}
            tabIndex={-1}
            data-row="song"
            onMouseDown={focusRow}
            onDblClick={(event) => !isOnControl(event) && play()}
            onContextMenu={(event) => openSongMenu(event, song, play)}
          >
            <Cover address={song.cover} />
            <span class="main cut" title={`${song.title} · ${namesOf(song.artists)}`}>
              {song.title}
              <span class="by">
                <ArtistLinks artists={song.artists} />
              </span>
            </span>
            <span class="side">{song.seconds !== null && clock(song.seconds)}</span>
          </div>
        );
      })}
      {index + 1 >= songs.length && <p class="empty">{texts.queueEnd}</p>}
      {hidden > 0 && <p class="empty">{texts.queueMore(hidden)}</p>}
    </>
  );
}
