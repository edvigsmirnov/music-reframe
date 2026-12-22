import { batch, computed, type ReadonlySignal, signal } from "@preact/signals";
import type { PageLink } from "../page-link.ts";
import type { Place } from "../rules/places.ts";
import type { PageEvent, PlayerState } from "../shared/messages.ts";
import { readQueue } from "../youtube/queue.ts";
import type { Song } from "../youtube/types.ts";

/** The page's queue holds the playing song and this many after it; ours holds the whole order. */
const WINDOW_SONGS = 25;
/** With fewer songs left in the page's queue it is filled up again. */
const REFILL_BELOW = 10;
/** Later in a song, "previous" goes to its start. */
const RESTART_AFTER_SECONDS = 3;

/** Where songs were played from; without a place for songs that stand in no list of their own, such as search results. */
export type QueueSource = { title: string; place: Place | null };
export type Queue = {
  songs: Song[];
  index: number;
  /** The list the songs were played from; null for songs the page itself put there. */
  source: QueueSource | null;
};

const SILENT: PlayerState = {
  isPlaying: false,
  isAd: false,
  seconds: 0,
  durationSeconds: 0,
  volumePercent: 100,
  isMuted: false,
};

/** Our queue and the controls. Our queue leads; the page plays a window of it and tells which song it reached. */
export class Player {
  readonly queue: ReadonlySignal<Queue | null>;
  readonly state: ReadonlySignal<PlayerState>;
  readonly song: ReadonlySignal<Song | null>;
  /** Set when a song could not be started; the next start clears it. */
  readonly hasFailed: ReadonlySignal<boolean>;
  #queue = signal<Queue | null>(null);
  #state = signal(SILENT);
  #hasFailed = signal(false);
  /** The place in our queue after the last song the page's queue holds. */
  #windowEnd = 0;
  #link: PageLink;

  constructor(link: PageLink) {
    this.#link = link;
    this.queue = this.#queue;
    this.state = this.#state;
    this.hasFailed = this.#hasFailed;
    this.song = computed(() => {
      const queue = this.#queue.value;
      return queue?.songs[queue.index] ?? null;
    });
  }

  /** Makes the songs our queue and plays the one at `index`. Songs that are not available are left out. */
  async playFrom(songs: Song[], index: number, source: QueueSource): Promise<void> {
    const playable = songs.filter(({ isAvailable }) => isAvailable);
    const skipped = songs.slice(0, index).filter(({ isAvailable }) => !isAvailable).length;
    if (index - skipped < playable.length) await this.#start({ songs: playable, index: index - skipped, source });
  }

  /** Puts the whole list in place of its first part, which was played before the rest had arrived. */
  async extend(songs: Song[], source: QueueSource): Promise<void> {
    const queue = this.#queue.value;
    if (queue?.source !== source) return;
    const playable = songs.filter(({ isAvailable }) => isAvailable);
    const playing = queue.songs[queue.index]?.videoId;
    const isSamePlace = playable[queue.index]?.videoId === playing;
    const index = isSamePlace ? queue.index : playable.findIndex(({ videoId }) => videoId === playing);
    if (index < 0) return;
    this.#queue.value = { ...queue, songs: playable, index };
    this.#windowEnd = Math.min(this.#windowEnd, index + 1);
    await this.#refill();
  }

  /** Plays the song at a place of our queue. */
  async choose(index: number): Promise<void> {
    const queue = this.#queue.value;
    if (queue?.songs[index]) await this.#start({ ...queue, index });
  }

  async next(): Promise<void> {
    await this.choose((this.#queue.value?.index ?? 0) + 1);
  }

  async previous(): Promise<void> {
    const index = this.#queue.value?.index ?? 0;
    if (index === 0 || this.#state.value.seconds > RESTART_AFTER_SECONDS) await this.seek(0);
    else await this.choose(index - 1);
  }

  async togglePlaying(): Promise<void> {
    if (this.song.value) await this.#link.call("setPlaying", !this.#state.value.isPlaying);
  }

  async seek(seconds: number): Promise<void> {
    if (this.#state.value.isAd) return;
    this.#state.value = { ...this.#state.value, seconds };
    await this.#link.call("seek", { seconds });
  }

  /** Also turns the sound on, since whoever moves the volume wants to hear it. */
  async setVolume(percent: number): Promise<void> {
    if (this.#state.value.isMuted) await this.toggleMuted();
    this.#state.value = { ...this.#state.value, volumePercent: percent };
    await this.#link.call("setVolume", { percent });
  }

  async toggleMuted(): Promise<void> {
    await this.#link.call("setMuted", !this.#state.value.isMuted);
  }

  /** Takes in what the page tells. */
  async hear(event: PageEvent): Promise<void> {
    if (event.event === "player") this.#state.value = event.state;
    if (event.event === "song") await this.#follow(event.videoId);
    if (event.event === "songFailed" && event.videoId === this.song.value?.videoId) await this.next();
  }

  /** Takes over the songs that play in the page already, as after a visit to the normal page. */
  async takeOverPageQueue(): Promise<void> {
    const { items, index } = await this.#link.call("pageQueue", null);
    const songs = readQueue(JSON.parse(items));
    this.#windowEnd = songs.length;
    this.#queue.value = songs[index] ? { songs, index, source: null } : null;
  }

  async #start(queue: Queue) {
    const { songs, index } = queue;
    this.#windowEnd = Math.min(songs.length, index + 1 + WINDOW_SONGS);
    batch(() => {
      this.#queue.value = queue;
      this.#hasFailed.value = false;
      this.#state.value = { ...this.#state.value, seconds: 0, durationSeconds: songs[index]?.seconds ?? 0 };
    });
    const videoIds = songs.slice(index, this.#windowEnd).map(({ videoId }) => videoId);
    try {
      await this.#link.call("startSongs", { videoIds });
    } catch (error) {
      console.error("Music ReFrame could not start a song:", error);
      if (this.song.value?.videoId === videoIds[0]) this.#hasFailed.value = true;
    }
  }

  /** The page went to another song: usually our next one. */
  async #follow(videoId: string) {
    const queue = this.#queue.value;
    const index = queue ? placeOf(videoId, queue) : -1;
    if (!queue || index < 0) return this.takeOverPageQueue();
    this.#queue.value = { ...queue, index };
    await this.#refill();
  }

  async #refill() {
    const queue = this.#queue.value;
    if (!queue || this.#windowEnd >= queue.songs.length || this.#windowEnd - queue.index > REFILL_BELOW) return;
    const { songs, index } = queue;
    const end = Math.min(songs.length, index + 1 + WINDOW_SONGS);
    const videoIds = songs.slice(index + 1, end).map((song) => song.videoId);
    // When the page went on meanwhile, the news of that song fills it up.
    const isDone = await this.#link.call("setUpcoming", { playing: songs[index]?.videoId ?? "", videoIds });
    if (isDone) this.#windowEnd = end;
  }
}

/** The nearest place of the song, looking at the next one first, then the one before, then further on. */
function placeOf(videoId: string, { songs, index }: Queue): number {
  for (const near of [index + 1, index - 1]) if (songs[near]?.videoId === videoId) return near;
  const later = songs.findIndex((song, place) => place > index && song.videoId === videoId);
  return later >= 0 ? later : songs.findIndex((song) => song.videoId === videoId);
}
