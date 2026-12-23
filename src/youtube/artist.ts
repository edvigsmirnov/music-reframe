import { findPart, list, need, pageSections, part, picture, runsText, text } from "./answer.ts";
import { keepFound, readFoundTile } from "./found.ts";
import { readEntry } from "./song.ts";
import type { AlbumInfo, Artist, Listed, MoreList, RadioStart, Song } from "./types.ts";

const HEADS = ["musicImmersiveHeaderRenderer", "musicVisualHeaderRenderer", "musicHeaderRenderer"];
const SHELF_HEAD = ["header", "musicCarouselShelfBasicHeaderRenderer"];
/** Episodes of podcasts, which are left to the normal page, stand on a shelf of their own. */
const EPISODE = "musicMultiRowListItemRenderer";

/** The page of an artist. What a shelf holds is told by its tiles, since its title follows the language. */
export function readArtist(answer: unknown, id: string): Artist {
  const head = need(
    HEADS.map((name) => part(answer, "header", name)).find((found) => found !== undefined),
    "the head of an artist",
  );
  const sections = pageSections(answer, "the page of an artist");
  const releases: AlbumInfo[] = [];
  const moreReleases: MoreList[] = [];
  const videos: Song[] = [];
  const similar: Listed[] = [];
  for (const section of sections) {
    const shelf = part(section, "musicCarouselShelfRenderer");
    const tiles = list(shelf, "contents").filter((item) => !part(item, EPISODE));
    const found = keepFound(tiles.map(readFoundTile), "a shelf of an artist");
    const albums = found.flatMap((each) => (each.kind === "album" ? [each.album] : []));
    releases.push(...albums);
    const more = albums.length > 0 && readMore(shelf);
    if (more) moreReleases.push(more);
    videos.push(...found.flatMap((each) => (each.kind === "video" || each.kind === "song" ? [each.song] : [])));
    similar.push(...found.flatMap((each) => (each.kind === "artist" ? [each.item] : [])));
  }
  const follow = part(head, "subscriptionButton", "subscribeButtonRenderer");
  const songs = sections.map((section) => part(section, "musicShelfRenderer")).find(Boolean);
  return {
    id,
    name: need(runsText(part(head, "title")), "the name of an artist"),
    cover: picture(part(head, "thumbnail")),
    facts: runsText(part(head, "monthlyListenerCount")) ?? "",
    topSongs: list(songs, "contents").map((row, index) => readEntry(row, index).song),
    allSongsId: text(songs, "bottomEndpoint", "browseEndpoint", "browseId")?.replace(/^VL/, "") ?? null,
    releases,
    moreReleases,
    videos: uniqueSongs(videos),
    similar,
    radio: readRadioStart(head),
    channelId: text(follow, "channelId"),
    isFollowed: part(follow, "subscribed") === true,
  };
}

function readRadioStart(head: unknown): RadioStart | null {
  const endpoint = part(head, "startRadioButton", "buttonRenderer", "navigationEndpoint", "watchEndpoint");
  const playlistId = text(endpoint, "playlistId");
  return playlistId ? { playlistId, videoId: text(endpoint, "videoId") ?? undefined } : null;
}

function readMore(shelf: unknown): MoreList | null {
  const button = part(shelf, ...SHELF_HEAD, "moreContentButton", "buttonRenderer");
  const endpoint = part(button, "navigationEndpoint", "browseEndpoint");
  const browseId = text(endpoint, "browseId");
  return browseId ? { browseId, params: text(endpoint, "params") } : null;
}

/** A live recording can stand among the videos too. */
const uniqueSongs = (songs: Song[]) => [...new Map(songs.map((song) => [song.videoId, song])).values()];

/** A full list of an artist's releases. */
export function readReleases(answer: unknown): AlbumInfo[] {
  const what = "the releases of an artist";
  const grid = findPart(answer, "gridRenderer");
  need(part(grid, "items"), what);
  const found = keepFound(list(grid, "items").map(readFoundTile), what);
  return found.flatMap((each) => (each.kind === "album" ? [each.album] : []));
}
