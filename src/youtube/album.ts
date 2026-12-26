import {
  findPart,
  headSection,
  list,
  need,
  needList,
  needPage,
  part,
  picture,
  runsText,
  songSections,
  text,
} from "./answer.ts";
import { RECORDING, readArtists, readEntry, VIDEO_TYPE } from "./song.ts";
import type { Album, Song } from "./types.ts";

function readRows(answer: unknown): unknown[] {
  const shelf = songSections(answer)
    .map((section) => part(section, "musicShelfRenderer"))
    .find(Boolean);
  return needList(part(shelf, "contents"), "the songs of an album");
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
  needPage(answer, "an album");
  const head = need(part(headSection(answer), "musicResponsiveHeaderRenderer"), "the head of an album");
  // The line below the name reads "Album • 2019".
  const facts = list(head, "subtitle", "runs").map((run) => text(run, "text") ?? "");
  const album = {
    id,
    title: need(runsText(part(head, "title")), "the title of an album"),
    cover: picture(part(head, "thumbnail")),
    kind: facts.find((fact) => readYear(fact) === null && fact.trim() !== "•") ?? null,
    artists: readArtists(list(head, "straplineTextOne", "runs")),
    year: facts.map(readYear).findLast((year) => year !== null) ?? null,
    playlistId: readAlbumPlaylist(head),
  };
  return { ...album, songs: readRows(answer).map((row, index) => readTrack(row, index, album)) };
}

/** The id of an album's own playlist, from the button that plays the album in `item`. */
export function readAlbumPlaylist(item: unknown): string | null {
  const playlistId = text(findPart(item, "watchPlaylistEndpoint"), "playlistId");
  return playlistId?.startsWith("OLAK5uy_") ? playlistId : null;
}

/** The year of a fact such as "2019", or as some languages write it, "2019年" or "2019 г."; null for any other fact. */
export function readYear(fact: string): number | null {
  const digits = fact.match(/^(\d{4})\D{0,6}$/)?.[1];
  return digits ? Number(digits) : null;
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
