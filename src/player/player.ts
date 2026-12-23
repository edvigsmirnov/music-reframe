import { batch, computed, type ReadonlySignal, signal } from "@preact/signals";
import type { PageLink } from "../page-link.ts";
import type { Place } from "../rules/places.ts";
import type { PageEvent, PlayerState } from "../shared/messages.ts";
import { readQueue } from "../youtube/queue.ts";
import type { Song } from "../youtube/types.ts";

/** The page's queue holds the playing song and this many after it; ours holds the whole order. */
const WINDOW_SONGS = 25;
/** With fewer songs left in the page's queue it is filled up again, and a radio is asked for more. */
const REFILL_BELOW = 10;
/** Later in a song, "previous" goes to its start. */
const RESTART_AFTER_SECONDS = 3;

/** Where songs were played from; without a place for songs that stand in no list of their own, such as search results. */
export type QueueSource = { title: string; place: Place | null };
/**
 * `listPlace` is the song's place in the list it was played from; null for a song the user added to the queue. `isNext`
 * marks an added song that plays before the list goes on.
 */
export type QueuedSong = Song & { listPlace: number | null; isNext?: boolean };
/** Gives songs that go on after the ones it gave before; none when it has ended. */
export type SongSupply = { more(): Promise<Song[]> };
export type Queue = {
  songs: QueuedSong[];
  index: number;
  /** The list the songs were played from; null for songs the page itself put there. */
  source: QueueSource | null;
  /** The radio that adds songs before the queue ends. */
  radio: SongSupply | null;
};

/** What repeats: nothing, the whole queue or the playing song. */
export type Repeat = "off" | "queue" | "one";
const NEXT_REPEAT: Record<Repeat, Repeat> = { off: "queue", queue: "one", one: "off" };

/** What the player asks the rest of the extension. */
export type PlayerNeeds = {
  /** Puts songs into a mixed order. */
  mix: (songs: QueuedSong[]) => QueuedSong[];
  /** Songs for after the last one of the queue; null lets the music stop there. */
  similarTo: (song: Song) => SongSupply | null;
  /** Hears of each song that starts. */
  onStart: (song: Song) => void;
};
const NO_NEEDS: PlayerNeeds = { mix: (songs) => songs, similarTo: () => null, onStart: () => {} };

const SILENT: PlayerState = {
  isPlaying: false,
  isAd: false,
  seconds: 0,
  durationSeconds: 0,
  volumePercent: 100,
  isMuted: false,
  hasCaptions: false,
  areCaptionsOn: false,
};

/** Our queue and the controls. Our queue leads; the page plays a window of it and tells which song it reached. */
export class Player {
  readonly queue: ReadonlySignal<Queue | null>;
  readonly state: ReadonlySignal<PlayerState>;
  readonly song: ReadonlySignal<Song | null>;
  readonly hasNext: ReadonlySignal<boolean>;
  readonly isShuffled: ReadonlySignal<boolean>;
  readonly repeat: ReadonlySignal<Repeat>;
  /** Set when a song could not be started; the next start clears it. */
  readonly hasFailed: ReadonlySignal<boolean>;
  #queue = signal<Queue | null>(null);
  #state = signal(SILENT);
  #hasFailed = signal(false);
  /** While a chosen song is being started, the page still plays the songs of before. */
  #startsUnderWay = 0;
  #isShuffled = signal(false);
  #repeat = signal<Repeat>("off");
  /** How many songs after the playing one the page's queue holds as ours has them; 0 when they differ. */
  #pageSongsAhead = 0;
  /** Counts the starts, so a radio that arrives late does not take the place of what was started after it. */
  #starts = 0;
  /** The songs the queue was started with while the rest of their list still arrives, else null. */
  #firstPart: Song[] | null = null;
  /** The whole list when it arrives after Clear, for Undo. */
  #lateList: Song[] | null = null;
  #isAskingForMore = false;
  #link: PageLink;
  #needs: PlayerNeeds;

  constructor(link: PageLink, needs: PlayerNeeds = NO_NEEDS) {
    this.#link = link;
    this.#needs = needs;
    this.queue = this.#queue;
    this.state = this.#state;
    this.hasFailed = this.#hasFailed;
    this.isShuffled = this.#isShuffled;
    this.repeat = this.#repeat;
    this.song = computed(() => {
      const queue = this.#queue.value;
      return queue?.songs[queue.index] ?? null;
    });
    this.hasNext = computed(() => this.#placeAway(1) !== null);
  }

  /**
   * Makes the songs our queue and plays the one at `index`; with shuffle on, the others follow in a mixed order. Songs
   * that are not available are left out. `isPartial` says that `extend` will bring the whole list.
   */
  async playFrom(songs: Song[], index: number, source: QueueSource, isPartial = false): Promise<void> {
    const playable = asListed(songs);
    const chosen = playable.findIndex(({ listPlace }) => (listPlace ?? 0) >= index);
    if (chosen < 0) return;
    this.#firstPart = isPartial ? songs : null;
    const queue = { songs: playable, index: chosen, source, radio: null };
    if (!this.#isShuffled.value) return this.#start(queue);
    const [first] = playable.splice(chosen, 1);
    if (first) await this.#start({ ...queue, songs: [first, ...this.#needs.mix(playable)], index: 0 });
  }

  /** Turns shuffle on and plays the songs in a mixed order. */
  async playShuffled(songs: Song[], source: QueueSource, isPartial = false): Promise<void> {
    this.#isShuffled.value = true;
    this.#firstPart = isPartial ? songs : null;
    const mixed = this.#needs.mix(asListed(songs));
    if (mixed.length) await this.#start({ songs: mixed, index: 0, source, radio: null });
  }

  /** Plays a radio. When it starts from the playing song, that song plays on. */
  async playRadio(radio: SongSupply, source: QueueSource, fromVideoId?: string): Promise<void> {
    const start = ++this.#starts;
    const songs = asListed(await radio.more());
    if (start !== this.#starts || !songs.length) return;
    this.#firstPart = null;
    const queue = this.#queue.value;
    const playing = queue?.songs[queue.index];
    if (!queue || !playing || playing.videoId !== fromVideoId) {
      return this.#start({ songs, index: 0, source, radio });
    }
    const others = songs.filter(({ videoId }) => videoId !== playing.videoId);
    this.#queue.value = {
      songs: [...queue.songs.slice(0, queue.index + 1), ...others],
      index: queue.index,
      source,
      radio,
    };
    await this.#replaceInPage();
  }

  /** Brings the whole list in place of its first part, which was played before the rest had arrived. */
  async extend(songs: Song[], source: QueueSource): Promise<void> {
    const queue = this.#queue.value;
    const firstPart = this.#firstPart;
    if (queue?.source !== source) return;
    if (!firstPart) {
      this.#lateList = songs;
      return;
    }
    this.#firstPart = null;
    const whole = asListed(songs);
    const { asked, listed, added } = this.#parts(queue);
    const goesOnAfterIt = firstPart.every(({ videoId }, place) => songs[place]?.videoId === videoId);
    if (this.#isShuffled.value) {
      const [known, waiting] = [firstPart, listed].map((some) => new Set(some.map(({ videoId }) => videoId)));
      const rest = whole.filter(({ videoId }) => waiting?.has(videoId) || !known?.has(videoId));
      return this.#setUpcoming([...asked, ...this.#needs.mix(rest), ...added]);
    }
    if (goesOnAfterIt) {
      const rest = whole.filter(({ listPlace }) => (listPlace ?? 0) >= firstPart.length);
      return this.#setUpcoming([...asked, ...listed, ...rest, ...added]);
    }
    // A sorted list has the late songs in between, so its order starts anew around the playing song.
    const playing = queue.songs[queue.index]?.videoId;
    const isSamePlace = whole[queue.index]?.videoId === playing;
    const index = isSamePlace ? queue.index : whole.findIndex(({ videoId }) => videoId === playing);
    if (index < 0) return;
    const upcoming = [...asked, ...whole.slice(index + 1), ...added];
    this.#queue.value = { ...queue, songs: whole.slice(0, index + 1), index };
    await this.#setUpcoming(upcoming);
  }

  /** Plays the song at a place of our queue. */
  async choose(index: number): Promise<void> {
    const queue = this.#queue.value;
    if (queue?.songs[index]) await this.#start({ ...queue, index });
  }

  async next(): Promise<void> {
    const place = this.#placeAway(1);
    if (place !== null) await this.choose(place);
  }

  async previous(): Promise<void> {
    const place = this.#placeAway(-1);
    if (place === null || this.#state.value.seconds > RESTART_AFTER_SECONDS) await this.seek(0);
    else await this.choose(place);
  }

  /** Puts songs right after the playing one, or at the end. With an empty queue they play at once. */
  async add(songs: Song[], where: "next" | "end"): Promise<void> {
    const queue = this.#queue.value;
    const isAtEnd = where === "end";
    await this.insert(songs, queue && isAtEnd ? queue.songs.length : (queue?.index ?? 0) + 1, isAtEnd);
  }

  /**
   * Puts songs before the one at `place`, never before the playing one. `isAtEnd` says that they go behind the list even
   * when nothing else comes next.
   */
  async insert(songs: Song[], place: number, isAtEnd = false): Promise<void> {
    const added = asListed(songs).map((song) => ({ ...song, listPlace: null }));
    if (!added.length) return;
    const queue = this.#queue.value;
    if (!queue) return this.#start({ songs: added, index: 0, source: null, radio: null });
    const upcoming = queue.songs.slice(queue.index + 1);
    const placeAhead = Math.max(0, place - queue.index - 1);
    const isNext = !isAtEnd && areAllNext(upcoming.slice(0, placeAhead));
    upcoming.splice(placeAhead, 0, ...added.map((song) => ({ ...song, isNext })));
    await this.#setUpcoming(upcoming);
  }

  /** Takes a song out of the queue. The playing one stays. */
  async remove(place: number): Promise<void> {
    const queue = this.#queue.value;
    if (!queue?.songs[place] || place === queue.index) return;
    const songs = queue.songs.toSpliced(place, 1);
    if (place > queue.index) return this.#setUpcoming(songs.slice(queue.index + 1));
    this.#queue.value = { ...queue, songs, index: queue.index - 1 };
  }

  /** Moves a song that comes next to before the one at `to`, never before the playing one. */
  async move(from: number, to: number): Promise<void> {
    const queue = this.#queue.value;
    const song = queue?.songs[from];
    if (!queue || !song || from <= queue.index) return;
    const upcoming = queue.songs.slice(queue.index + 1);
    const [fromAhead, toAhead] = [from - queue.index - 1, Math.max(0, to - queue.index - 1)];
    upcoming.splice(fromAhead, 1);
    // Taking the song out moves the places behind it by one.
    const placeAhead = toAhead > fromAhead ? toAhead - 1 : toAhead;
    const isNext = song.listPlace === null && areAllNext(upcoming.slice(0, placeAhead));
    upcoming.splice(placeAhead, 0, { ...song, isNext });
    await this.#setUpcoming(upcoming);
  }

  /** Takes out everything that comes next, and gives a way to bring it back. */
  async clearUpcoming(): Promise<{ count: number; undo: () => Promise<void> }> {
    const queue = this.#queue.value;
    if (!queue) return { count: 0, undo: async () => {} };
    const { radio, source } = queue;
    const removed = queue.songs.slice(queue.index + 1);
    const firstPart = this.#firstPart;
    this.#firstPart = null;
    this.#lateList = null;
    this.#queue.value = { ...queue, radio: null };
    await this.#setUpcoming([]);
    const undo = async () => {
      const now = this.#queue.value;
      if (now?.source !== source) return;
      this.#firstPart = firstPart;
      this.#queue.value = { ...now, radio };
      // Similar songs that joined the cleared queue go again; those the user added stay.
      const added = now.songs.slice(now.index + 1).filter(({ listPlace }) => listPlace === null);
      await this.#setUpcoming([...removed, ...added]);
      if (source && this.#lateList) await this.extend(this.#lateList, source);
    };
    return { count: removed.length, undo };
  }

  /** On, what comes next is mixed; off, it goes back to the order of its list. Songs asked for as next stay next. */
  async toggleShuffle(): Promise<void> {
    this.#isShuffled.value = !this.#isShuffled.value;
    const queue = this.#queue.value;
    if (!queue) return;
    const { asked, listed, added } = this.#parts(queue);
    const ordered = this.#isShuffled.value
      ? this.#needs.mix([...listed, ...added])
      : [...listed.toSorted((a, b) => (a.listPlace ?? 0) - (b.listPlace ?? 0)), ...added];
    await this.#setUpcoming([...asked, ...ordered]);
  }

  /** From off to the whole queue, to one song, and back to off. */
  async switchRepeat(): Promise<void> {
    this.#repeat.value = NEXT_REPEAT[this.#repeat.value];
    await this.#link.call("setRepeatOne", this.#repeat.value === "one");
    await this.#replaceInPage();
    await this.#askForMore();
  }

  /** Adds similar songs when the last song plays already; for the moment the user turns that on. */
  async continueAtEnd(): Promise<void> {
    await this.#askForMore();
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

  async toggleCaptions(): Promise<void> {
    await this.#link.call("setCaptions", !this.#state.value.areCaptionsOn);
  }

  /** Takes in what the page tells. */
  async hear(event: PageEvent): Promise<void> {
    if (event.event === "player") this.#state.value = event.state;
    if (event.event === "song") await this.#follow(event.videoId);
    if (event.event === "songFailed" && event.videoId === this.song.value?.videoId) {
      // Not around to the start of the queue, where songs that all fail would never come to an end.
      await this.choose((this.#queue.value?.index ?? 0) + 1);
    }
  }

  /** Takes over the songs that play in the page already, as after a visit to the normal page. */
  async takeOverPageQueue(): Promise<void> {
    const { items, index } = await this.#link.call("pageQueue", null);
    const songs = asListed(readQueue(JSON.parse(items)));
    this.#firstPart = null;
    this.#pageSongsAhead = songs.length - index - 1;
    this.#queue.value = songs[index] ? { songs, index, source: null, radio: null } : null;
  }

  /** The place `offset` songs away, or null past an end. Repeating the queue joins its ends. */
  #placeAway(offset: number): number | null {
    const queue = this.#queue.value;
    if (!queue) return null;
    const { length } = queue.songs;
    const place = queue.index + offset;
    if (this.#repeat.value === "queue") return (place + length) % length;
    return place >= 0 && place < length ? place : null;
  }

  /** What comes next, by its way into the queue: asked for before the list goes on, from the list, or added later. */
  #parts({ songs, index }: Queue) {
    const upcoming = songs.slice(index + 1);
    const firstOther = upcoming.findIndex(({ isNext }) => !isNext);
    const askedCount = firstOther < 0 ? upcoming.length : firstOther;
    const rest = upcoming.slice(askedCount);
    return {
      asked: upcoming.slice(0, askedCount),
      listed: rest.filter(({ listPlace }) => listPlace !== null),
      added: rest.filter(({ listPlace }) => listPlace === null),
    };
  }

  async #setUpcoming(upcoming: QueuedSong[]) {
    const queue = this.#queue.value;
    if (!queue) return;
    this.#queue.value = { ...queue, songs: [...queue.songs.slice(0, queue.index + 1), ...upcoming] };
    await this.#replaceInPage();
    await this.#askForMore();
  }

  async #start(queue: Queue) {
    this.#starts++;
    const song = queue.songs[queue.index];
    if (!song) return;
    batch(() => {
      this.#queue.value = queue;
      this.#hasFailed.value = false;
      this.#state.value = { ...this.#state.value, seconds: 0, durationSeconds: song.seconds ?? 0 };
    });
    this.#needs.onStart(song);
    const ahead = this.#songsAhead();
    this.#pageSongsAhead = ahead.length;
    this.#startsUnderWay++;
    try {
      await this.#link.call("startSongs", { videoIds: [song, ...ahead].map(({ videoId }) => videoId) });
    } catch (error) {
      console.error("Music ReFrame could not start a song:", error);
      if (this.song.value?.videoId === song.videoId) this.#hasFailed.value = true;
    } finally {
      this.#startsUnderWay--;
    }
    await this.#askForMore();
  }

  /** The songs the page needs after the playing one. */
  #songsAhead(): QueuedSong[] {
    const queue = this.#queue.value;
    if (!queue) return [];
    const { songs, index } = queue;
    if (this.#repeat.value !== "queue") return songs.slice(index + 1, index + 1 + WINDOW_SONGS);
    const places = Array.from({ length: WINDOW_SONGS }, (_, offset) => (index + 1 + offset) % songs.length);
    return places.flatMap((place) => songs[place] ?? []);
  }

  /** The page went to another song: usually our next one. */
  async #follow(videoId: string) {
    if (this.#startsUnderWay) return;
    const queue = this.#queue.value;
    const place = queue ? this.#placeOf(videoId, queue) : -1;
    const song = queue?.songs[place];
    if (!queue || !song) return this.takeOverPageQueue();
    const isNext = place === this.#placeAway(1);
    this.#queue.value = { ...queue, index: place };
    this.#needs.onStart(song);
    this.#pageSongsAhead = isNext ? this.#pageSongsAhead - 1 : 0;
    const isShort = this.#pageSongsAhead < REFILL_BELOW && this.#songsAhead().length > this.#pageSongsAhead;
    if (isShort) await this.#replaceInPage();
    await this.#askForMore();
  }

  /** The nearest place of the song, looking at the next one first, then the one before, then further on. */
  #placeOf(videoId: string, { songs, index }: Queue): number {
    for (const offset of [1, -1]) {
      const near = this.#placeAway(offset);
      if (near !== null && songs[near]?.videoId === videoId) return near;
    }
    const later = songs.findIndex((song, place) => place > index && song.videoId === videoId);
    return later >= 0 ? later : songs.findIndex((song) => song.videoId === videoId);
  }

  /** Gives the page what comes next in our queue. */
  async #replaceInPage() {
    this.#pageSongsAhead = 0;
    const playing = this.song.value;
    if (!playing) return;
    const ahead = this.#songsAhead();
    const videoIds = ahead.map(({ videoId }) => videoId);
    // When the page went on meanwhile, the news of that song fills it up.
    const isDone = await this.#link.call("setUpcoming", { playing: playing.videoId, videoIds });
    if (isDone) this.#pageSongsAhead = ahead.length;
  }

  /** Lets the radio go on before it runs out, or similar songs join when the last song plays. */
  async #askForMore() {
    const queue = this.#queue.value;
    const playing = queue?.songs[queue.index];
    if (!queue || !playing || this.#isAskingForMore || this.#repeat.value !== "off" || this.#firstPart) return;
    const left = queue.songs.length - queue.index - 1;
    const isDue = queue.radio ? left < REFILL_BELOW : left === 0;
    const radio = isDue && (queue.radio ?? this.#needs.similarTo(playing));
    if (!radio) return;
    this.#isAskingForMore = true;
    const hasChanged = () => {
      const now = this.#queue.value;
      return now?.source !== queue.source || now?.radio !== queue.radio;
    };
    let isForAnother = false;
    try {
      const songs = await radio.more();
      isForAnother = hasChanged();
      if (!isForAnother) await this.#join(songs, radio);
    } catch (error) {
      console.error("Music ReFrame could not read more songs of a radio:", error);
      isForAnother = hasChanged();
    } finally {
      this.#isAskingForMore = false;
    }
    // The queue of now could not ask while this request was under way.
    if (isForAnother) await this.#askForMore();
  }

  /** Puts the next songs of a radio at the end of the queue, without those it has already. */
  async #join(songs: Song[], radio: SongSupply) {
    const queue = this.#queue.value;
    if (!queue) return;
    const known = new Set(queue.songs.map(({ videoId }) => videoId));
    const added = songs.filter(({ videoId, isAvailable }) => isAvailable && !known.has(videoId));
    // Not the number of songs, which is lower than the last place once songs were removed.
    const firstPlace = Math.max(-1, ...queue.songs.map(({ listPlace }) => listPlace ?? -1)) + 1;
    const listed = added.map((song, offset) => ({ ...song, listPlace: firstPlace + offset }));
    // Without a new song the radio has come to its end.
    this.#queue.value = { ...queue, songs: [...queue.songs, ...listed], radio: added.length ? radio : null };
    if (added.length) await this.#replaceInPage();
  }
}

const areAllNext = (songs: QueuedSong[]) => songs.every(({ isNext }) => isNext);

/** The songs that can be played, each with its place in the list. */
const asListed = (songs: Song[]): QueuedSong[] =>
  songs.map((song, listPlace) => ({ ...song, listPlace, isNext: false })).filter(({ isAvailable }) => isAvailable);
