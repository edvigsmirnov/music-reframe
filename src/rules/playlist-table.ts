import { isDeletedVideo } from "../youtube/song.ts";
import type { Entry } from "../youtube/types.ts";
import { clock } from "./clock.ts";

/** Tells a spreadsheet that the letters are UTF-8; without it Excel garbles other alphabets. */
const UTF8_MARK = "\uFEFF";
/** A cell that begins like this is a formula to a spreadsheet, and the titles come from strangers. */
const FORMULA_START = /^[=+\-@\t\r]/;

type Titled = { title: string; entries: Entry[] };

/** Songs of playlists as a table in CSV (RFC 4180), a row for each; `heads` names the six columns. */
export function playlistTable(playlists: Titled[], heads: string[]): string {
  const rows = playlists.flatMap(({ title, entries }) =>
    entries.map(({ song }) => [
      title,
      song.title,
      song.artists.map(({ name }) => name).join(", "),
      song.album?.name ?? "",
      song.seconds === null ? "" : clock(song.seconds),
      isDeletedVideo(song) ? "" : `https://music.youtube.com/watch?v=${song.videoId}`,
    ]),
  );
  return UTF8_MARK + [heads, ...rows].map((cells) => `${cells.map(cellOf).join(",")}\r\n`).join("");
}

function cellOf(text: string): string {
  const harmless = FORMULA_START.test(text) ? `'${text}` : text;
  return /[",\r\n]/.test(harmless) ? `"${harmless.replaceAll('"', '""')}"` : harmless;
}
