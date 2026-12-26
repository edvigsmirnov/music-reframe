import {
  headSection,
  list,
  need,
  needList,
  needPage,
  nextToken,
  pageSections,
  part,
  picture,
  readCount,
  runsText,
  showsMessage,
  songSections,
  text,
} from "./answer.ts";
import { readEntry } from "./song.ts";
import type { Entry, Page, Privacy } from "./types.ts";

export type PlaylistStart = {
  title: string;
  cover: string | null;
  /** Only the user's own playlists can be edited. */
  isOwn: boolean;
  privacy: Privacy | null;
  description: string;
  /** YouTube's own words for the people who share it, such as "by Anna and 1 other"; null when it is not shared. */
  collaborators: string | null;
  /** Null when YouTube Music does not say it. */
  songCount: number | null;
  songs: Page<Entry>;
};

const PRIVACIES: readonly string[] = ["PRIVATE", "UNLISTED", "PUBLIC"] satisfies Privacy[];

/** The first part of a playlist, with what its head says. */
export function readPlaylist(answer: unknown): PlaylistStart {
  needPage(answer, "a playlist");
  const top = headSection(answer);
  const editable = part(top, "musicEditablePlaylistDetailHeaderRenderer");
  const head = need(
    part(editable ?? top, ...(editable ? ["header"] : []), "musicResponsiveHeaderRenderer"),
    "the head of a playlist",
  );
  const privacy = text(editable, "editHeader", "musicPlaylistEditHeaderRenderer", "privacy");
  const about = part(head, "description", "musicDescriptionShelfRenderer", "description");
  return {
    title: need(runsText(part(head, "title")), "the title of a playlist"),
    cover: picture(part(head, "thumbnail")),
    isOwn: editable !== undefined,
    privacy: privacy && PRIVACIES.includes(privacy) ? (privacy as Privacy) : null,
    description: runsText(about) ?? "",
    collaborators: readCollaborators(head),
    songCount: readSongCount(head),
    songs: readPlaylistSongs(answer),
  };
}

/** Every head names people; those of a shared playlist lead to the list of its collaborators, others to one profile. */
function readCollaborators(head: unknown): string | null {
  const people = part(head, "facepile", "avatarStackViewModel", "rendererContext");
  const click = part(people, "commandContext", "onTap", "innertubeCommand");
  const panel = text(click, "showEngagementPanelEndpoint", "identifier", "tag");
  return panel === "PAplaylist_collaborate" ? text(people, "accessibilityContext", "label") : null;
}

/** The line reads "240 songs • 14 hours"; the views stand before that in public playlists, the length can be missing. */
function readSongCount(head: unknown): number | null {
  const facts = list(head, "secondSubtitle", "runs").filter((_, index) => index % 2 === 0);
  return readCount(text(facts.at(-2) ?? facts.at(-1), "text"));
}

/** The first songs alone, since the playlist of an album comes without a head. */
export function readPlaylistSongs(answer: unknown): Page<Entry> {
  const sections = songSections(answer);
  const shelf = sections.map((section) => part(section, "musicPlaylistShelfRenderer")).find(Boolean);
  // An empty playlist has a message in place of the songs.
  if (!shelf && sections.some(showsMessage)) return { items: [], next: null };
  const items = needList(part(shelf, "contents"), "the songs of a playlist");
  return readSongs(items, nextToken(shelf, items), 0);
}

/** A following part of a playlist or of the library's songs; `position` is the number of songs before it. */
export function readMoreSongs(answer: unknown, position: number): Page<Entry> {
  const libraryShelf = part(answer, "continuationContents", "musicShelfContinuation");
  if (libraryShelf) {
    const items = needList(part(libraryShelf, "contents"), "the next songs of the library");
    return readSongs(items, nextToken(libraryShelf, items), position);
  }
  const actions = list(answer, "onResponseReceivedActions");
  const added = actions.map((action) => part(action, "appendContinuationItemsAction")).find(Boolean);
  const items = needList(part(added, "continuationItems"), "the next songs of a playlist");
  return readSongs(items, nextToken(undefined, items), position);
}

/**
 * The songs of the library or of the history. Neither has a head: the name and the number of songs are left empty. The
 * history has a shelf for each day, the last one first.
 */
export function readLibrarySongs(answer: unknown): PlaylistStart {
  const sections = pageSections(answer, "a list of the library");
  const shelves = sections.map((section) => part(section, "musicShelfRenderer")).filter(Boolean);
  if (!shelves.length && !sections.some(showsMessage)) need(null, "the songs of the library");
  const items = shelves.flatMap((shelf) => needList(part(shelf, "contents"), "the songs of the library"));
  return {
    title: "",
    cover: null,
    isOwn: false,
    privacy: null,
    description: "",
    collaborators: null,
    songCount: null,
    songs: readSongs(items, nextToken(shelves.at(-1), items), 0),
  };
}

function readSongs(items: unknown[], next: string | null, position: number): Page<Entry> {
  const rows = items.filter((item) => part(item, "continuationItemRenderer") === undefined && !shufflesList(item));
  return { items: rows.map((row, index) => readEntry(row, position + index)), next };
}

/** The library's songs start with a row that plays all of them in a random order. */
const shufflesList = (item: unknown) =>
  part(item, "musicResponsiveListItemRenderer", "navigationEndpoint", "watchPlaylistEndpoint") !== undefined;
