import { clock } from "../rules/clock.ts";
import { useApp } from "../state/app.ts";
import { texts } from "../texts/texts.ts";
import type { Song } from "../youtube/types.ts";
import { Cover, IconButton } from "./common.tsx";
import { Icon } from "./icon.tsx";
import { ArtistLinks, isOnControl, namesOf } from "./links.tsx";
import { useMenus } from "./menus.ts";
import { focusRow } from "./small-rows.tsx";
import { dropMark, placeBetweenRows } from "./song-drop.ts";

const SONGS_BEFORE = 1;
const SONGS_AFTER = 100;

type QueuePaneProps = {
  /** Folded, it is one line with the next song; its rows stay built, so the slide has something to show. */
  isFolded: boolean;
  canFold: boolean;
};

/** What plays and what comes next. A double click plays a song of it. */
export function QueuePane({ isFolded, canFold }: QueuePaneProps) {
  const { player, settings, queueActions, dragging, editing, isSignedIn } = useApp();
  const queue = player.queue.value;
  const setUnfolded = (isUnfolded: boolean) => {
    settings.isQueueUnfolded.value = isUnfolded;
  };
  const { songs = [], index = 0, source = null } = queue ?? {};
  const upcoming = songs.slice(index + 1);
  const seconds = upcoming.reduce((sum, song) => sum + (song.seconds ?? 0), 0);
  return (
    <section
      class={`queue ${isFolded ? "folded" : ""}`}
      aria-label={texts.queue}
      onDragEnter={() => dragging.songs.value && dragging.meetQueue()}
    >
      {isFolded ? (
        <FoldedHead next={upcoming[0]} unfold={() => setUnfolded(true)} />
      ) : (
        (queue || canFold) && (
          <div class="section-head">
            <span class="trail cut" title={source ? texts.queueFrom(source.title) : undefined}>
              <b>{texts.queue}</b>
              {queue && texts.queueFacts(upcoming.length, seconds, source?.title ?? null)}
            </span>
            {upcoming.length > 0 && isSignedIn && (
              <button
                type="button"
                class="text-button"
                title={texts.saveQueueHint}
                onClick={() => editing.create(texts.savedQueue(source?.title ?? null), songs)}
              >
                {texts.saveQueue}
              </button>
            )}
            {upcoming.length > 0 && (
              <button
                type="button"
                class="text-button"
                title={texts.clearQueueHint}
                onClick={() => queueActions.clear()}
              >
                {texts.clearQueue}
              </button>
            )}
            {canFold && <IconButton icon="down" label={texts.foldQueue} onClick={() => setUnfolded(false)} />}
          </div>
        )
      )}
      <div class="section-body" data-rows inert={isFolded} {...useQueueDrop()}>
        {queue ? <QueueRows songs={songs} index={index} /> : <p class="empty">{texts.queueEmpty}</p>}
        <label class="autoplay">
          <input
            type="checkbox"
            checked={settings.isAutoplayOn.value}
            onChange={(event) => {
              settings.isAutoplayOn.value = event.currentTarget.checked;
            }}
          />
          {texts.autoplay}
        </label>
      </div>
    </section>
  );
}

/** Takes dragged songs in at the place under the pointer. */
function useQueueDrop() {
  const { player, dragging, songsOf, messages } = useApp();
  const placeUnder = (event: DragEvent) => {
    const { index, songs } = player.queue.value ?? { index: -1, songs: [] };
    // Next to the rows a song goes behind the last one.
    return Math.max(index + 1, placeBetweenRows(event, "place") ?? songs.length);
  };
  const accept = (event: DragEvent) => {
    if (!dragging.songs.value) return;
    event.preventDefault();
    dragging.queueTarget.value = placeUnder(event);
  };
  return {
    // The browser refuses a drop right after the pointer reached another row unless "dragenter" was accepted too.
    onDragEnter: accept,
    onDragOver: accept,
    onDragLeave: (event: DragEvent) => {
      if (!(event.currentTarget as Element).contains(event.relatedTarget as Node | null))
        dragging.queueTarget.value = null;
    },
    onDrop: async (event: DragEvent) => {
      const dragged = dragging.songs.value;
      if (!dragged) return;
      event.preventDefault();
      const place = placeUnder(event);
      dragging.end();
      if (dragged.queuePlace !== null) return player.move(dragged.queuePlace, place);
      const songs = dragged.place
        ? await messages.holdDuring(texts.readingSongs, songsOf(dragged.place))
        : dragged.songs;
      if (songs.length) player.insert(songs, place);
      else messages.say(texts.noSongsToAdd);
    },
  };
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
  const { player, dragging } = useApp();
  const { openSongMenu } = useMenus();
  const target = dragging.queueTarget.value;
  const first = Math.max(0, index - SONGS_BEFORE);
  const hidden = songs.length - (index + 1) - SONGS_AFTER;
  return (
    <>
      {songs.slice(first, index + 1 + SONGS_AFTER).map((song, offset) => {
        const place = first + offset;
        const play = () => player.choose(place);
        const remove = () => player.remove(place);
        const canRemove = place !== index;
        const state = place === index ? "current" : place < index ? "past" : "";
        const mark = dropMark(target, place);
        return (
          <div
            key={place}
            class={`small-row ${state} ${mark}`}
            tabIndex={-1}
            data-row="song"
            data-place={place}
            draggable
            onDragStart={(event) => dragging.start(event, { songs: [song], queuePlace: place > index ? place : null })}
            onMouseDown={focusRow}
            onDblClick={(event) => !isOnControl(event) && play()}
            onContextMenu={(event) =>
              openSongMenu(event, song, play, {
                more: canRemove ? [{ label: texts.removeFromQueue, run: remove }] : [],
              })
            }
          >
            <Cover address={song.cover} />
            <span class="main cut" title={`${song.title} · ${namesOf(song.artists)}`}>
              {song.title}
              <span class="by">
                <ArtistLinks artists={song.artists} />
              </span>
            </span>
            {canRemove && (
              <button
                type="button"
                class="hover-action"
                tabIndex={-1}
                title={texts.removeFromQueue}
                aria-label={texts.removeFromQueue}
                onClick={remove}
              >
                <Icon name="close" />
              </button>
            )}
            <span class="side">{song.seconds !== null && clock(song.seconds)}</span>
          </div>
        );
      })}
      {index + 1 >= songs.length && <p class="empty">{texts.queueEnd}</p>}
      {hidden > 0 && <p class="empty">{texts.queueMore(hidden)}</p>}
    </>
  );
}
