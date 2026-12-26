import { computed, type ReadonlySignal, signal } from "@preact/signals";
import {
  changedRows,
  countLeftOut,
  type LeftOutCounts,
  reverseSteps,
  type Step,
  type StepCourse,
  showStep,
  startOf,
} from "../rules/edit-steps.ts";
import { RecordShelf, type RecordStore } from "../storage/storage.ts";
import { RefusedRequest, UnreadableAnswer } from "../youtube/answer.ts";
import type { Like, PlaylistInfo } from "../youtube/types.ts";
import { CurrentIds } from "./current-ids.ts";
import { type Clock, EditNotShown, EditRunner, isSignInMissing } from "./edit-runner.ts";
import type { Likes } from "./likes.ts";
import type { PlaylistState, Playlists } from "./playlists.ts";
import type { YouTubeMusic } from "./youtube-music.ts";

const KEPT_EDITS = 200;

/** Why an edit stopped. "closed" is one whose tab went away in the middle of it. */
export type EditProblem = "refused" | "signed out" | "unreachable" | "not shown" | "changed" | "closed";
export type EditState = "waiting" | "running" | "done" | "stopped" | "undone";

export type Edit = {
  id: string;
  /** What the user reads of it. */
  label: string;
  madeAt: number;
  state: EditState;
  problem: EditProblem | null;
  /** The tab that carries it out. */
  tab: string;
  courses: StepCourse[];
  /** The edit this one takes back; the history shows that one alone. */
  undoes: string | null;
  /** Another edit was made in place of this one, which the history therefore leaves out. */
  isReplaced: boolean;
  /** The user leaves it as it is after YouTube Music refused it or its undo. */
  isDismissed: boolean;
};

export type EditsParts = {
  youtube: YouTubeMusic;
  playlists: Playlists;
  likes: Likes;
  store: RecordStore;
  accountKey: string;
  /** Asks the page which account is signed in now. */
  askAccount: () => Promise<string | null>;
  /** Called when an edit stops before its end. */
  onStop: (edit: Edit) => void;
  /** Called when an edit is done except for some songs or a playlist that stays. */
  onLeftOut: (edit: Edit, counts: LeftOutCounts) => void;
  locks?: LockManager;
  clock?: Clock;
};

const realClock: Clock = {
  now: () => Date.now(),
  wait: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
};

const isUnfinished = ({ state }: Edit) => state === "waiting" || state === "running";

function problemOf(error: unknown): EditProblem {
  if (isSignInMissing(error)) return "signed out";
  if (error instanceof RefusedRequest && error.isFinal) return "refused";
  if (error instanceof EditNotShown) return "not shown";
  return error instanceof UnreadableAnswer ? "changed" : "unreachable";
}

/**
 * The edits of the user: shown at once, saved one after the other over all tabs, and kept so that each can be undone.
 * Every edit is stored before anything is sent, so a tab that closes in the middle loses nothing.
 */
export class Edits {
  /** The last one first, with those of other tabs as they were when they were last read. */
  readonly all: ReadonlySignal<readonly Edit[]>;
  #all = signal<readonly Edit[]>([]);
  /** The steps under way, the first one first, without those of an edit the user took back meanwhile. */
  #underWay = computed(() => {
    const unfinished = this.#all.value.filter((edit) => isUnfinished(edit) && !this.undoOf(edit));
    return unfinished
      .toReversed()
      .flatMap(({ courses }) => courses)
      .filter(({ isDone }) => !isDone);
  });
  /** The ids of the playlists that are deleted or being deleted. */
  readonly deletedPlaylists: ReadonlySignal<ReadonlySet<string>> = computed(() => {
    const standing = this.#all.value.filter((edit) => edit.state !== "undone" && !this.undoOf(edit));
    const deletions = standing.flatMap((edit) =>
      edit.courses.flatMap(({ step, isDone, leftOut }) =>
        step.kind === "delete" && (isDone || isUnfinished(edit)) && !leftOut.length ? [step.playlistId] : [],
      ),
    );
    return new Set(deletions.map((id) => this.#ids.playlist(id)));
  });
  #newTitles = computed(() => {
    const titles = new Map<string, string>();
    for (const { step } of this.#underWay.value) {
      if (step.kind === "head" && step.change.title !== undefined)
        titles.set(this.#ids.playlist(step.playlistId), step.change.title);
    }
    return titles;
  });
  #plannedLikes = computed(() => {
    const likes = new Map<string, Like>();
    for (const { step, leftOut } of this.#underWay.value) {
      if (step.kind !== "like") continue;
      for (const { videoId } of step.songs) if (!leftOut.includes(videoId)) likes.set(videoId, step.like);
    }
    return likes;
  });
  #ids = new CurrentIds();
  #tab: string = crypto.randomUUID();
  #isWorking = false;
  #isFollowingOthers = false;
  /** Those who wait for the end of an edit, by its id. */
  #finished = new Map<string, (() => void)[]>();
  /** The undos that are not stored yet, by the id of the edit they take back. */
  #beginningUndos = new Map<string, Promise<boolean>>();
  #runner: EditRunner;
  #parts: EditsParts;
  #locks: LockManager;
  #clock: Clock;
  #records: RecordShelf<Edit>;
  #lists: RecordShelf<string[]>;

  constructor(parts: EditsParts) {
    const { youtube, playlists, likes, store, accountKey } = parts;
    this.#parts = parts;
    this.#locks = parts.locks ?? navigator.locks;
    this.#clock = parts.clock ?? realClock;
    this.#records = new RecordShelf(store, `${accountKey}/edit/`, 1);
    this.#lists = new RecordShelf(store, `${accountKey}/`, 1);
    this.#runner = new EditRunner({ youtube, playlists, likes, ids: this.#ids, clock: this.#clock });
    this.all = this.#all;
    // Held for as long as the tab lives, which tells other tabs that its edits go on.
    this.#locks.request(this.#tabLock(this.#tab), () => new Promise(() => {}));
    playlists.showEditsWith({
      playlist: (id, state) => this.#show(id, state),
      list: (list) => this.#showList(list),
    });
    likes.showEditsWith((videoId) => this.#plannedLikes.value.get(videoId));
  }

  /** Reads the edits of all tabs. One that nobody carries out any more waits for the user's decision. */
  async load(): Promise<void> {
    const ids = (await this.#lists.read("edits")) ?? [];
    const stored = await this.#records.readMany(ids);
    const { held = [] } = await this.#locks.query();
    const locks = new Set(held.map(({ name }) => name));
    const own = this.#all.value.filter((edit) => this.#knowsBest(edit, stored.get(edit.id)));
    const ownIds = new Set(own.map(({ id }) => id));
    const others = [...stored.values()].filter(({ id }) => !ownIds.has(id));
    for (const edit of others) {
      if (!isUnfinished(edit) || locks.has(this.#tabLock(edit.tab))) continue;
      // The edit it takes back is stored as undone just before the undo itself as done.
      const isUndone = edit.undoes !== null && stored.get(edit.undoes)?.state === "undone";
      Object.assign(edit, isUndone ? { state: "done" } : { state: "stopped", problem: "closed" });
    }
    const all = [...own, ...others].toSorted((a, b) => b.madeAt - a.madeAt);
    // Ids lead from one to the next in the order of the edits, so those of all edits are learnt again.
    for (const edit of all.toReversed()) this.#learnIds(edit);
    this.#publish(all);
    if (others.some(isUnfinished) && locks.has(this.#turnLock)) this.#followOthers();
  }

  /** Whether this tab knows more of an edit than its record tells: it carries out the edit or its undo. */
  #knowsBest(edit: Edit, stored: Edit | undefined): boolean {
    const undo = this.undoOf(edit);
    if (undo && isUnfinished(undo) && undo.tab === this.#tab) return true;
    // A record that is missing or still unfinished could not be written.
    return (
      edit.tab === this.#tab && (isUnfinished(edit) || !stored || (isUnfinished(stored) && stored.tab === this.#tab))
    );
  }

  /** Reads the edits again once the tab that has the turn is done with its edit. */
  async #followOthers() {
    if (this.#isFollowingOthers) return;
    this.#isFollowingOthers = true;
    await this.#locks.request(this.#turnLock, async () => {});
    this.#isFollowingOthers = false;
    await this.load();
  }

  /** Shows an edit and carries it out after those before it. */
  async make(label: string, steps: Step[]): Promise<Edit> {
    return this.#add({ label, courses: steps.map(startOf), undoes: null });
  }

  /** Resolves when the edit has ended, one way or the other. */
  finished({ id }: Edit): Promise<Edit> {
    const find = () => this.#find(id);
    if (!isUnfinished(find())) return Promise.resolve(find());
    return new Promise((resolve) => {
      this.#finished.set(id, [...(this.#finished.get(id) ?? []), () => resolve(find())]);
    });
  }

  /**
   * Takes an edit back; false when another tab carries it out at the moment, which only that tab can stop. One that did
   * not begin is dropped; of one that stopped, what it did is taken back.
   */
  undo(edit: Edit, { isReplaced = false } = {}): Promise<boolean> {
    const { id } = edit;
    // A second press while the first one is being stored must not take the edit back twice.
    const begun = this.#beginningUndos.get(id) ?? this.#undo(id, isReplaced);
    this.#beginningUndos.set(id, begun);
    const forget = () => this.#beginningUndos.delete(id);
    begun.then(forget, forget);
    return begun;
  }

  async #undo(id: string, isReplaced: boolean): Promise<boolean> {
    const edit = await this.#findPresent(id);
    if (edit.state === "undone") return true;
    if (!this.isOwnOrEnded(edit)) return false;
    const undo = this.undoOf(edit);
    if (undo) {
      await this.finish(undo);
      return true;
    }
    if (edit.state === "waiting") {
      edit.isReplaced = isReplaced;
      await this.#end(edit, "undone", null);
      return true;
    }
    // What an edit did is known once it has ended, so the steps of an undo that waits for it are found then.
    const courses = edit.state === "done" ? reverseSteps(edit.courses).map(startOf) : [];
    await this.#add({ label: edit.label, courses, undoes: id });
    // The history leaves out a replaced edit, so it counts as one only once its undo is sure.
    edit.isReplaced = isReplaced;
    await this.#save(edit).catch((error) => console.error("Music ReFrame could not store an edit:", error));
    return true;
  }

  /** Carries out what is left of an edit that stopped. */
  async finish({ id }: Edit): Promise<void> {
    const edit = await this.#findPresent(id);
    if (edit.state !== "stopped") return;
    await this.#change(edit, { state: "waiting", problem: null, tab: this.#tab });
    // An undo that could not begin gives way.
    const undo = this.undoOf(edit);
    if (undo?.state === "stopped" && !undo.courses.length) await this.#end(undo, "undone", null);
    this.#work();
  }

  /** Leaves a refused edit as it is, so that it no longer waits for the user. */
  async dismiss({ id }: Edit): Promise<void> {
    await this.#change(await this.#findPresent(id), { isDismissed: true });
  }

  /** Whether this tab still has something to save. */
  get isBusy(): boolean {
    return this.#all.value.some((edit) => isUnfinished(edit) && edit.tab === this.#tab);
  }

  /** The undo of an edit while it is under way or stopped. */
  undoOf({ id }: Edit): Edit | undefined {
    return this.#all.value.find(({ undoes, state }) => undoes === id && state !== "done" && state !== "undone");
  }

  /** What was left out of an edit, or of its undo once it is taken back. */
  leftOutCounts(edit: Edit): LeftOutCounts {
    const undo = this.#all.value.find(({ undoes, state }) => undoes === edit.id && state === "done");
    return countLeftOut((undo ?? edit).courses);
  }

  /** False for an edit another tab carries out at the moment, which only that tab can take back. */
  isOwnOrEnded(edit: Edit): boolean {
    return !isUnfinished(edit) || edit.tab === this.#tab;
  }

  /** Whether an edit changed this playlist. */
  changes({ courses }: Edit, playlistId: string): boolean {
    return courses.some(({ step }) => "playlistId" in step && this.#ids.playlist(step.playlistId) === playlistId);
  }

  /** The id YouTube Music gave a playlist that was planned under another one. */
  currentPlaylist(plannedId: string): string {
    return this.#ids.playlist(plannedId);
  }

  /** The rows of a playlist that wait to be saved, by their ids. */
  savingRows(playlistId: string): ReadonlySet<string> {
    const courses = this.#shownCourses(playlistId);
    return new Set(courses.flatMap((course) => changedRows(course, this.#rowOf(course))));
  }

  #rowOf =
    ({ step }: StepCourse) =>
    (id: string) =>
      "playlistId" in step ? this.#ids.row(step.playlistId, id) : id;

  #show(playlistId: string, state: PlaylistState): PlaylistState {
    const courses = this.#shownCourses(playlistId);
    const { playlist } = state;
    if (!playlist || !courses.length) return state;
    let { entries, title, privacy } = playlist;
    for (const course of courses) {
      entries = showStep(entries, course, this.#rowOf(course));
      if (course.step.kind === "head") ({ title = title, privacy = privacy } = course.step.change);
    }
    return { ...state, playlist: { ...playlist, entries, title, privacy } };
  }

  /** The list of playlists with new names, and without those that are being deleted. */
  #showList(list: PlaylistInfo[]): PlaylistInfo[] {
    const deleted = this.deletedPlaylists.value;
    const titles = this.#newTitles.value;
    if (!deleted.size && !titles.size) return list;
    return list
      .filter(({ id }) => !deleted.has(id))
      .map((playlist) => ({ ...playlist, title: titles.get(playlist.id) ?? playlist.title }));
  }

  #shownCourses(playlistId: string): StepCourse[] {
    return this.#underWay.value.filter(
      ({ step }) => "playlistId" in step && this.#ids.playlist(step.playlistId) === playlistId,
    );
  }

  async #add(made: Pick<Edit, "label" | "courses" | "undoes">): Promise<Edit> {
    const id = crypto.randomUUID();
    const edit: Edit = {
      ...made,
      id,
      madeAt: this.#clock.now(),
      state: "waiting",
      problem: null,
      tab: this.#tab,
      isReplaced: false,
      isDismissed: false,
    };
    this.#publish([edit, ...this.#all.value]);
    try {
      await this.#records.write(id, edit);
      await this.#addToHistory(id);
    } catch (error) {
      // Without its record an interrupted edit could not be taken back, so it is not begun.
      this.#publish(this.#all.value.filter((each) => each !== edit));
      throw error;
    }
    this.#work();
    return edit;
  }

  async #work(): Promise<void> {
    if (this.#isWorking) return;
    this.#isWorking = true;
    const nextOne = () => this.#all.value.findLast(({ state, tab }) => state === "waiting" && tab === this.#tab);
    for (let edit = nextOne(); edit; edit = nextOne()) {
      const next = edit;
      await this.#locks.request(this.#turnLock, () => this.#run(next));
    }
    this.#isWorking = false;
  }

  async #run(edit: Edit): Promise<void> {
    // The user can take it back while another tab has the turn.
    if (edit.state !== "waiting") return;
    edit.state = "running";
    const save = () => this.#save(edit);
    try {
      await save();
      this.#runner.beginEdit();
      if ((await this.#parts.askAccount()) !== this.#parts.accountKey) throw new RefusedRequest("the account", 401);
      const undone = edit.undoes === null ? null : this.#find(edit.undoes);
      if (undone && !edit.courses.length) {
        for (const course of undone.courses) await this.#runner.settle(course);
        // The steps below name rows by their planned ids, which only this record leads to the present ones.
        await this.#save(undone);
        edit.courses = reverseSteps(undone.courses).map(startOf);
      }
      for (const course of edit.courses) if (!course.isDone) await this.#runner.run(course, save);
      const leftOut = countLeftOut(edit.courses);
      if (Object.values(leftOut).some(Boolean)) this.#parts.onLeftOut(edit, leftOut);
      if (undone) await this.#end(undone, "undone", null);
      await this.#end(edit, "done", null);
    } catch (error) {
      console.error(`Music ReFrame stopped the edit "${edit.label}":`, error);
      const problem = problemOf(error);
      await this.#end(edit, "stopped", problem);
      this.#parts.onStop(edit);
      if (problem === "refused") return;
      // The edits after it would fail the same way.
      const waiting = this.#all.value.filter(({ state, tab }) => state === "waiting" && tab === this.#tab);
      for (const each of waiting) await this.#end(each, "stopped", problem);
    }
  }

  async #end(edit: Edit, state: EditState, problem: EditProblem | null) {
    Object.assign(edit, { state, problem });
    await this.#save(edit).catch((error) => console.error("Music ReFrame could not store an edit:", error));
    const waiting = this.#finished.get(edit.id) ?? [];
    this.#finished.delete(edit.id);
    for (const tell of waiting) tell();
  }

  #find(id: string): Edit {
    const edit = this.#all.value.find((each) => each.id === id);
    if (!edit) throw new Error(`there is no edit ${id}`);
    return edit;
  }

  /** The edit as it stands now, which another tab may have finished or taken back. */
  async #findPresent(id: string): Promise<Edit> {
    const edit = this.#find(id);
    if (!(isUnfinished(edit) && edit.tab === this.#tab)) await this.load();
    return this.#find(id);
  }

  /** Changes an edit and stores it; an edit that cannot be stored stays as it was. */
  async #change(edit: Edit, change: Partial<Edit>) {
    const before = { ...edit };
    Object.assign(edit, change);
    try {
      await this.#save(edit);
    } catch (error) {
      this.#publish(this.#all.value.map((each) => (each === edit ? Object.assign(edit, before) : each)));
      throw error;
    }
  }

  async #save(edit: Edit) {
    this.#publish(this.#all.value);
    await this.#records.write(edit.id, edit);
  }

  /** The edits change in place while they run, so a new list tells of the change. */
  #publish(edits: readonly Edit[]) {
    this.#all.value = [...edits];
  }

  /** Several tabs add to one list, so one at a time reads and writes it. */
  async #addToHistory(id: string) {
    const { store, accountKey } = this.#parts;
    await this.#locks.request(`music-reframe history ${accountKey}`, async () => {
      const ids = [id, ...((await this.#lists.read("edits")) ?? [])];
      await this.#lists.write("edits", ids.slice(0, KEPT_EDITS));
      await store.remove(ids.slice(KEPT_EDITS).map((old) => `${accountKey}/edit/${old}`));
    });
  }

  #learnIds({ courses }: Edit) {
    for (const { step, newIds } of courses) {
      for (const [id, newId] of Object.entries(newIds)) {
        if (step.kind === "insert") this.#ids.addRow(step.playlistId, id, newId);
        if (step.kind === "create") this.#ids.addPlaylist(id, newId);
      }
    }
  }

  #tabLock = (tab: string) => `music-reframe tab ${tab}`;

  /** The tab that holds it carries out an edit. */
  get #turnLock() {
    return `music-reframe edits ${this.#parts.accountKey}`;
  }
}
