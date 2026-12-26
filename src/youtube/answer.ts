// Finding parts in the answers of YouTube Music, which are deep objects without a documented form.

/** An answer lacks a part a reader needs, most likely because YouTube changed its form. */
export class UnreadableAnswer extends Error {
  constructor(what: string) {
    super(`cannot read ${what}`);
    this.name = "UnreadableAnswer";
  }
}

/** YouTube Music has no such page: what stood there was deleted, or is private. */
export class MissingPage extends UnreadableAnswer {
  override name = "MissingPage";
}

/** YouTube Music answered that it does not do what was asked. */
export class RefusedRequest extends Error {
  /** The number of the error; 200 for a request that arrived well and was still not carried out. */
  readonly code: number;

  constructor(path: string, code: number) {
    super(`YouTube Music refused ${path} (${code})`);
    this.name = "RefusedRequest";
    this.code = code;
  }

  get isSignInMissing(): boolean {
    return this.code === 401 || this.code === 403;
  }

  /** Whether the content of the request was refused. Any other error can end by itself, and may leave a part done. */
  get isFinal(): boolean {
    return this.code === 200 || this.code === 400 || this.code === 404;
  }
}

/** The number of the error an answer holds, or null for one that carries out the request. */
export function refusalIn(answer: unknown): number | null {
  const code = part(answer, "error", "code");
  if (typeof code === "number") return code;
  return part(answer, "status") === "STATUS_FAILED" ? 200 : null;
}

type Key = string | number;

/** The part at the end of `path`, or undefined when a step is missing. */
export function part(value: unknown, ...path: Key[]): unknown {
  let here = value;
  for (const key of path) {
    if (here === null || typeof here !== "object") return undefined;
    here = (here as Record<Key, unknown>)[key];
  }
  return here;
}

export function list(value: unknown, ...path: Key[]): unknown[] {
  const found = part(value, ...path);
  return Array.isArray(found) ? found : [];
}

export function text(value: unknown, ...path: Key[]): string | null {
  const found = part(value, ...path);
  return typeof found === "string" && found !== "" ? found : null;
}

/** The whole text of a part made of runs, or null when it has none. */
export function runsText(value: unknown): string | null {
  const joined = list(value, "runs")
    .map((run) => text(run, "text") ?? "")
    .join("");
  return joined === "" ? null : joined;
}

/** The number in a text such as "1,240 songs"; some languages put it last. */
export function readCount(value: string | null): number | null {
  const digits = value?.match(/(?<!\S)\d[\d.,\s]*/)?.[0].replace(/\D/g, "");
  return digits ? Number(digits) : null;
}

export function need<Part>(found: Part | null | undefined, what: string): Part {
  if (found === null || found === undefined) throw new UnreadableAnswer(what);
  return found;
}

/** For the rows of a list: without them the list would look empty, and an edit planned on that would damage a playlist. */
export function needList(found: unknown, what: string): unknown[] {
  if (!Array.isArray(found)) throw new UnreadableAnswer(what);
  return found;
}

/** The first part with the given key anywhere below `value`. */
export function findPart(value: unknown, key: string): unknown {
  if (value === null || typeof value !== "object") return undefined;
  if (key in value) return (value as Record<string, unknown>)[key];
  for (const inner of Object.values(value)) {
    const found = findPart(inner, key);
    if (found !== undefined) return found;
  }
  return undefined;
}

/** For a page that somebody can delete: YouTube Music then answers with a page without contents, not with an error. */
export function needPage(answer: unknown, what: string) {
  if (part(answer, "contents") === undefined) throw new MissingPage(what);
}

const COLUMNS = ["contents", "twoColumnBrowseResultsRenderer"];

/** The section with the head of a page with two columns, such as an album or a playlist. */
export const headSection = (answer: unknown) =>
  list(answer, ...COLUMNS, "tabs", 0, "tabRenderer", "content", "sectionListRenderer", "contents")[0];

/** The sections beside the head of such a page, one of them with the songs. */
export const songSections = (answer: unknown) =>
  list(answer, ...COLUMNS, "secondaryContents", "sectionListRenderer", "contents");

/** The way from a row of music to its head. */
export const SHELF_HEAD = ["header", "musicCarouselShelfBasicHeaderRenderer"];

const FIRST_TAB = ["contents", "singleColumnBrowseResultsRenderer", "tabs", 0, "tabRenderer", "content"];

/** The sections of a page with one column, such as an artist or a part of the library. */
export function pageSections(answer: unknown, what: string): unknown[] {
  need(part(answer, ...FIRST_TAB, "sectionListRenderer"), what);
  return list(answer, ...FIRST_TAB, "sectionListRenderer", "contents");
}

/** Whether a section says something in place of a list, as an empty list does. */
export const showsMessage = (section: unknown) =>
  part(section, "itemSectionRenderer", "contents", 0, "messageRenderer") !== undefined;

const SMALLEST_COVER_PX = 60;

/** The address of the smallest picture that is large enough for a row. */
export function picture(value: unknown): string | null {
  const sizes = list(findPart(value, "thumbnails"));
  const fitting = sizes.find((size) => Number(part(size, "width")) >= SMALLEST_COVER_PX);
  return text(fitting ?? sizes.at(-1), "url");
}

/** The token for the next part of a list: song lists end with an item that holds it, grids keep it beside the items. */
export function nextToken(shelf: unknown, items: unknown[]): string | null {
  const lastItem = part(items.at(-1), "continuationItemRenderer");
  // Without its token the list would end here and count as complete.
  if (lastItem) return need(text(findPart(lastItem, "continuationCommand"), "token"), "the way to the rest of a list");
  return text(shelf, "continuations", 0, "nextContinuationData", "continuation");
}
