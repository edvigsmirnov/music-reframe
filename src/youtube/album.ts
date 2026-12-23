import { findPart, list, need, part, picture, runsText, text } from "./answer.ts";
import { RECORDING, readArtists, readEntry, VIDEO_TYPE } from "./song.ts";
import type { Album, Song } from "./types.ts";

const COLUMNS = ["contents", "twoColumnBrowseResultsRenderer"];

function readRows(answer: unknown): unknown[] {
  const sections = list(answer, ...COLUMNS, "secondaryContents", "sectionListRenderer", "contents");
  const shelf = sections.map((section) => part(section, "musicShelfRenderer")).find(Boolean);
  return list(need(shelf, "the songs of an album"), "contents");
}

/** Whether the page names music videos in place of the album's recordings, as it does for most well-known songs. */
export function namesVideos(answer: unknown): boolean {
  const kinds = readRows(answer).map((row) => {
    const playButton = part(row, "musicResponsiveListItemRenderer", "overlay");
    return text(findPart(playButton, "watchEndpoint"), ...VIDEO_TYPE);
  });
  return kinds.some((kind) => kind !== null && kind !== RECORDING);
}

/** The album with the recordings its own playlist names; a song that does not stand there at its place stays. */
export function withRecordings(album: Album, recordings: Song[]): Album {
  const songs = album.songs.map((song, index) => {
    const recording = recordings[index];
    if (recording?.title !== song.title || !recording.isAvailable) return song;
    const { videoId, seconds, like, isAvailable } = recording;
    return { ...song, videoId, seconds, like, isAvailable };
  });
  return { ...album, songs };
}

export function readAlbum(answer: unknown, id: string): Album {
  const top = list(answer, ...COLUMNS, "tabs", 0, "tabRenderer", "content", "sectionListRenderer", "contents")[0];
  const head = need(part(top, "musicResponsiveHeaderRenderer"), "the head of an album");
  // The line below the name reads "Album • 2019".
  const facts = list(head, "subtitle", "runs").map((run) => text(run, "text") ?? "");
  const album = {
    id,
    title: need(runsText(part(head, "title")), "the title of an album"),
    cover: picture(part(head, "thumbnail")),
    kind: facts.find((fact) => !isYear(fact) && fact.trim() !== "•") ?? null,
    artists: readArtists(list(head, "straplineTextOne", "runs")),
    year: readYear(facts),
    playlistId: readAlbumPlaylist(head),
  };
  return { ...album, songs: readRows(answer).map((row, index) => readTrack(row, index, album)) };
}

/** The id of an album's own playlist, from the button that plays the album in `item`. */
export function readAlbumPlaylist(item: unknown): string | null {
  const playlistId = text(findPart(item, "watchPlaylistEndpoint"), "playlistId");
  return playlistId?.startsWith("OLAK5uy_") ? playlistId : null;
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
