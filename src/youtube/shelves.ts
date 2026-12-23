import { findPart, list, need, nextToken, pageSections, part, runsText, text, UnreadableAnswer } from "./answer.ts";
import { keepFound, readFoundRow, readFoundTile } from "./found.ts";
import { PAGE_TYPE } from "./song.ts";
import type { Found, Page } from "./types.ts";

/** A titled row of music on a page of YouTube Music. */
export type Shelf = {
  title: string;
  /** The small line above the title; null when there is none. */
  line: string | null;
  /** Whether the title is the name of an artist, as below the line "Similar to". */
  isNamedAfterArtist: boolean;
  found: Found[];
};

const HEAD = ["header", "musicCarouselShelfBasicHeaderRenderer"];
const GRID_HEAD = ["header", "gridHeaderRenderer"];

/** Null for a section that lists no music; "unreadable" for one whose items have a form we do not know. */
export function readShelf(section: unknown): Shelf | null | "unreadable" {
  const grid = part(section, "gridRenderer");
  const shelf = grid ?? part(section, "musicCarouselShelfRenderer");
  if (!shelf) return null;
  const head = part(shelf, ...(grid ? GRID_HEAD : HEAD));
  const title = runsText(part(head, "title"));
  const items = [...list(shelf, "items"), ...list(shelf, "contents")];
  if (!title || !items.length) return "unreadable";
  try {
    const rows = items.map((item) =>
      part(item, "musicResponsiveListItemRenderer") ? readFoundRow(item, false) : readFoundTile(item),
    );
    const found = keepFound(rows, "a shelf");
    // Podcasts and the profiles of listeners leave a shelf of theirs empty.
    if (!found.length) return null;
    const pageType = text(head, "title", "runs", 0, "navigationEndpoint", "browseEndpoint", ...PAGE_TYPE);
    const isNamedAfterArtist = pageType === "MUSIC_PAGE_TYPE_ARTIST";
    return { title, line: runsText(part(head, "strapline")), isNamedAfterArtist, found };
  } catch (error) {
    if (error instanceof UnreadableAnswer) return "unreadable";
    throw error;
  }
}

/** The shelves that could be read. When none could, YouTube changed their form. */
export function keepReadable(shelves: ReturnType<typeof readShelf>[], what: string): Shelf[] {
  const readable = shelves.filter((shelf) => shelf !== null && shelf !== "unreadable");
  if (!readable.length && shelves.includes("unreadable")) throw new UnreadableAnswer(what);
  return readable;
}

/** The home page: its first shelves, or the following ones. */
export function readHome(answer: unknown): Page<Shelf> {
  const what = "the home page";
  const following = part(answer, "continuationContents", "sectionListContinuation");
  const sections = following ? list(following, "contents") : pageSections(answer, what);
  need(sections[0], what);
  const sectionList = following ?? findPart(answer, "sectionListRenderer");
  return { items: keepReadable(sections.map(readShelf), what), next: nextToken(sectionList, []) };
}

/** A page of shelves that comes in one part, such as the charts or the playlists of a mood. */
export function readShelves(answer: unknown, what: string): Shelf[] {
  const sections = pageSections(answer, what);
  need(sections[0], what);
  return keepReadable(sections.map(readShelf), what);
}

/** A mood or a genre; `params` names it to YouTube Music. */
export type Mood = { name: string; params: string };
export type MoodGroup = { title: string; moods: Mood[] };

export function readMoods(answer: unknown): MoodGroup[] {
  const what = "the moods and genres";
  const grids = pageSections(answer, what)
    .map((section) => part(section, "gridRenderer"))
    .filter(Boolean);
  need(grids[0], what);
  return grids.map((grid) => {
    const items = list(grid, "items");
    need(items[0], "the moods of a group");
    const title = need(runsText(part(grid, ...GRID_HEAD, "title")), "the title of a group of moods");
    return { title, moods: items.map(readMood) };
  });
}

function readMood(item: unknown): Mood {
  const button = need(part(item, "musicNavigationButtonRenderer"), "a mood");
  return {
    name: need(runsText(part(button, "buttonText")), "the name of a mood"),
    params: need(text(button, "clickCommand", "browseEndpoint", "params"), "the way to a mood"),
  };
}
