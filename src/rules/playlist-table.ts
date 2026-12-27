import type { Entry, Song } from "../youtube/types.ts";
import { clock } from "./clock.ts";

/** Tells a spreadsheet that the letters are UTF-8; without it Excel garbles other alphabets. */
const UTF8_MARK = "\uFEFF";
/** A cell that begins like this is a formula to a spreadsheet, and the titles come from strangers. */
const FORMULA_START = /^[=+\-@\t\r]/;
/** English in every language: services that take such files in look for these words. */
const HEADS = ["Playlist", "Title", "Artists", "Album", "Length", "Address"];

type Titled = { title: string; entries: Entry[] };

/** Songs of playlists as a table in CSV (RFC 4180), a row for each. A deleted video gets no address. */
export function playlistTable(playlists: Titled[], isDeleted: (song: Song) => boolean): string {
  const rows = playlists.flatMap(({ title, entries }) =>
    entries.map(({ song }) => [
      title,
      song.title,
      song.artists.map(({ name }) => name).join(", "),
      song.album?.name ?? "",
      song.seconds === null ? "" : clock(song.seconds),
      isDeleted(song) ? "" : `https://music.youtube.com/watch?v=${song.videoId}`,
    ]),
  );
  return UTF8_MARK + [HEADS, ...rows].map((cells) => `${cells.map(cellOf).join(",")}\r\n`).join("");
}

function cellOf(text: string): string {
  const harmless = FORMULA_START.test(text) ? `'${text}` : text;
  return /[",\r\n]/.test(harmless) ? `"${harmless.replaceAll('"', '""')}"` : harmless;
}
