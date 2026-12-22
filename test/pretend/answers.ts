// Writes the made-up music in the shapes of YouTube Music's answers, as recorded in test/answers/. Only the parts that
// tell something about the music are written.
import { clock } from "../../src/rules/clock.ts";
import type { DemoAlbum, DemoPlaylist, DemoSong } from "./music.ts";

export const ACCOUNT_NAME = "Demo Listener";

const runs = (...parts: object[]) => ({ runs: parts });
const plain = (text: string) => runs({ text });
const DOT = { text: " • " };

function pageRun(text: string, browseId: string) {
  return { text, navigationEndpoint: { browseEndpoint: { browseId } } };
}

/** A square in a colour of its own, so covers tell albums apart without a request. */
function cover(name: string) {
  let hue = 0;
  for (const letter of name) hue = (hue * 31 + (letter.codePointAt(0) ?? 0)) % 360;
  const drawing =
    `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 2 2'><rect width='2' height='2' fill='hsl(${hue} 45% 38%)'/>` +
    `<path d='M0 2 2 0V2z' fill='hsl(${(hue + 40) % 360} 50% 55%)'/></svg>`;
  return { thumbnails: [{ url: `data:image/svg+xml,${encodeURIComponent(drawing)}`, width: 120, height: 120 }] };
}
const coverPart = (name: string) => ({ musicThumbnailRenderer: { thumbnail: cover(name) } });

/** "A, B" with a link for each artist. */
const artistRuns = (song: DemoSong) =>
  song.artists.flatMap(({ id, name }, index) => [...(index ? [{ text: ", " }] : []), pageRun(name, id)]);

const songCount = (count: number) => `${count.toLocaleString("en")} ${count === 1 ? "song" : "songs"}`;

function songRow({ id, song }: { id: string; song: DemoSong }) {
  const column = (text: object) => ({ musicResponsiveListItemFlexColumnRenderer: { text } });
  return {
    musicResponsiveListItemRenderer: {
      thumbnail: coverPart(song.album.id),
      flexColumns: [
        column(runs({ text: song.title, navigationEndpoint: { watchEndpoint: { videoId: song.id } } })),
        column(runs(...artistRuns(song))),
        column(runs(pageRun(song.album.title, song.album.id))),
      ],
      fixedColumns: [{ musicResponsiveListItemFixedColumnRenderer: { text: plain(clock(song.seconds)) } }],
      menu: {
        menuRenderer: {
          topLevelButtons: [{ likeButtonRenderer: { target: { videoId: song.id }, likeStatus: song.like } }],
        },
      },
      playlistItemData: { playlistSetVideoId: id, videoId: song.id },
      ...(!song.isAvailable && { musicItemRendererDisplayPolicy: "MUSIC_ITEM_RENDERER_DISPLAY_POLICY_GREY_OUT" }),
    },
  };
}

function songRows(playlist: DemoPlaylist, from: number, count: number, next: string | null) {
  const rows: object[] = playlist.entries.slice(from, from + count).map(songRow);
  if (next) rows.push({ continuationItemRenderer: { continuationEndpoint: { continuationCommand: { token: next } } } });
  return rows;
}

export function playlistAnswer(playlist: DemoPlaylist, count: number, next: string | null) {
  const head = {
    musicResponsiveHeaderRenderer: {
      thumbnail: coverPart(playlist.id),
      title: plain(playlist.title),
      subtitle: runs({ text: "Playlist" }, DOT, { text: "2026" }),
      secondSubtitle: runs({ text: songCount(playlist.entries.length) }, DOT, { text: "some hours" }),
    },
  };
  const { privacy, id: playlistId } = playlist;
  const editHeader = { musicPlaylistEditHeaderRenderer: { title: plain(playlist.title), privacy, playlistId } };
  const top = playlist.owner ? head : { musicEditablePlaylistDetailHeaderRenderer: { header: head, editHeader } };
  const songs = playlist.entries.length
    ? { musicPlaylistShelfRenderer: { playlistId, contents: songRows(playlist, 0, count, next) } }
    : { itemSectionRenderer: { contents: [{ messageRenderer: { text: plain("No songs in this playlist") } }] } };
  return {
    contents: {
      twoColumnBrowseResultsRenderer: {
        tabs: [{ tabRenderer: { content: { sectionListRenderer: { contents: [top] } } } }],
        secondaryContents: { sectionListRenderer: { contents: [songs] } },
      },
    },
  };
}

export function albumAnswer(album: DemoAlbum) {
  const head = {
    musicResponsiveHeaderRenderer: {
      title: plain(album.title),
      subtitle: runs({ text: album.type }, DOT, { text: String(album.year) }),
      straplineTextOne: runs(pageRun(album.artist.name, album.artist.id)),
    },
  };
  const contents = album.songs.map((song) => songRow({ id: song.id, song }));
  return {
    contents: {
      twoColumnBrowseResultsRenderer: {
        tabs: [{ tabRenderer: { content: { sectionListRenderer: { contents: [head] } } } }],
        secondaryContents: { sectionListRenderer: { contents: [{ musicShelfRenderer: { contents } }] } },
      },
    },
  };
}

export function moreSongsAnswer(playlist: DemoPlaylist, from: number, count: number, next: string | null) {
  const continuationItems = songRows(playlist, from, count, next);
  return { onResponseReceivedActions: [{ appendContinuationItemsAction: { continuationItems } }] };
}

function playlistTile({ id, title, owner, entries }: DemoPlaylist) {
  const isLiked = id === "LM";
  const count = isLiked ? [] : [DOT, { text: songCount(entries.length) }];
  return {
    musicTwoRowItemRenderer: {
      thumbnailRenderer: coverPart(id),
      title: runs(pageRun(title, `VL${id}`)),
      subtitle: runs({ text: owner ?? ACCOUNT_NAME }, ...count),
    },
  };
}

const NEW_PLAYLIST_TILE = {
  musicTwoRowItemRenderer: {
    title: runs({ text: "New playlist", navigationEndpoint: { createPlaylistEndpoint: {} } }),
    subtitle: {},
  },
};

const continuations = (next: string | null) =>
  next ? { continuations: [{ nextContinuationData: { continuation: next } }] } : {};

export function playlistListAnswer(playlists: DemoPlaylist[], next: string | null) {
  const grid = { items: [NEW_PLAYLIST_TILE, ...playlists.map(playlistTile)], ...continuations(next) };
  const content = { sectionListRenderer: { contents: [{ gridRenderer: grid }] } };
  return { contents: { singleColumnBrowseResultsRenderer: { tabs: [{ tabRenderer: { content } }] } } };
}

export function morePlaylistsAnswer(playlists: DemoPlaylist[], next: string | null) {
  return { continuationContents: { gridContinuation: { items: playlists.map(playlistTile), ...continuations(next) } } };
}

/** A song as the page's queue holds it. */
export const queueItem = (song: DemoSong) => ({
  playlistPanelVideoRenderer: {
    title: plain(song.title),
    longBylineText: runs(...artistRuns(song), DOT, pageRun(song.album.title, song.album.id)),
    thumbnail: cover(song.album.id),
    lengthText: plain(clock(song.seconds)),
    videoId: song.id,
  },
});

export function accountAnswer(isSignedIn: boolean) {
  const header = {
    activeAccountHeaderRenderer: {
      accountName: plain(ACCOUNT_NAME),
      accountPhoto: cover(ACCOUNT_NAME),
      channelHandle: plain("@demo-listener"),
    },
  };
  const menu = { multiPageMenuRenderer: { ...(isSignedIn && { header }), sections: [] } };
  return { actions: [{ openPopupAction: { popup: menu } }] };
}
