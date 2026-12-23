import { findPart, list, need, part, runsText, text } from "./answer.ts";
import { keepReadable, readShelf, type Shelf } from "./shelves.ts";
import { PAGE_TYPE } from "./song.ts";

/** The names of the pages that belong to a song; null for one YouTube Music does not have. */
export type SongPages = { lyrics: string | null; related: string | null };

export function readSongPages(answer: unknown): SongPages {
  const tabs = list(findPart(answer, "tabs")).map((tab) => part(tab, "tabRenderer"));
  need(tabs[0], "the pages of a song");
  // A song without lyrics keeps its tab, which then leads nowhere.
  const endpoints = tabs.map((tab) => part(tab, "endpoint", "browseEndpoint"));
  const pageOf = (type: string) =>
    text(
      endpoints.find((endpoint) => text(endpoint, ...PAGE_TYPE) === type),
      "browseId",
    );
  return { lyrics: pageOf("MUSIC_PAGE_TYPE_TRACK_LYRICS"), related: pageOf("MUSIC_PAGE_TYPE_TRACK_RELATED") };
}

export type Lyrics = { text: string; source: string | null };

/** Null when the page says that there are none. */
export function readLyrics(answer: unknown): Lyrics | null {
  const shelf = findPart(answer, "musicDescriptionShelfRenderer");
  if (!shelf && findPart(answer, "messageRenderer")) return null;
  const words = need(runsText(part(shelf, "description")), "the lyrics of a song");
  return { text: words, source: runsText(part(shelf, "footer")) };
}

/** Who did what, in YouTube's own words, such as "Written by". */
export type Credit = { role: string; names: string[] };

/** Empty for a song without credits, as most videos are. */
export function readCredits(answer: unknown): Credit[] {
  const dialog = need(findPart(answer, "dismissableDialogRenderer"), "the credits of a song");
  return list(dialog, "sections").map((section) => {
    const credit = need(part(section, "dismissableDialogContentSectionRenderer"), "a credit of a song");
    return {
      role: need(runsText(part(credit, "title")), "the role of a credit"),
      names: (runsText(part(credit, "subtitle")) ?? "").split("\n").filter(Boolean),
    };
  });
}

/** Similar songs, other recordings, playlists and artists. */
export function readRelated(answer: unknown): Shelf[] {
  const what = "the music related to a song";
  const sections = list(answer, "contents", "sectionListRenderer", "contents");
  need(sections[0], what);
  return keepReadable(sections.map(readShelf), what);
}
