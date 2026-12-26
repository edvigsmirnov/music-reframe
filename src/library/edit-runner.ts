import { arrange, type Placing, planMoves } from "../rules/arranging.ts";
import { currentPlacing, insertedEntries, type Step, type StepCourse } from "../rules/edit-steps.ts";
import { RefusedRequest, UnreadableAnswer } from "../youtube/answer.ts";
import type { Entry, Song } from "../youtube/types.ts";
import type { CurrentIds } from "./current-ids.ts";
import type { Likes } from "./likes.ts";
import { OutdatedReadings } from "./outdated-readings.ts";
import type { Playlist, Playlists } from "./playlists.ts";
import type { YouTubeMusic } from "./youtube-music.ts";

const ROWS_PER_REQUEST = 50;
const MOVES_PER_REQUEST = 25;
const BETWEEN_WRITES_MS = 350;
/** For this long a playlist can read as it was before an edit. */
const READ_LAG_MS = 8_000;
const READ_AGAIN_MS = 700;
/** How often an order or a removal is planned again when the playlist changes meanwhile. */
const TRIES = 3;

export type Clock = { now(): number; wait(ms: number): Promise<void> };

export type RunnerParts = {
  youtube: YouTubeMusic;
  playlists: Playlists;
  likes: Likes;
  ids: CurrentIds;
  clock: Clock;
};

/** The edit was sent, but the playlist never showed it. */
export class EditNotShown extends Error {}

const idsOf = (entries: Entry[]) => entries.map(({ entryId }) => entryId);

function chunks<Item>(items: Item[], size: number): Item[][] {
  return Array.from({ length: Math.ceil(items.length / size) }, (_, index) =>
    items.slice(index * size, (index + 1) * size),
  );
}

/**
 * Carries out the steps of edits. A step compares the playlist with what it wants and does what is left, so a step that
 * was interrupted can run again. `save` is called with everything that is needed for that before a request is sent.
 */
export class EditRunner {
  #parts: RunnerParts;
  #lastWriteAt = Number.NEGATIVE_INFINITY;
  #editBeganAt = 0;
  #outdated = new OutdatedReadings(READ_LAG_MS);

  constructor(parts: RunnerParts) {
    this.#parts = parts;
  }

  /** Another tab or a phone may have changed the playlists since the edit before, so each edit reads them itself. */
  beginEdit() {
    this.#editBeganAt = this.#parts.clock.now();
  }

  async run(course: StepCourse, save: () => Promise<void>): Promise<void> {
    const run: { [Kind in Step["kind"]]: (course: StepCourse<Kind>, save: () => Promise<void>) => Promise<void> } = {
      insert: this.#insert,
      remove: this.#remove,
      arrange: this.#arrange,
      head: this.#changeHead,
      create: this.#create,
      delete: this.#delete,
      like: this.#like,
    };
    await (run[course.step.kind] as (course: StepCourse, save: () => Promise<void>) => Promise<void>)(course, save);
    course.isDone = true;
    await save();
  }

  /** Finds out what an interrupted step did after all, so that it can be taken back. */
  async settle(course: StepCourse): Promise<void> {
    if (course.isDone || !course.idsBefore) return;
    if (course.step.kind === "insert") await this.#findAdded(course as StepCourse<"insert">);
    if (course.step.kind === "create") await this.#findCreated(course as StepCourse<"create">);
    if (course.step.kind === "remove") await this.#keepRemoved(course as StepCourse<"remove">);
    if (course.step.kind === "delete") {
      const { playlistId } = course.step;
      const isDeleted = await this.#lookUntil(async () => !(await this.#isListed(playlistId)));
      if (!isDeleted) course.removed = null;
    }
  }

  /** Looks again until it is there, for as long as an answer can be from before the edit; false when it never is. */
  async #lookUntil(isThere: () => Promise<boolean>): Promise<boolean> {
    const { clock } = this.#parts;
    for (const end = clock.now() + READ_LAG_MS; ; await clock.wait(READ_AGAIN_MS)) {
      if (await isThere()) return true;
      if (clock.now() >= end) return false;
    }
  }

  async #findAdded(course: StepCourse<"insert">): Promise<void> {
    await this.#lookUntil(async () => {
      this.#matchAdded(course, (await this.#read(course.step.playlistId)).entries);
      return insertedEntries(course).every(({ entryId }) => course.newIds[entryId]);
    });
  }

  /** Leaves only the rows in `removed` that are gone. */
  async #keepRemoved(course: StepCourse<"remove">): Promise<void> {
    const planned = course.removed ?? [];
    await this.#lookUntil(async () => {
      const present = new Set(idsOf((await this.#read(course.step.playlistId)).entries));
      course.removed = planned.filter(({ entryId }) => !present.has(entryId));
      return course.removed.length === planned.length;
    });
  }

  #insert = async (course: StepCourse<"insert">, save: () => Promise<void>) => {
    const { step, newIds } = course;
    const { playlistId } = step;
    const before = await this.#readOnce(playlistId);
    course.idsBefore ??= idsOf(before.entries);
    this.#matchAdded(course, before.entries);
    if (!step.keepsRepeats) this.#leaveOutPresent(course, before.entries);
    const isMissing = ({ entryId }: Entry) => !newIds[entryId];
    await save();
    for (const some of chunks(insertedEntries(course).filter(isMissing), ROWS_PER_REQUEST)) {
      await this.#addSome(course, some);
      await save();
    }
    const addedIds = insertedEntries(course).map(({ entryId }) => newIds[entryId]);
    if (!addedIds.length) return;
    const after = await this.#readUntil(playlistId, ({ entries }) => {
      const present = new Set(idsOf(entries));
      return addedIds.every((id) => id !== undefined && present.has(id));
    });
    await this.#reach(step, after);
  };

  /** One song YouTube Music does not take refuses all of a request, so a refused one is split until that song is alone. */
  async #addSome(course: StepCourse<"insert">, entries: Entry[]): Promise<void> {
    const { playlistId } = course.step;
    try {
      const videoIds = entries.map(({ song }) => song.videoId);
      const added = await this.#write(() => this.#parts.youtube.addSongs(this.#playlistId(playlistId), videoIds));
      for (const [index, { entryId }] of entries.entries()) this.#learnRow(course, entryId, added[index] ?? "");
    } catch (error) {
      if (error instanceof RefusedRequest && error.isFinal) {
        // The playlist is gone, so every song would be refused.
        if (error.code === 404) throw error;
        if (entries.length === 1) {
          this.#leaveOutRefused(course, ...idsOf(entries));
          return;
        }
        const half = Math.ceil(entries.length / 2);
        await this.#addSome(course, entries.slice(0, half));
        await this.#addSome(course, entries.slice(half));
        return;
      }
      if (isSignInMissing(error)) throw error;
      // The songs may have arrived all the same. They are never sent twice: what does not show ends the edit.
      const isThere = ({ entryId }: Entry) => course.newIds[entryId] !== undefined;
      const shows = (playlist: Playlist) => {
        this.#matchAdded(course, playlist.entries);
        return entries.every(isThere);
      };
      await this.#readUntil(playlistId, shows).catch(() => {
        throw error;
      });
    }
  }

  #leaveOutRefused({ leftOut, refused }: Pick<StepCourse, "leftOut" | "refused">, ...ids: string[]) {
    leftOut.push(...ids);
    refused.push(...ids);
  }

  /** Recognises rows an earlier try added without hearing of it: rows that were not there before, with a missing song. */
  #matchAdded(course: StepCourse<"insert">, entries: Entry[]) {
    const known = new Set([...(course.idsBefore ?? []), ...Object.values(course.newIds)]);
    const unknown = entries.filter(({ entryId }) => !known.has(entryId));
    for (const { entryId, song } of insertedEntries(course)) {
      if (course.newIds[entryId]) continue;
      const index = unknown.findIndex((row) => row.song.videoId === song.videoId);
      const [row] = index < 0 ? [] : unknown.splice(index, 1);
      if (row) this.#learnRow(course, entryId, row.entryId);
    }
  }

  #leaveOutPresent(course: StepCourse<"insert">, entries: Entry[]) {
    const ownIds = new Set(Object.values(course.newIds));
    const present = new Set(entries.filter(({ entryId }) => !ownIds.has(entryId)).map(({ song }) => song.videoId));
    for (const { entryId, song } of insertedEntries(course)) {
      if (present.has(song.videoId) && !course.newIds[entryId]) course.leftOut.push(entryId);
      present.add(song.videoId);
    }
  }

  #learnRow({ step, newIds }: StepCourse<"insert">, id: string, newId: string) {
    newIds[id] = newId;
    this.#parts.ids.addRow(step.playlistId, id, newId);
  }

  #remove = async (course: StepCourse<"remove">, save: () => Promise<void>) => {
    const { playlistId, entries, onlyIfIn } = course.step;
    const row = this.#rowOf(playlistId);
    const wanted = new Set(entries.map(({ entryId }) => row(entryId)));
    const staying: string[] = [];
    if (onlyIfIn !== null) {
      // Of a large playlist only the start would be compared, which does not tell that every song is there.
      const target = await this.#readOnce(onlyIfIn, true);
      const arrived = new Set(target.entries.map(({ song }) => song.videoId));
      for (const { entryId, song } of entries) {
        if (!arrived.has(song.videoId) && wanted.delete(row(entryId))) staying.push(entryId);
      }
    }
    const isGone = ({ entries: rows }: Playlist) => !rows.some(({ entryId }) => wanted.has(entryId));
    let playlist = await this.#readOnce(playlistId);
    const present = new Set(idsOf(playlist.entries));
    course.leftOut = staying.filter((id) => present.has(row(id)));
    const rowsLeft = () => playlist.entries.filter(({ entryId }) => wanted.has(entryId));
    course.idsBefore ??= idsOf(playlist.entries);
    // Since an earlier try the other playlist can have lost songs or got them, so other rows stay and others go.
    const stayingIds = new Set(course.leftOut.map(row));
    const removed = (course.removed ?? []).filter(({ entryId }) => !stayingIds.has(entryId));
    const removedIds = new Set(idsOf(removed));
    course.removed = [...removed, ...rowsLeft().filter(({ entryId }) => !removedIds.has(entryId))];
    await save();
    for (let tries = 1; rowsLeft().length; tries++) {
      try {
        for (const some of chunks(rowsLeft(), ROWS_PER_REQUEST)) {
          await this.#write(() => this.#parts.youtube.removeRows(this.#playlistId(playlistId), some));
        }
        playlist = await this.#readUntil(playlistId, isGone);
      } catch (error) {
        playlist = await this.#lookAgain(playlistId, error, tries, isGone);
      }
    }
  };

  #arrange = async (course: StepCourse<"arrange">, save: () => Promise<void>) => {
    const playlist = await this.#readOnce(course.step.playlistId);
    course.idsBefore ??= idsOf(playlist.entries);
    await save();
    await this.#reach(course.step, playlist);
  };

  /** Moves rows until the playlist is in the order of the step. */
  async #reach({ playlistId, placing }: Extract<Step, { placing: Placing }>, start: Playlist): Promise<void> {
    const wantedOrder = (ids: string[]) => arrange(ids, currentPlacing(placing, this.#rowOf(playlistId)));
    let playlist = start;
    for (let tries = 1; ; tries++) {
      const current = idsOf(playlist.entries);
      const target = wantedOrder(current);
      const moves = planMoves(current, target);
      if (!moves.length) return;
      const isReached = ({ entries }: Playlist) => entries.every(({ entryId }, index) => entryId === target[index]);
      try {
        for (const some of chunks(moves, MOVES_PER_REQUEST)) {
          await this.#write(() => this.#parts.youtube.moveRows(this.#playlistId(playlistId), some));
        }
        playlist = await this.#readUntil(playlistId, isReached);
      } catch (error) {
        playlist = await this.#lookAgain(playlistId, error, tries, isReached);
      }
    }
  }

  /** The playlist for the next try of a removal or an order, which do no harm twice; throws when no try is left. */
  async #lookAgain(
    playlistId: string,
    error: unknown,
    tries: number,
    shows: (playlist: Playlist) => boolean,
  ): Promise<Playlist> {
    if (tries >= TRIES || isSignInMissing(error)) throw error;
    const isAnswered = error instanceof RefusedRequest || error instanceof EditNotShown;
    if (isAnswered) return this.#read(playlistId);
    // A request without an answer may have been carried out, which the playlist can show late.
    return this.#readUntil(playlistId, shows).catch(() => this.#read(playlistId));
  }

  #changeHead = async (course: StepCourse<"head">, save: () => Promise<void>) => {
    const { playlistId, change } = course.step;
    const { title, privacy } = await this.#readOnce(playlistId);
    course.headBefore ??= { title, privacy: privacy ?? "PRIVATE" };
    await save();
    await this.#write(() => this.#parts.youtube.changeHead(this.#playlistId(playlistId), change));
    await this.#readUntil(playlistId, (playlist) => {
      const isTitled = change.title === undefined || playlist.title === change.title;
      return isTitled && (change.privacy === undefined || playlist.privacy === change.privacy);
    });
  };

  #create = async (course: StepCourse<"create">, save: () => Promise<void>) => {
    const { youtube, playlists, ids } = this.#parts;
    const { playlistId, title, privacy } = course.step;
    if (course.idsBefore) await this.#findCreated(course);
    if (!course.newIds[playlistId]) {
      course.idsBefore = (await youtube.playlistList()).map(({ id }) => id);
      await save();
      try {
        course.newIds[playlistId] = await this.#write(() => youtube.createPlaylist(title, privacy));
      } catch (error) {
        if (error instanceof RefusedRequest) throw error;
        await this.#findCreated(course);
        if (!course.newIds[playlistId]) throw error;
      }
      ids.addPlaylist(playlistId, this.#createdId(course));
      await save();
    }
    const id = this.#createdId(course);
    await this.#readUntil(playlistId, () => true);
    await playlists.addToList({ id, title, cover: null, songCount: 0 });
  };

  #createdId = ({ newIds, step }: StepCourse<"create">) => newIds[step.playlistId] ?? step.playlistId;

  /** Looks in the library for the playlist of a request without an answer. */
  async #findCreated(course: StepCourse<"create">): Promise<void> {
    const { step, newIds, idsBefore } = course;
    if (newIds[step.playlistId]) return;
    const { youtube, ids } = this.#parts;
    await this.#lookUntil(async () => {
      const found = (await youtube.playlistList()).find(
        ({ id, title }) => title === step.title && !idsBefore?.includes(id),
      );
      if (!found) return false;
      newIds[step.playlistId] = found.id;
      ids.addPlaylist(step.playlistId, found.id);
      return true;
    });
  }

  #delete = async (course: StepCourse<"delete">, save: () => Promise<void>) => {
    const { youtube, playlists } = this.#parts;
    const { playlistId, onlyIfEmpty } = course.step;
    const id = this.#playlistId(playlistId);
    const isGone = (error: unknown) => error instanceof RefusedRequest && error.code === 404;
    try {
      // Read before each try, since songs can arrive between an interrupted one and the next.
      const { title, privacy, entries } = await this.#readOnce(playlistId, true);
      if (onlyIfEmpty && entries.length) {
        course.leftOut = [playlistId];
        return;
      }
      course.headBefore = { title, privacy: privacy ?? "PRIVATE" };
      course.idsBefore = idsOf(entries);
      course.removed = entries;
      await save();
      await this.#write(() => youtube.deletePlaylist(id));
    } catch (error) {
      // After an answer that never arrived the playlist can be gone already.
      if (!course.removed || !isGone(error)) throw error;
    }
    await playlists.removeFromList(id);
  };

  async #isListed(playlistId: string): Promise<boolean> {
    const id = this.#playlistId(playlistId);
    return (await this.#parts.youtube.playlistList()).some((playlist) => playlist.id === id);
  }

  #like = async (course: StepCourse<"like">, save: () => Promise<void>) => {
    const { likes } = this.#parts;
    const { songs, like } = course.step;
    course.likesBefore ??= Object.fromEntries(songs.map((song) => [song.videoId, likes.saved(song)]));
    await save();
    const sent: Song[] = [];
    try {
      for (const song of songs) {
        // Sent whatever like is known: the one kept with the edit is as old as the edit, and a like does no harm twice.
        if (course.leftOut.includes(song.videoId)) continue;
        try {
          await this.#write(() => likes.send(song, like));
          sent.push(song);
        } catch (error) {
          if (!(error instanceof RefusedRequest && error.isFinal)) throw error;
          this.#leaveOutRefused(course, song.videoId);
        }
      }
    } finally {
      // The copy of Liked Music is stored whole each time, so it takes over all likes at once.
      if (sent.length) await likes.keep(sent, like);
    }
  };

  #playlistId(id: string): string {
    return this.#parts.ids.playlist(id);
  }

  #rowOf(playlistId: string) {
    return (id: string) => this.#parts.ids.row(playlistId, id);
  }

  #read(playlistId: string): Promise<Playlist> {
    return this.#parts.playlists.readNow(this.#playlistId(playlistId));
  }

  /**
   * The playlist as it was read last in this edit; of a large one its start is enough unless `isWhole` is set. An answer
   * from before the last edit would undo nothing or lose a moved song, so the playlist is read again.
   */
  async #readOnce(playlistId: string, isWhole = false): Promise<Playlist> {
    const { clock, playlists } = this.#parts;
    let maxAgeMs = clock.now() - this.#editBeganAt;
    for (const end = clock.now() + READ_LAG_MS; ; await clock.wait(READ_AGAIN_MS)) {
      const isLast = clock.now() >= end;
      try {
        const playlist = await playlists.readNow(this.#playlistId(playlistId), { maxAgeMs, isWhole });
        if (isLast || !this.#outdated.includes(playlist, clock.now())) return this.#accept(playlist);
      } catch (error) {
        if (!(error instanceof UnreadableAnswer)) throw error;
        // A playlist that is gone reads as a page without contents, like one whose form changed.
        if (!(await this.#isListed(playlistId)))
          throw new RefusedRequest(`the playlist ${playlistId}, which is gone`, 404);
        if (isLast) throw error;
      }
      maxAgeMs = 0;
    }
  }

  #accept(playlist: Playlist): Playlist {
    this.#outdated.accept(playlist, this.#parts.clock.now());
    return playlist;
  }

  /** Reads the playlist until it shows an edit; throws when it does not in time. */
  async #readUntil(playlistId: string, shows: (playlist: Playlist) => boolean): Promise<Playlist> {
    const { clock } = this.#parts;
    for (const end = clock.now() + READ_LAG_MS; ; await clock.wait(READ_AGAIN_MS)) {
      const isLast = clock.now() >= end;
      try {
        const playlist = await this.#read(playlistId);
        if (shows(playlist)) return this.#accept(playlist);
      } catch (error) {
        // A playlist that was just made reads as a page without a playlist.
        if (isLast || !(error instanceof UnreadableAnswer)) throw error;
      }
      if (isLast) throw new EditNotShown(`YouTube Music does not show the edit of ${playlistId}`);
    }
  }

  async #write<Answer>(send: () => Promise<Answer>): Promise<Answer> {
    const { clock } = this.#parts;
    const rest = this.#lastWriteAt + BETWEEN_WRITES_MS - clock.now();
    if (rest > 0) await clock.wait(rest);
    try {
      return await send();
    } finally {
      this.#lastWriteAt = clock.now();
    }
  }
}

export const isSignInMissing = (error: unknown) => error instanceof RefusedRequest && error.isSignInMissing;
