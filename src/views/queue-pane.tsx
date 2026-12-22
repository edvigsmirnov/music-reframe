import { clock } from "../rules/clock.ts";
import { useApp } from "../state/app.ts";
import { texts } from "../texts/en.ts";
import { Cover } from "./common.tsx";

const SONGS_BEFORE = 1;
const SONGS_AFTER = 100;

/** What plays and what comes next. A double click plays a song of it. */
export function QueuePane() {
  const { player } = useApp();
  const queue = player.queue.value;
  if (!queue) {
    return (
      <section class="queue" aria-label={texts.queue}>
        <p class="empty">{texts.queueEmpty}</p>
      </section>
    );
  }
  const { songs, index, source } = queue;
  const upcoming = songs.slice(index + 1);
  const seconds = upcoming.reduce((sum, song) => sum + (song.seconds ?? 0), 0);
  const first = Math.max(0, index - SONGS_BEFORE);
  const hidden = upcoming.length - SONGS_AFTER;
  return (
    <section class="queue" aria-label={texts.queue}>
      <div class="section-head">
        <span class="cut">
          <b>{texts.queue}</b>
          {texts.queueFacts(upcoming.length, seconds, source?.title ?? null)}
        </span>
      </div>
      <div class="section-body">
        {songs.slice(first, index + 1 + SONGS_AFTER).map((song, offset) => {
          const place = first + offset;
          const artists = song.artists.map(({ name }) => name).join(", ");
          return (
            <div
              key={place}
              class={`small-row ${place === index ? "current" : place < index ? "past" : ""}`}
              onDblClick={() => player.choose(place)}
            >
              <Cover address={song.cover} />
              <span class="main cut" title={`${song.title} · ${artists}`}>
                {song.title}
                <span>{artists}</span>
              </span>
              <span class="side">{song.seconds !== null && clock(song.seconds)}</span>
            </div>
          );
        })}
        {!upcoming.length && <p class="empty">{texts.queueEnd}</p>}
        {hidden > 0 && <p class="empty">{texts.queueMore(hidden)}</p>}
      </div>
    </section>
  );
}
