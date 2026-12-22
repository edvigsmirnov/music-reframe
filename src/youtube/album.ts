import { list, need, part, picture, runsText, text } from "./answer.ts";
import { readArtists, readEntry } from "./song.ts";
import type { Album, Song } from "./types.ts";

const COLUMNS = ["contents", "twoColumnBrowseResultsRenderer"];

export function readAlbum(answer: unknown, id: string): Album {
  const top = list(answer, ...COLUMNS, "tabs", 0, "tabRenderer", "content", "sectionListRenderer", "contents")[0];
  const head = need(part(top, "musicResponsiveHeaderRenderer"), "the head of an album");
  const sections = list(answer, ...COLUMNS, "secondaryContents", "sectionListRenderer", "contents");
  const shelf = need(
    sections.map((section) => part(section, "musicShelfRenderer")).find(Boolean),
    "the songs of an album",
  );
  // The line below the name reads "Album • 2019".
  const facts = list(head, "subtitle", "runs").map((run) => text(run, "text") ?? "");
  const album = {
    id,
    title: need(runsText(part(head, "title")), "the title of an album"),
    cover: picture(part(head, "thumbnail")),
    kind: facts.find((fact) => !isYear(fact) && fact.trim() !== "•") ?? null,
    artists: readArtists(list(head, "straplineTextOne", "runs")),
    year: readYear(facts),
  };
  return { ...album, songs: list(shelf, "contents").map((row, index) => readTrack(row, index, album)) };
}

const isYear = (text: string) => /^\d{4}$/.test(text);

export function readYear(facts: string[]): number | null {
  const year = facts.findLast(isYear);
  return year === undefined ? null : Number(year);
}

/** A row of an album leaves out what the head says; it names artists only when they differ. */
function readTrack(row: unknown, index: number, { id, title, cover, artists }: Omit<Album, "songs">): Song {
  const { song } = readEntry(row, index);
  return {
    ...song,
    artists: song.artists.length ? song.artists : artists,
    album: { id, name: title },
    cover: song.cover ?? cover,
  };
}
