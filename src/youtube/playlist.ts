import { list, need, nextToken, part, readCount, runsText, text } from "./answer.ts";
import { readEntry } from "./song.ts";
import type { Entry, Page, Privacy } from "./types.ts";

export type PlaylistStart = {
  title: string;
  /** Only the user's own playlists can be edited. */
  isOwn: boolean;
  privacy: Privacy | null;
  description: string;
  /** Null when YouTube Music does not say it. */
  songCount: number | null;
  songs: Page<Entry>;
};

const COLUMNS = ["contents", "twoColumnBrowseResultsRenderer"];
const PRIVACIES: readonly string[] = ["PRIVATE", "UNLISTED", "PUBLIC"] satisfies Privacy[];

/** The first part of a playlist, with what its head says. */
export function readPlaylist(answer: unknown): PlaylistStart {
  const top = list(answer, ...COLUMNS, "tabs", 0, "tabRenderer", "content", "sectionListRenderer", "contents")[0];
  const editable = part(top, "musicEditablePlaylistDetailHeaderRenderer");
  const head = need(
    part(editable ?? top, ...(editable ? ["header"] : []), "musicResponsiveHeaderRenderer"),
    "the head of a playlist",
  );
  const privacy = text(editable, "editHeader", "musicPlaylistEditHeaderRenderer", "privacy");
  const about = part(head, "description", "musicDescriptionShelfRenderer", "description");
  return {
    title: need(runsText(part(head, "title")), "the title of a playlist"),
    isOwn: editable !== undefined,
    privacy: privacy && PRIVACIES.includes(privacy) ? (privacy as Privacy) : null,
    description: runsText(about) ?? "",
    songCount: readSongCount(head),
    songs: readFirstSongs(answer),
  };
}

/** The line reads "240 songs • 14 hours"; the views stand before that in public playlists, the length can be missing. */
function readSongCount(head: unknown): number | null {
  const facts = list(head, "secondSubtitle", "runs").filter((_, index) => index % 2 === 0);
  return readCount(text(facts.at(-2) ?? facts.at(-1), "text"));
}

function readFirstSongs(answer: unknown): Page<Entry> {
  const sections = list(answer, ...COLUMNS, "secondaryContents", "sectionListRenderer", "contents");
  const shelf = sections.map((section) => part(section, "musicPlaylistShelfRenderer")).find(Boolean);
  // An empty playlist has a message in place of the songs.
  if (!shelf && sections.some(showsMessage)) return { items: [], next: null };
  const items = list(need(shelf, "the songs of a playlist"), "contents");
  return readSongs(items, nextToken(shelf, items), 0);
}

const showsMessage = (section: unknown) =>
  part(section, "itemSectionRenderer", "contents", 0, "messageRenderer") !== undefined;

/** A following part; `position` is the number of songs before it. */
export function readMoreSongs(answer: unknown, position: number): Page<Entry> {
  const actions = list(answer, "onResponseReceivedActions");
  const added = actions.map((action) => part(action, "appendContinuationItemsAction")).find(Boolean);
  const items = list(need(added, "the next songs of a playlist"), "continuationItems");
  return readSongs(items, nextToken(undefined, items), position);
}

function readSongs(items: unknown[], next: string | null, position: number): Page<Entry> {
  const rows = items.filter((item) => part(item, "continuationItemRenderer") === undefined);
  return { items: rows.map((row, index) => readEntry(row, position + index)), next };
}
