import { computed, type ReadonlySignal, signal } from "@preact/signals";
import type { Edit, EditProblem, Edits } from "../library/edits.ts";
import type { Playlist, Playlists } from "../library/playlists.ts";
import { arrange } from "../rules/arranging.ts";
import type { Step } from "../rules/edit-steps.ts";
import type { Sort } from "../rules/sorting.ts";
import { texts } from "../texts/en.ts";
import { MAX_TITLE_LETTERS } from "../youtube/edits.ts";
import type { Entry, Like, Privacy, Song } from "../youtube/types.ts";
import type { OpenLists } from "./open-lists.ts";
import type { RightSide } from "./right-side.ts";
import type { ScreenMessages } from "./screen-messages.ts";

type Parts = {
  edits: Edits;
  playlists: Playlists;
  lists: Pick<OpenLists, "isOpen">;
  right: RightSide;
  messages: ScreenMessages;
  likeOf: (song: Song) => Like;
  /** An order the way shuffle makes it. */
  shuffled: (entries: Entry[]) => Entry[];
};

/** Rows of an own playlist, which can therefore leave it. */
export type OwnRows = { playlistId: string; entries: Entry[] };

/** What was dropped on a playlist; `from` stands for songs that can leave their playlist. */
export type Dropped = { songs: Song[] | Promise<Song[]>; from: OwnRows | null };

export type Placed = { playlistId: string; videoIds: ReadonlySet<string> };

/** The id under which the history of all playlists opens; any other id is that of one playlist. */
export const ALL_EDITS = "all";

/** An edit as the history shows it, together with an undo that is under way or stopped. */
export type HistoryRow = {
  edit: Edit;
  state: "saving" | "saved" | "undoing" | "undone" | "stopped";
  problem: EditProblem | null;
  canUndo: boolean;
  canFinish: boolean;
};

/** Trying again is refused again, for example once the playlist is gone, so the user can leave such an edit as it is. */
export const canDismiss = ({ edit, state, problem }: HistoryRow) =>
  state === "stopped" && problem === "refused" && !edit.isDismissed;

export const waitsForUser = (row: HistoryRow) =>
  row.state === "stopped" && (row.problem !== "refused" || canDismiss(row));

/** The changes of playlists the user makes from anywhere on screen, each with a message and a way back. */
export class EditActions {
  /** The videos put into a playlist last, or found there already; that playlist marks them on the right. */
  readonly placed = signal<Placed | null>(null);
  /** The playlist on the right that is to scroll to its placed videos, until it has done so. */
  readonly scrollsToPlaced = signal<string | null>(null);
  readonly history: ReadonlySignal<HistoryRow[]>;
  readonly savingCount: ReadonlySignal<number>;
  readonly stoppedCount: ReadonlySignal<number>;
  #parts: Parts;

  constructor(parts: Parts) {
    this.#parts = parts;
    this.history = computed(() =>
      parts.edits.all.value.map((edit) => this.#historyRow(edit)).filter((row) => row !== null),
    );
    const isBeingSaved = ({ state }: HistoryRow) => state === "saving" || state === "undoing";
    this.savingCount = computed(() => this.history.value.filter(isBeingSaved).length);
    this.stoppedCount = computed(() => this.history.value.filter(waitsForUser).length);
  }

  #historyRow(edit: Edit): HistoryRow | null {
    const undo = this.#parts.edits.undoOf(edit);
    const isStopped = edit.state === "stopped" || undo?.state === "stopped";
    if (edit.undoes !== null || (edit.isReplaced && !isStopped)) return null;
    if (undo) {
      const state = undo.state === "stopped" ? "stopped" : "undoing";
      // An undo that could not begin gives way, so the edit itself can still be finished.
      const canFinish = edit.state === "stopped" && state === "stopped" && !undo.courses.length;
      return { edit, state, problem: undo.problem, canUndo: state === "stopped", canFinish };
    }
    const states = {
      waiting: "saving",
      running: "saving",
      done: "saved",
      stopped: "stopped",
      undone: "undone",
    } as const;
    return {
      edit,
      state: states[edit.state],
      problem: edit.problem,
      canUndo: edit.state !== "undone" && this.#parts.edits.isOwnOrEnded(edit),
      canFinish: edit.state === "stopped",
    };
  }

  /** Whether the user can change this playlist; false until it was read once. */
  isEditable(playlistId: string): boolean {
    return this.#playlist(playlistId)?.isOwn ?? false;
  }

  hasAll(playlistId: string, songs: Song[]): boolean {
    const present = new Set(this.#playlist(playlistId)?.entries.map(({ song }) => song.videoId));
    return songs.length > 0 && songs.every(({ videoId }) => present.has(videoId));
  }

  /**
   * Adds the songs that are not there yet, before a row or at the end. Rows of another own playlist can be moved
   * instead, which the message offers.
   */
  async add(
    asked: Song[] | Promise<Song[]>,
    playlistId: string,
    before: string | null = null,
    from: OwnRows | null = null,
  ): Promise<void> {
    const { messages } = this.#parts;
    const songs = await this.#whenRead(asked);
    if (!songs.length) return messages.say(texts.noSongsToAdd);
    const playlist = this.#playlist(playlistId);
    if (!playlist) return messages.close();
    const missing = missingIn(playlist, songs);
    this.#markPlaced(playlistId, songs);
    const moving = (addition: Edit | null) => {
      if (!from || from.playlistId === playlistId) return [];
      const run = async () => {
        if (addition && !(await this.#undo(addition, true))) return;
        // While the addition is still being saved, the playlist shows its songs, but they go with it.
        await this.#move(from, playlistId, before, missing);
      };
      return [{ label: texts.moveInstead, run }];
    };
    if (!missing.length) {
      if (!this.hasAll(playlistId, songs)) return messages.say(texts.nothingToAdd);
      return messages.say(texts.alreadyIn(playlist.title), ...this.#showing(playlistId), ...moving(null));
    }
    const present = new Set(playlist.entries.map(({ song }) => song.videoId));
    const askedIds = new Set(songs.map(({ videoId }) => videoId));
    const presentCount = [...askedIds].filter((id) => present.has(id)).length;
    const unavailableCount = askedIds.size - missing.length - presentCount;
    const label = texts.addedSongs(missing.length, playlist.title, presentCount, unavailableCount);
    const edit = await this.#make(label, [insertion(playlistId, missing, before)]);
    if (edit) messages.say(label, this.#undoing(edit), ...this.#showing(playlistId), ...moving(edit));
  }

  /**
   * Puts dropped songs before the row at `place`, or at the end for null. Rows of the same playlist go there; other songs
   * are added, or moved with `isMoving` when they can leave the playlist they come from.
   */
  async drop({ songs, from }: Dropped, playlistId: string, place: number | null, isMoving: boolean): Promise<void> {
    // The rows can change while the songs of an album are read, so the place is found first.
    const following = place === null ? [] : (this.#playlist(playlistId)?.entries.slice(place) ?? []);
    if (from?.playlistId === playlistId) {
      const moved = new Set(from.entries.map(({ entryId }) => entryId));
      return this.reorder(from, following.find(({ entryId }) => !moved.has(entryId))?.entryId ?? null);
    }
    const before = following[0]?.entryId ?? null;
    if (from && isMoving) return this.move(from, playlistId, before);
    return this.add(songs, playlistId, before, from);
  }

  /** Songs that are still read take a while, which a message tells until the next one. */
  async #whenRead(songs: Song[] | Promise<Song[]>): Promise<Song[]> {
    if (!Array.isArray(songs)) this.#parts.messages.hold(texts.readingSongs);
    return songs;
  }

  /** Adds the songs that are not there yet right after a row. */
  async addAfter(songs: Song[], playlistId: string, entryId: string): Promise<void> {
    const entries = this.#playlist(playlistId)?.entries ?? [];
    const index = entries.findIndex((entry) => entry.entryId === entryId);
    await this.add(songs, playlistId, (index >= 0 && entries[index + 1]?.entryId) || null);
  }

  /** Puts rows of one playlist into another. A song that is there already only leaves the first one. */
  async move(rows: OwnRows, playlistId: string, before: string | null = null): Promise<void> {
    await this.#move(rows, playlistId, before);
  }

  /** `added` holds the songs the other playlist is to get; without it, those it does not show. */
  async #move({ playlistId: sourceId, entries }: OwnRows, playlistId: string, before: string | null, added?: Song[]) {
    const [source, target] = [this.#playlist(sourceId), this.#playlist(playlistId)];
    if (!source || !target) return;
    const songs = entries.map(({ song }) => song);
    const missing = added ?? missingIn(target, songs);
    const arriving = new Set([...missing, ...target.entries.map(({ song }) => song)].map(({ videoId }) => videoId));
    const leaving = entries.filter(({ song }) => arriving.has(song.videoId));
    this.#markPlaced(playlistId, songs);
    if (!leaving.length) return this.#parts.messages.say(texts.nothingToAdd);
    const steps: Step[] = [
      ...(missing.length ? [insertion(playlistId, missing, before)] : []),
      { kind: "remove", playlistId: sourceId, entries: leaving, onlyIfIn: playlistId },
    ];
    const label = texts.movedSongs(leaving.length, source.title, target.title);
    const edit = await this.#make(label, steps);
    if (edit) this.#parts.messages.say(label, this.#undoing(edit), ...this.#showing(playlistId));
  }

  async remove({ playlistId, entries }: OwnRows): Promise<void> {
    const playlist = this.#playlist(playlistId);
    if (!playlist || !entries.length) return;
    await this.#makeAndSay(texts.removedSongs(entries.length, playlist.title), [removal(playlistId, entries)]);
  }

  /** Removes rows of several playlists as one edit. */
  async removeCopies(rows: OwnRows[]): Promise<void> {
    const filled = rows.filter(({ entries }) => entries.length);
    const [first] = filled;
    if (!first) return;
    const count = filled.reduce((sum, { entries }) => sum + entries.length, 0);
    const title = filled.length === 1 ? (this.#playlist(first.playlistId)?.title ?? null) : null;
    const label = texts.removedDuplicates(count, title, filled.length);
    await this.#makeAndSay(
      label,
      filled.map(({ playlistId, entries }) => removal(playlistId, entries)),
    );
  }

  /** Puts rows before another row of the same playlist, or at the end. */
  async reorder({ playlistId, entries }: OwnRows, before: string | null): Promise<void> {
    const playlist = this.#playlist(playlistId);
    if (!playlist || !entries.length) return;
    const ids = entries.map(({ entryId }) => entryId);
    const order = playlist.entries.map(({ entryId }) => entryId);
    if (arrange(order, { ids, before }).every((id, index) => id === order[index])) return;
    this.#markPlaced(
      playlistId,
      entries.map(({ song }) => song),
    );
    const step: Step = { kind: "arrange", playlistId, placing: { ids, before } };
    await this.#makeAndSay(texts.reorderedSongs(ids.length, playlist.title), [step]);
  }

  /** Puts rows first or last in their playlist. */
  async moveToEdge(rows: OwnRows, edge: "top" | "end"): Promise<void> {
    const moved = new Set(rows.entries.map(({ entryId }) => entryId));
    const first = this.#playlist(rows.playlistId)?.entries.find(({ entryId }) => !moved.has(entryId));
    await this.reorder(rows, edge === "top" ? (first?.entryId ?? null) : null);
  }

  /** Saves the order a playlist is sorted in on screen; false when it could not be stored. */
  saveSorting(playlistId: string, order: string[], sort: Sort): Promise<boolean> {
    return this.#saveOrder(playlistId, order, (title) => texts.savedSorting(title, sort));
  }

  async reverse(playlistId: string): Promise<void> {
    const entries = this.#playlist(playlistId)?.entries ?? [];
    await this.#saveOrder(playlistId, idsOf(entries).reverse(), texts.reversedPlaylist);
  }

  async shuffle(playlistId: string): Promise<void> {
    const entries = this.#parts.shuffled(this.#playlist(playlistId)?.entries ?? []);
    await this.#saveOrder(playlistId, idsOf(entries), texts.shuffledPlaylist);
  }

  async #saveOrder(playlistId: string, order: string[], labelFor: (title: string) => string): Promise<boolean> {
    const playlist = this.#playlist(playlistId);
    if (!playlist) return false;
    const current = idsOf(playlist.entries);
    if (arrange(current, { order }).every((id, index) => id === current[index])) {
      this.#parts.messages.say(texts.alreadyInOrder(playlist.title));
      return true;
    }
    return this.#makeAndSay(labelFor(playlist.title), [{ kind: "arrange", playlistId, placing: { order } }]);
  }

  /**
   * Makes a private playlist, with songs or, without `asked`, empty. With `from`, the songs leave the playlist they come
   * from. Gives the id once YouTube Music has the playlist, null when it does not.
   */
  async create(
    typed: string,
    asked: Song[] | Promise<Song[]> | null = null,
    from: OwnRows | null = null,
  ): Promise<string | null> {
    const title = typed.slice(0, MAX_TITLE_LETTERS);
    const planned = `planned-${crypto.randomUUID()}`;
    const songs = await this.#whenRead(asked ?? []);
    const available = songsOnce(songs);
    if (asked && !available.length) {
      this.#parts.messages.say(songs.length ? texts.nothingToAdd : texts.noSongsToAdd);
      return null;
    }
    const steps: Step[] = [{ kind: "create", playlistId: planned, title, privacy: "PRIVATE" }];
    if (available.length) steps.push(insertion(planned, available, null));
    let label = texts.createdPlaylist(title, available.length);
    const source = from && this.#playlist(from.playlistId);
    if (from && source) {
      const leaving = from.entries.filter(({ song }) => song.isAvailable);
      steps.push({ kind: "remove", playlistId: from.playlistId, entries: leaving, onlyIfIn: planned });
      label = texts.movedSongs(leaving.length, source.title, title);
    }
    const edit = await this.#make(label, steps);
    if (!edit) return null;
    const { edits, messages, right } = this.#parts;
    const whenMade = async () => {
      const { state } = await edits.finished(edit);
      return state === "done" ? edits.currentPlaylist(planned) : null;
    };
    const show = async () => {
      const id = await whenMade();
      if (id) right.open({ kind: "playlist", id });
    };
    messages.say(label, this.#undoing(edit), ...(available.length ? [{ label: texts.show, run: show }] : []));
    return whenMade();
  }

  async rename(playlistId: string, title: string): Promise<void> {
    const before = this.#playlist(playlistId)?.title;
    if (before === undefined || before === title) return;
    await this.#makeAndSay(texts.renamedPlaylist(before, title), [{ kind: "head", playlistId, change: { title } }]);
  }

  async setPrivacy(playlistId: string, privacy: Privacy): Promise<void> {
    const playlist = this.#playlist(playlistId);
    if (!playlist || playlist.privacy === privacy) return;
    const label = texts.changedPrivacy(playlist.title, texts.privacies[privacy]);
    await this.#makeAndSay(label, [{ kind: "head", playlistId, change: { privacy } }]);
  }

  async delete(playlistId: string): Promise<void> {
    const playlist = this.#playlist(playlistId);
    if (!playlist) return;
    await this.#makeAndSay(texts.deletedPlaylist(playlist.title), [{ kind: "delete", playlistId, onlyIfEmpty: false }]);
  }

  async likeAll(songs: Song[], like: Like): Promise<void> {
    const changing = songsOnce(songs).filter((song) => this.#parts.likeOf(song) !== like);
    if (!changing.length) return;
    const labels = { like: texts.likedSongs, dislike: texts.dislikedSongs, none: texts.unlikedSongs };
    await this.#makeAndSay(labels[like](changing.length), [{ kind: "like", songs: changing, like }]);
  }

  async undo(edit: Edit): Promise<void> {
    if (await this.#undo(edit, false)) this.#parts.messages.say(texts.undone(edit.label));
  }

  /** False when the edit cannot be taken back now, which a message then says. */
  async #undo(edit: Edit, isReplaced: boolean): Promise<boolean> {
    const { edits, messages } = this.#parts;
    const stored = await this.#store(() => edits.undo(edit, { isReplaced }));
    if (stored && !stored.result) messages.say(texts.savedByOtherTab(edit.label));
    return stored?.result ?? false;
  }

  async finish(edit: Edit): Promise<void> {
    await this.#store(() => this.#parts.edits.finish(edit));
  }

  async dismiss(edit: Edit): Promise<void> {
    await this.#store(() => this.#parts.edits.dismiss(edit));
  }

  async #makeAndSay(label: string, steps: Step[]): Promise<boolean> {
    const edit = await this.#make(label, steps);
    if (edit) this.#parts.messages.say(label, this.#undoing(edit));
    return edit !== null;
  }

  async #make(label: string, steps: Step[]): Promise<Edit | null> {
    const stored = await this.#store(() => this.#parts.edits.make(label, steps));
    return stored?.result ?? null;
  }

  /** Null when the browser cannot store what `change` does, which a message then says. */
  async #store<Result>(change: () => Promise<Result>): Promise<{ result: Result } | null> {
    try {
      return { result: await change() };
    } catch (error) {
      console.error("Music ReFrame could not store an edit:", error);
      this.#parts.messages.say(texts.editNotStored);
      return null;
    }
  }

  #undoing = (edit: Edit) => ({ label: texts.undo, run: () => void this.undo(edit) });

  /** The button that leads to a playlist out of sight. */
  #showing(playlistId: string) {
    const { lists, right } = this.#parts;
    if (lists.isOpen({ kind: "playlist", id: playlistId })) return [];
    const show = () => {
      right.open({ kind: "playlist", id: playlistId });
      this.scrollsToPlaced.value = playlistId;
    };
    return [{ label: texts.show, run: show }];
  }

  #markPlaced(playlistId: string, songs: Song[]) {
    this.placed.value = { playlistId, videoIds: new Set(songs.map(({ videoId }) => videoId)) };
  }

  #playlist(id: string): Playlist | null {
    return this.#parts.playlists.playlist(id).value.playlist;
  }
}

const idsOf = (entries: Entry[]) => entries.map(({ entryId }) => entryId);

/** Songs that can be added, each once. */
function songsOnce(songs: Song[]): Song[] {
  const byId = new Map(songs.filter(({ isAvailable }) => isAvailable).map((song) => [song.videoId, song]));
  return [...byId.values()];
}

function missingIn({ entries }: Playlist, songs: Song[]): Song[] {
  const present = new Set(entries.map(({ song }) => song.videoId));
  return songsOnce(songs).filter(({ videoId }) => !present.has(videoId));
}

function insertion(playlistId: string, songs: Song[], before: string | null): Step {
  const entries = songs.map((song) => ({ entryId: `planned-${crypto.randomUUID()}`, song }));
  const placing = { ids: entries.map(({ entryId }) => entryId), before };
  return { kind: "insert", playlistId, entries, placing, keepsRepeats: false };
}

const removal = (playlistId: string, entries: Entry[]): Step => ({
  kind: "remove",
  playlistId,
  entries,
  onlyIfIn: null,
});
