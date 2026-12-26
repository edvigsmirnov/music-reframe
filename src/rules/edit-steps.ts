import type { HeadChange } from "../youtube/edits.ts";
import type { Entry, Like, Privacy, Song } from "../youtube/types.ts";
import { arrange, type Placing } from "./arranging.ts";

export type PlaylistHead = { title: string; privacy: Privacy };

/**
 * One part of an edit, carried out in one playlist. Rows and playlists that do not exist yet have planned ids; what
 * YouTube Music calls them is known once they are made.
 */
export type Step =
  /** `keepsRepeats` also adds songs the playlist has already. */
  | { kind: "insert"; playlistId: string; entries: Entry[]; placing: Placing; keepsRepeats: boolean }
  /** With `onlyIfIn` a row stays unless that playlist has its song, so that a move loses nothing. */
  | { kind: "remove"; playlistId: string; entries: Entry[]; onlyIfIn: string | null }
  | { kind: "arrange"; playlistId: string; placing: Placing }
  | { kind: "head"; playlistId: string; change: HeadChange }
  | ({ kind: "create"; playlistId: string } & PlaylistHead)
  /** With `onlyIfEmpty` a playlist that has songs stays. */
  | { kind: "delete"; playlistId: string; onlyIfEmpty: boolean }
  | { kind: "like"; songs: Song[]; like: Like };

/** A step with what is known of its course: enough to go on after an interruption and to take it back. */
export type StepCourse<Kind extends Step["kind"] = Step["kind"]> = {
  step: Extract<Step, { kind: Kind }>;
  isDone: boolean;
  /** The ids that were there before: the rows of the playlist, or the playlists of the library for a new one. */
  idsBefore: string[] | null;
  /** YouTube's ids of what the step made, by the planned ids. */
  newIds: Record<string, string>;
  /**
   * Planned rows that were there already or could not be added, rows that stay because the other playlist does not have
   * their song, songs that could not be liked, and a playlist that stays because it has songs.
   */
  leftOut: string[];
  /** The rows a removal takes away, or all rows of a deleted playlist. */
  removed: Entry[] | null;
  headBefore: PlaylistHead | null;
  likesBefore: Record<string, Like> | null;
  /** Those of `leftOut` that YouTube Music did not take. */
  refused: string[];
};

export const startOf = (step: Step): StepCourse => ({
  step,
  isDone: false,
  idsBefore: null,
  newIds: {},
  leftOut: [],
  removed: null,
  headBefore: null,
  likesBefore: null,
  refused: [],
});

/**
 * How many songs were left out: `refused` counts those YouTube Music did not take, `staying` the others that were not
 * moved because the other playlist does not have them. `keptPlaylists` counts playlists that were not deleted because
 * they have songs.
 */
export type LeftOutCounts = { refused: number; staying: number; keptPlaylists: number };

export function countLeftOut(courses: readonly StepCourse[]): LeftOutCounts {
  const counts: LeftOutCounts = { refused: 0, staying: 0, keptPlaylists: 0 };
  const refusedSongs = new Set<string>();
  for (const { step, leftOut, refused } of courses) {
    counts.refused += refused.length;
    if (step.kind === "insert") {
      for (const { entryId, song } of step.entries) if (refused.includes(entryId)) refusedSongs.add(song.videoId);
    }
    if (step.kind === "remove") {
      const staying = step.entries.filter(({ entryId }) => leftOut.includes(entryId));
      counts.staying += staying.filter(({ song }) => !refusedSongs.has(song.videoId)).length;
    }
    if (step.kind === "delete") counts.keptPlaylists += leftOut.length;
  }
  return counts;
}

/** Leads from the id a row or playlist was planned or known with to the one it has. */
export type CurrentId = (id: string) => string;

export function currentPlacing(placing: Placing, currentId: CurrentId): Placing {
  if ("order" in placing) return { order: placing.order.map(currentId) };
  const ids = placing.ids.map(currentId);
  if ("asIn" in placing) return { ids, asIn: placing.asIn.map(currentId) };
  return { ids, before: placing.before && currentId(placing.before) };
}

/** The rows an insertion still adds, or added already. */
export const insertedEntries = ({ step, leftOut }: StepCourse<"insert">) => {
  const leftOutIds = new Set(leftOut);
  return step.entries.filter(({ entryId }) => !leftOutIds.has(entryId));
};

export function arrangeEntries(entries: Entry[], placing: Placing): Entry[] {
  const byId = new Map(entries.map((entry) => [entry.entryId, entry]));
  return arrange([...byId.keys()], placing).map((id) => byId.get(id) as Entry);
}

/** The rows of a playlist as they are once the step is done; a list that shows the step already stays as it is. */
export function showStep(entries: Entry[], course: StepCourse, currentId: CurrentId): Entry[] {
  const { step } = course;
  switch (step.kind) {
    case "insert": {
      const present = new Set(entries.map(({ entryId }) => entryId));
      const added = insertedEntries(course as StepCourse<"insert">)
        .map((entry) => ({ ...entry, entryId: currentId(entry.entryId) }))
        .filter(({ entryId }) => !present.has(entryId));
      return arrangeEntries([...entries, ...added], currentPlacing(step.placing, currentId));
    }
    case "remove": {
      const removed = new Set(step.entries.map(({ entryId }) => currentId(entryId)));
      return entries.filter(({ entryId }) => !removed.has(entryId));
    }
    case "arrange":
      return arrangeEntries(entries, currentPlacing(step.placing, currentId));
    default:
      return entries;
  }
}

/** The rows a step changes, by their present ids; a whole order changes none in particular. */
export function changedRows({ step }: StepCourse, currentId: CurrentId): string[] {
  if (step.kind === "insert") return step.entries.map(({ entryId }) => currentId(entryId));
  if (step.kind === "arrange" && "ids" in step.placing) return step.placing.ids.map(currentId);
  return [];
}

/**
 * The planned id of a row that returns with its deleted playlist. Its old id can belong to another row there, since
 * YouTube Music gives each playlist the same row ids in the order the rows are added.
 */
export const returningId = (id: string) => (id.startsWith("planned-") ? id : `planned-again-${id}`);

/** The steps that take back what the given ones did, the last one first. Changes made since stay. */
export const reverseSteps = (courses: readonly StepCourse[]): Step[] =>
  courses.toReversed().flatMap((course) => reverseStep(course, courses));

/** The playlists that songs were moved from into this one, by the songs' video ids. */
function sourcesOf(targetId: string, courses: readonly StepCourse[]): Map<string, string> {
  const sources = new Map<string, string>();
  for (const { step, removed } of courses) {
    if (step.kind !== "remove" || step.onlyIfIn !== targetId) continue;
    for (const { song } of removed ?? []) sources.set(song.videoId, step.playlistId);
  }
  return sources;
}

/** `courses` are those of the whole edit. */
function reverseStep(course: StepCourse, courses: readonly StepCourse[]): Step[] {
  const { step, idsBefore, newIds, removed, headBefore, likesBefore } = course;
  switch (step.kind) {
    case "insert": {
      const { playlistId } = step;
      const added = insertedEntries(course as StepCourse<"insert">).filter(({ entryId }) => newIds[entryId]);
      // A moved song stays here when the playlist it came from does not take it back.
      const sources = sourcesOf(playlistId, courses);
      const bySource = Map.groupBy(added, ({ song }) => sources.get(song.videoId) ?? null);
      return [...bySource].map(([onlyIfIn, entries]) => ({ kind: "remove", playlistId, entries, onlyIfIn }));
    }
    case "remove": {
      if (!removed?.length || !idsBefore) return [];
      const placing = { ids: removed.map(({ entryId }) => entryId), asIn: idsBefore };
      return [{ kind: "insert", playlistId: step.playlistId, entries: removed, placing, keepsRepeats: true }];
    }
    case "arrange": {
      if (!idsBefore) return [];
      const placing = "ids" in step.placing ? { ids: step.placing.ids, asIn: idsBefore } : { order: idsBefore };
      return [{ kind: "arrange", playlistId: step.playlistId, placing }];
    }
    case "head": {
      if (!headBefore) return [];
      const change: HeadChange = {};
      if (step.change.title !== undefined) change.title = headBefore.title;
      if (step.change.privacy !== undefined) change.privacy = headBefore.privacy;
      return [{ kind: "head", playlistId: step.playlistId, change }];
    }
    case "create":
      // Songs that later edits or other devices added are nowhere else, so their playlist stays.
      return newIds[step.playlistId] ? [{ kind: "delete", playlistId: step.playlistId, onlyIfEmpty: true }] : [];
    case "delete": {
      if (!headBefore || !removed) return [];
      const { playlistId } = step;
      const entries = removed.map((entry) => ({ ...entry, entryId: returningId(entry.entryId) }));
      const placing = { ids: entries.map(({ entryId }) => entryId), before: null };
      return [
        { kind: "create", playlistId, ...headBefore },
        { kind: "insert", playlistId, entries, placing, keepsRepeats: true },
      ];
    }
    case "like": {
      const liked = step.songs.filter(({ videoId }) => !course.leftOut.includes(videoId));
      const groups = Map.groupBy(liked, ({ videoId }) => likesBefore?.[videoId]);
      return [...groups].flatMap(([like, songs]) =>
        like && like !== step.like ? [{ kind: "like", songs, like }] : [],
      );
    }
  }
}
