import { list, need, needList, nextToken, part, runsText } from "./answer.ts";
import { keepFound, readFoundCard, readFoundRow, readRowsOfCard } from "./found.ts";
import type { Found, Page } from "./types.ts";

export const SEARCH_KINDS = ["song", "artist", "album", "video", "playlist"] as const;
export type SearchKind = (typeof SEARCH_KINDS)[number];

/** What YouTube Music's own buttons above the results send to get one kind alone. */
export const SEARCH_PARAMS: Record<SearchKind, string> = {
  song: "EgWKAQIIAWoSEAUQChAJEAMQBBAQEA4QFRAR",
  artist: "EgWKAQIgAWoSEAUQChAJEAMQBBAQEA4QFRAR",
  album: "EgWKAQIYAWoSEAUQChAJEAMQBBAQEA4QFRAR",
  video: "EgWKAQIQAWoSEAUQChAJEAMQBBAQEA4QFRAR",
  playlist: "EgeKAQQoAEABahIQBRAKEAkQAxAEEBAQDhAVEBE=",
};

/** The results of a search over all kinds, the best one first. */
export function readSearch(answer: unknown): Found[] {
  const sections = readSections(answer);
  const what = "the results of a search";
  const parts = sections.map((section) => {
    const card = part(section, "musicCardShelfRenderer");
    if (card) {
      const best = readFoundCard(card);
      return { best: [best], rows: readRowsOfCard(card, best) };
    }
    const items = list(section, "itemSectionRenderer", "contents");
    const rows = items.filter((item) => part(item, "musicResponsiveListItemRenderer"));
    return { best: [], rows: rows.map((item) => readFoundRow(item, true)) };
  });
  const found = parts.flatMap(({ best, rows }) => [...best, ...rows]);
  if (!found.length && !sections.some(saysNothingFound)) need(null, what);
  // The best result has a form of its own, so the rows alone tell whether YouTube changed theirs.
  keepFound(
    parts.flatMap(({ rows }) => rows),
    what,
  );
  return keepFound(found, what);
}

/** The first results of one kind. Rows of songs, videos and playlists do not name their kind. */
export function readSearchOfKind(answer: unknown, kind: SearchKind): Page<Found> {
  const sections = readSections(answer);
  const shelf = sections.map((section) => part(section, "musicShelfRenderer")).find(Boolean);
  if (!shelf && sections.some(saysNothingFound)) return { items: [], next: null };
  return readShelf(need(shelf, "the results of a search"), kind);
}

export function readMoreFound(answer: unknown, kind: SearchKind): Page<Found> {
  const shelf = part(answer, "continuationContents", "musicShelfContinuation");
  return readShelf(need(shelf, "the next results of a search"), kind);
}

function readShelf(shelf: unknown, kind: SearchKind): Page<Found> {
  const items = needList(part(shelf, "contents"), "the results of a search");
  const saysKind = kind === "artist" || kind === "album";
  const found = keepFound(
    items.map((item) => readFoundRow(item, saysKind)),
    "the results of a search",
  );
  return { items: found, next: nextToken(shelf, items) };
}

const readSections = (answer: unknown) =>
  list(
    need(
      part(answer, "contents", "tabbedSearchResultsRenderer", "tabs", 0, "tabRenderer", "content"),
      "the page of a search",
    ),
    "sectionListRenderer",
    "contents",
  );

/** A search without results says so. Every search starts with a message too, which holds only a button. */
const saysNothingFound = (section: unknown) =>
  runsText(part(section, "itemSectionRenderer", "contents", 0, "messageRenderer", "text")) !== null;

export type Suggestions = { phrases: string[]; results: Found[] };

export function readSuggestions(answer: unknown): Suggestions {
  const sections = list(answer, "contents");
  const items = sections.flatMap((section) => list(section, "searchSuggestionsSectionRenderer", "contents"));
  const phrases = items
    // The second form is what the user searched for before.
    .map((item) => part(item, "searchSuggestionRenderer") ?? part(item, "historySuggestionRenderer"))
    .map((suggestion) => runsText(part(suggestion, "suggestion")))
    .filter((phrase) => phrase !== null);
  const rows = items.filter((item) => part(item, "musicResponsiveListItemRenderer"));
  // Without suggestions the answer has no sections either.
  if (sections.length && !phrases.length && !rows.length) need(null, "the suggestions of a search");
  const results = keepFound(
    rows.map((row) => readFoundRow(row, true)),
    "the suggestions of a search",
  );
  return { phrases, results };
}
