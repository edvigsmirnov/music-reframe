import { list, need, part, runsText, text } from "./answer.ts";

/** What a playlist does not say about an album. */
export type AlbumFacts = {
  year: number | null;
  /** In the order of the album. */
  tracks: { videoId: string | null; title: string }[];
};

const COLUMNS = ["contents", "twoColumnBrowseResultsRenderer"];

export function readAlbumFacts(answer: unknown): AlbumFacts {
  const top = list(answer, ...COLUMNS, "tabs", 0, "tabRenderer", "content", "sectionListRenderer", "contents")[0];
  const head = need(part(top, "musicResponsiveHeaderRenderer"), "the head of an album");
  const sections = list(answer, ...COLUMNS, "secondaryContents", "sectionListRenderer", "contents");
  const shelf = need(
    sections.map((section) => part(section, "musicShelfRenderer")).find(Boolean),
    "the songs of an album",
  );
  return { year: readYear(head), tracks: list(shelf, "contents").map(readTrack) };
}

/** The line below the name reads "Album • 2019". */
function readYear(head: unknown): number | null {
  const facts = list(head, "subtitle", "runs").map((run) => text(run, "text") ?? "");
  const year = facts.findLast((fact) => /^\d{4}$/.test(fact));
  return year === undefined ? null : Number(year);
}

function readTrack(item: unknown) {
  const row = need(part(item, "musicResponsiveListItemRenderer"), "a song of an album");
  const title = part(row, "flexColumns", 0, "musicResponsiveListItemFlexColumnRenderer", "text");
  return {
    videoId: text(row, "playlistItemData", "videoId"),
    title: need(runsText(title), "the title of a song of an album"),
  };
}
