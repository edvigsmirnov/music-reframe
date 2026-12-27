import { computed, type ReadonlySignal, type Signal, signal } from "@preact/signals";
import { type Albums, isAnswered } from "../library/albums.ts";
import type { Playlist, PlaylistState, Playlists } from "../library/playlists.ts";
import type { Problem } from "../library/youtube-music.ts";
import { type Copy, type CopyGroup, duplicateGroups, suggestedFirst } from "../rules/duplicates.ts";
import { ACROSS_ALL, type DuplicatesPlace, INSIDE_EACH } from "../rules/places.ts";
import type { Song } from "../youtube/types.ts";
import type { OwnRows } from "./edit-actions.ts";

type Parts = {
  playlists: Pick<
    Playlists,
    "list" | "playlist" | "open" | "read" | "readNow" | "refreshList" | "readList" | "readMissing"
  >;
  albums: Pick<Albums, "album" | "need">;
};

type GroupParts = {
  albums: Parts["albums"];
  /** The keys of the rows the user ticked, null while the user left the suggestion as it is. */
  choice: Signal<ReadonlySet<string> | null>;
  isTickedAtFirst: boolean;
  /** The playlists whose rows are known to be there still. */
  checkedIds: ReadonlySignal<ReadonlySet<string>>;
  /** True while the ticked rows are checked before a removal, so no tick may change. */
  isConfirming: ReadonlySignal<boolean>;
};

const albumIdOf = ({ entry: { song } }: Copy) => song.album?.id ?? null;

/** The rows of one song, of which the user keeps some. */
export class DuplicateGroup {
  readonly key: string;
  /** The copy suggested to keep comes first once the versions are compared; before that they stand in their order. */
  readonly copies: ReadonlySignal<Copy[]>;
  /** False while the releases of different versions are still read, so none can be suggested. */
  readonly isCompared: ReadonlySignal<boolean>;
  /** False until the versions are compared and the playlists of the copies are read once more, and during a removal check. */
  readonly canTick: ReadonlySignal<boolean>;
  /** The rows to remove. */
  readonly ticked: ReadonlySignal<ReadonlySet<Copy>>;
  #choice: Signal<ReadonlySet<string> | null>;

  constructor({ key, copies }: CopyGroup, { albums, choice, isTickedAtFirst, checkedIds, isConfirming }: GroupParts) {
    this.key = key;
    this.#choice = choice;
    const albumOf = (id: string) => albums.album(id).value;
    const isOneRecording = new Set(copies.map(({ entry }) => entry.song.videoId)).size === 1;
    this.isCompared = computed(
      () =>
        isOneRecording ||
        copies.every((copy) => {
          const id = albumIdOf(copy);
          return id === null || isAnswered(albumOf(id));
        }),
    );
    const songsOnRelease = ({ album }: Song) => (album?.id ? (albumOf(album.id).album?.songs.length ?? 0) : 0);
    this.copies = computed(() => (this.isCompared.value ? suggestedFirst(copies, songsOnRelease) : copies));
    this.canTick = computed(
      () =>
        !isConfirming.value &&
        this.isCompared.value &&
        copies.every(({ playlistId }) => checkedIds.value.has(playlistId)),
    );
    this.ticked = computed(() => {
      if (!this.canTick.value) return new Set<Copy>();
      const chosen = choice.value;
      if (chosen) return new Set(copies.filter((copy) => chosen.has(rowKeyOf(copy))));
      return new Set(isTickedAtFirst ? this.copies.value.slice(1) : []);
    });
  }

  toggle(copy: Copy) {
    const keys = new Set([...this.ticked.value].map(rowKeyOf));
    if (!keys.delete(rowKeyOf(copy))) keys.add(rowKeyOf(copy));
    this.#choice.value = keys;
  }
}

export const rowKeyOf = ({ playlistId, entry }: Copy) => `${playlistId} ${entry.entryId}`;

const byPlaylist = (copies: Copy[]): OwnRows[] =>
  [...Map.groupBy(copies, ({ playlistId }) => playlistId)].map(([playlistId, rows]) => ({
    playlistId,
    entries: rows.map(({ entry }) => entry),
  }));

/** The opened duplicates with what the user ticked in them, kept for the way back. */
export class DuplicatesView {
  readonly place: DuplicatesPlace;
  /** The playlist whose duplicates show, null for those of all own playlists. */
  readonly playlistId: string | null;
  readonly groups: ReadonlySignal<DuplicateGroup[]>;
  readonly tickedRows: ReadonlySignal<OwnRows[]>;
  readonly tickedCount: ReadonlySignal<number>;
  /** How many of the playlists are read, and how many could not be. */
  readonly reading: ReadonlySignal<{ done: number; failed: number; total: number }>;
  /** How many of the playlists with copies are read once more. */
  readonly checking: ReadonlySignal<{ done: number; total: number }>;
  /** Whether more of them can still be. */
  readonly isChecking: ReadonlySignal<boolean>;
  readonly problem: ReadonlySignal<Problem | null>;
  scrollTop = 0;
  /** True until the reading that begins with the opening has ended. */
  #isReading = signal(true);
  #isChecking = signal(false);
  /** True while the playlists of the ticked rows are read before a removal. */
  #isConfirming = signal(false);
  #readOne: (id: string) => Promise<void>;
  #running: Promise<void> | undefined;
  #readingAgain: Promise<void> | undefined;
  /** The playlists read since the opening. */
  #checkedIds = signal<ReadonlySet<string>>(new Set());
  /** Those and the ones that could not be read. */
  #triedIds = new Set<string>();
  #parts: Parts;
  #choices = new Map<string, Signal<ReadonlySet<string> | null>>();

  constructor(place: DuplicatesPlace, parts: Parts) {
    const { playlists, albums } = parts;
    this.place = place;
    this.#parts = parts;
    this.isChecking = computed(() => this.#isReading.value || this.#isChecking.value || this.#isConfirming.value);
    this.#readOne = (id) => playlists.open(id);
    this.playlistId = place.id === INSIDE_EACH || place.id === ACROSS_ALL ? null : place.id;
    const states = computed((): PlaylistState[] => {
      const ids = this.playlistId ? [this.playlistId] : (playlists.list.value ?? []).map(({ id }) => id);
      return ids.map((id) => playlists.playlist(id).value);
    });
    const isRead = ({ playlist, isComplete }: PlaylistState) => playlist !== null && isComplete;
    this.reading = computed(() => ({
      done: states.value.filter(isRead).length,
      // A lost connection ends the reading before every playlist had its turn.
      failed: states.value.filter((state) => !isRead(state) && (state.problem || !this.#isReading.value)).length,
      total: states.value.length,
    }));
    this.checking = computed(() => {
      const ids = this.#idsWithCopies();
      return { done: ids.filter((id) => this.#checkedIds.value.has(id)).length, total: ids.length };
    });
    this.problem = computed(() => states.value.find(({ problem }) => problem)?.problem ?? null);
    const isAcross = place.id === ACROSS_ALL;
    this.groups = computed(() => {
      const own = states.value.filter(isRead).map(({ playlist }) => playlist as Playlist);
      const found = duplicateGroups(
        own.filter(({ isOwn }) => isOwn),
        isAcross,
      );
      // The same song in two playlists is often wanted, so across playlists nothing is ticked at first.
      const shared = {
        albums,
        isTickedAtFirst: !isAcross,
        checkedIds: this.#checkedIds,
        isConfirming: this.#isConfirming,
      };
      return found.map((group) => new DuplicateGroup(group, { ...shared, choice: this.#choiceOf(group.key) }));
    });
    const ticked = computed(() => this.groups.value.flatMap((group) => [...group.ticked.value]));
    this.tickedCount = computed(() => ticked.value.length);
    this.tickedRows = computed(() => byPlaylist(ticked.value));
  }

  #choiceOf(key: string) {
    let choice = this.#choices.get(key);
    if (!choice) {
      choice = signal(null);
      this.#choices.set(key, choice);
    }
    return choice;
  }

  /**
   * Shows what is known and reads the missing playlists. Those with duplicates are read once more when their copy is not
   * fresh: a row that is gone meanwhile must not count as the one that stays.
   */
  open(): Promise<void> {
    const { playlists } = this.#parts;
    return this.#run(playlists.refreshList(), "open");
  }

  /** Reads the playlists again, whatever the age of their copies. */
  readAgain(): Promise<void> {
    this.#readingAgain ??= this.#readAllAgain().finally(() => {
      this.#readingAgain = undefined;
    });
    return this.#readingAgain;
  }

  async #readAllAgain() {
    // The reading of an opening takes fresh copies as they are, so it does not count.
    while (this.#running) await this.#running;
    await this.#run(this.#parts.playlists.readList(), "read");
  }

  /** Reads the playlists of the copies once more, one at a time; to be called again when more copies came up. */
  async checkCopies(): Promise<void> {
    // The run under way takes the others too.
    if (this.#isChecking.peek()) return;
    this.#isChecking.value = true;
    const nextId = () => this.#idsWithCopies().find((id) => !this.#triedIds.has(id));
    for (let id = nextId(); id; id = nextId()) await this.#check(id);
    this.#isChecking.value = false;
  }

  #run(readingList: Promise<void>, how: "open" | "read"): Promise<void> {
    this.#running ??= this.#read(readingList, how).finally(() => {
      this.#running = undefined;
      this.#isReading.value = false;
    });
    return this.#running;
  }

  async #read(readingList: Promise<void>, how: "open" | "read") {
    const { playlists } = this.#parts;
    this.#readOne = (id) => playlists[how](id);
    this.#isReading.value = true;
    this.#checkedIds.value = new Set();
    this.#triedIds.clear();
    if (this.playlistId) return this.#check(this.playlistId);
    await readingList;
    await this.checkCopies();
    await playlists.readMissing();
    await this.checkCopies();
  }

  async #check(id: string) {
    this.#triedIds.add(id);
    await this.#readOne(id);
    const { problem } = this.#parts.playlists.playlist(id).value;
    if (!problem) this.#checkedIds.value = new Set([...this.#checkedIds.value, id]);
  }

  /**
   * The ticked rows that may go. Their playlists are read in full first, since another device can have changed them: when
   * every copy that was to stay is gone, the others of that song stay. No row has a tick meanwhile, so a second call gives
   * none.
   */
  async confirmTicked(): Promise<OwnRows[]> {
    const songs = this.groups.value
      .map(({ copies, ticked }) => ({
        ticked: [...ticked.value],
        kept: copies.value.filter((copy) => !ticked.value.has(copy)),
      }))
      .filter(({ ticked }) => ticked.length);
    if (!songs.length) return [];
    const isThere = await this.#readInFull(songs.flatMap(({ ticked, kept }) => [...ticked, ...kept]));
    return byPlaylist(
      songs.flatMap(({ ticked, kept }) => (!kept.length || kept.some(isThere) ? ticked.filter(isThere) : [])),
    );
  }

  /** Reads the playlists of the copies and tells which copies are there; those of an unread playlist are not. */
  async #readInFull(copies: Copy[]): Promise<(copy: Copy) => boolean> {
    const videoIds = new Map<string, string>();
    const ids = new Set(copies.map(({ playlistId }) => playlistId));
    this.#isConfirming.value = true;
    this.#checkedIds.value = new Set([...this.#checkedIds.value].filter((id) => !ids.has(id)));
    for (const playlistId of ids) {
      // The state of the playlist tells why it could not be read.
      const playlist = await this.#parts.playlists.readNow(playlistId).catch(() => null);
      if (!playlist) continue;
      for (const [index, entry] of playlist.entries.entries())
        videoIds.set(rowKeyOf({ playlistId, entry, number: index + 1 }), entry.song.videoId);
      this.#checkedIds.value = new Set([...this.#checkedIds.value, playlistId]);
    }
    this.#isConfirming.value = false;
    return (copy) => videoIds.get(rowKeyOf(copy)) === copy.entry.song.videoId;
  }

  #idsWithCopies(): string[] {
    const copies = this.groups.value.flatMap((group) => group.copies.value);
    return [...new Set(copies.map(({ playlistId }) => playlistId))];
  }

  /** Asks for the releases of the songs, which tell the versions apart. */
  needAlbums() {
    const ids = this.groups.value.flatMap(({ copies }) => copies.peek().map(albumIdOf));
    this.#parts.albums.need(ids.filter((id) => id !== null));
  }
}
