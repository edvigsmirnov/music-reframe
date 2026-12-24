// Writes the made-up music in the shapes of YouTube Music's answers, as recorded in test/answers/. Only the parts that
// tell something about the music are written.
import { clock } from "../../src/rules/clock.ts";
import type { DemoAlbum, DemoArtist, DemoPlaylist, DemoSong } from "./music.ts";

export const ACCOUNT_NAME = "Demo Listener";
/** The id of the playlist with all songs of an album or an artist starts so; the id of the album or artist follows. */
export const ALL_SONGS = "OLAK5uy_";

export const runs = (...parts: object[]) => ({ runs: parts });
export const plain = (text: string) => runs({ text });
export const DOT = { text: " • " };

export function pageRun(text: string, browseId: string) {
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
export const coverPart = (name: string) => ({ musicThumbnailRenderer: { thumbnail: cover(name) } });

/** "A, B" with a link for each artist. */
const artistRuns = ({ artists }: { artists: DemoArtist[] }) =>
  artists.flatMap(({ id, name }, index) => [...(index ? [{ text: ", " }] : []), pageRun(name, id)]);

const songCount = (count: number) => `${count.toLocaleString("en")} ${count === 1 ? "song" : "songs"}`;

export const column = (text: object) => ({ musicResponsiveListItemFlexColumnRenderer: { text } });

export function songRow({ id, song }: { id: string; song: DemoSong }) {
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
      overlay: playOverlay(song),
      ...(!song.isAvailable && { musicItemRendererDisplayPolicy: "MUSIC_ITEM_RENDERER_DISPLAY_POLICY_GREY_OUT" }),
    },
  };
}

/** In a shared playlist the length stands between the artists and the album. */
function sharedSongRow(entry: { id: string; song: DemoSong }) {
  const { fixedColumns: _, flexColumns, ...row } = songRow(entry).musicResponsiveListItemRenderer;
  const length = column(runs({ text: clock(entry.song.seconds) }));
  return {
    musicResponsiveListItemRenderer: {
      ...row,
      flexColumns: [...flexColumns.slice(0, 2), length, ...flexColumns.slice(2)],
    },
  };
}

/** The people named in the head of a shared playlist, with the way to the list of them. */
export const peoplePart = (label: string, tag: string) => ({
  avatarStackViewModel: {
    rendererContext: {
      accessibilityContext: { label },
      commandContext: { onTap: { innertubeCommand: { showEngagementPanelEndpoint: { identifier: { tag } } } } },
    },
  },
});

function songRows(playlist: DemoPlaylist, from: number, count: number, next: string | null) {
  const toRow = playlist.collaborators ? sharedSongRow : songRow;
  const rows: object[] = playlist.entries.slice(from, from + count).map(toRow);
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
      ...(playlist.collaborators && { facepile: peoplePart(playlist.collaborators, "PAplaylist_collaborate") }),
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

/** The playlist of an album has songs and no head. */
export function withoutHead(answer: ReturnType<typeof playlistAnswer>) {
  const { secondaryContents } = answer.contents.twoColumnBrowseResultsRenderer;
  return { contents: { twoColumnBrowseResultsRenderer: { secondaryContents } } };
}

/** The page names the video of a song that has one, as the real one does. */
export function albumAnswer(album: DemoAlbum, videos: DemoSong[]) {
  const head = {
    musicResponsiveHeaderRenderer: {
      thumbnail: coverPart(album.id),
      title: plain(album.title),
      subtitle: runs({ text: album.type }, DOT, { text: String(album.year) }),
      straplineTextOne: runs(pageRun(album.artist.name, album.artist.id)),
      buttons: [
        {
          musicPlayButtonRenderer: {
            playNavigationEndpoint: { watchPlaylistEndpoint: { playlistId: ALL_SONGS + album.id } },
          },
        },
      ],
    },
  };
  const shown = album.songs.map((song) => videos.find(({ id }) => id === `${song.id}-video`) ?? song);
  const contents = shown.map((song) => songRow({ id: song.id, song }));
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

export const continuations = (next: string | null, kind = "nextContinuationData") =>
  next ? { continuations: [{ [kind]: { continuation: next } }] } : {};

export function playlistListAnswer(playlists: DemoPlaylist[], next: string | null) {
  const grid = { items: [NEW_PLAYLIST_TILE, ...playlists.map(playlistTile)], ...continuations(next) };
  const content = { sectionListRenderer: { contents: [{ gridRenderer: grid }] } };
  return { contents: { singleColumnBrowseResultsRenderer: { tabs: [{ tabRenderer: { content } }] } } };
}

export function morePlaylistsAnswer(playlists: DemoPlaylist[], next: string | null) {
  return { continuationContents: { gridContinuation: { items: playlists.map(playlistTile), ...continuations(next) } } };
}

export const libraryPage = (contents: object[]) => ({
  contents: {
    singleColumnBrowseResultsRenderer: {
      tabs: [{ tabRenderer: { content: { sectionListRenderer: { contents } } } }],
    },
  },
});

const SHUFFLE_ROW = {
  musicResponsiveListItemRenderer: {
    flexColumns: [column(plain("Shuffle all"))],
    navigationEndpoint: { watchPlaylistEndpoint: { playlistId: "MLCT" } },
  },
};

/** Rows of the library have no id of their own. */
function librarySongRow(song: DemoSong) {
  const { musicResponsiveListItemRenderer: row } = songRow({ id: "", song });
  return { musicResponsiveListItemRenderer: { ...row, playlistItemData: { videoId: song.id } } };
}

export const librarySongsAnswer = (songs: DemoSong[], next: string | null) =>
  libraryPage([
    { musicShelfRenderer: { contents: [SHUFFLE_ROW, ...songs.map(librarySongRow)], ...continuations(next) } },
  ]);

export const moreLibrarySongsAnswer = (songs: DemoSong[], next: string | null) => ({
  continuationContents: { musicShelfContinuation: { contents: songs.map(librarySongRow), ...continuations(next) } },
});

/** A shelf for each day. */
export const historyAnswer = (days: { title: string; songs: DemoSong[] }[]) =>
  libraryPage(
    days.map(({ title, songs }) => ({
      musicShelfRenderer: { title: plain(title), contents: songs.map(librarySongRow) },
    })),
  );

function artistRow({ id, name }: DemoArtist, isFollowed: boolean) {
  return {
    musicResponsiveListItemRenderer: {
      thumbnail: coverPart(id),
      flexColumns: [column(plain(name)), column(plain(isFollowed ? "1.2M subscribers" : "11 songs"))],
      navigationEndpoint: isFollowed ? pageEndpoint(id, "ARTIST") : pageEndpoint(`MPLA${id}`, "LIBRARY_ARTIST"),
    },
  };
}

export const libraryArtistsAnswer = (artists: DemoArtist[], isFollowed: boolean, next: string | null) =>
  libraryPage([
    {
      musicShelfRenderer: { contents: artists.map((each) => artistRow(each, isFollowed)), ...continuations(next) },
    },
  ]);

export const moreLibraryArtistsAnswer = (artists: DemoArtist[], next: string | null) => ({
  continuationContents: {
    musicShelfContinuation: { contents: artists.map((each) => artistRow(each, false)), ...continuations(next) },
  },
});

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

type PageKind =
  "ALBUM" | "ARTIST" | "LIBRARY_ARTIST" | "PLAYLIST" | "ARTIST_DISCOGRAPHY" | "TRACK_LYRICS" | "TRACK_RELATED";

export const pageEndpoint = (browseId: string, kind: PageKind, params?: string) => ({
  browseEndpoint: {
    browseId,
    ...(params && { params }),
    browseEndpointContextSupportedConfigs: {
      browseEndpointContextMusicConfig: { pageType: `MUSIC_PAGE_TYPE_${kind}` },
    },
  },
});

/** What an address opens. */
export const addressAnswer = (browseId: string, kind: PageKind) => ({ endpoint: pageEndpoint(browseId, kind) });

const isVideo = ({ id }: DemoSong) => id.endsWith("-video");

const watchEndpoint = (song: DemoSong) => ({
  watchEndpoint: {
    videoId: song.id,
    watchEndpointMusicSupportedConfigs: {
      watchEndpointMusicConfig: { musicVideoType: `MUSIC_VIDEO_TYPE_${isVideo(song) ? "OMV" : "ATV"}` },
    },
  },
});

const playOverlay = (song: DemoSong) => ({
  musicItemThumbnailOverlayRenderer: {
    content: { musicPlayButtonRenderer: { playNavigationEndpoint: watchEndpoint(song) } },
  },
});

export const LISTENERS = { text: "1.2M monthly audience" };

export function tile(coverName: string, title: string, navigationEndpoint: object, ...subtitle: object[]) {
  const thumbnailRenderer = coverPart(coverName);
  return {
    musicTwoRowItemRenderer: {
      thumbnailRenderer,
      title: plain(title),
      navigationEndpoint,
      subtitle: runs(...subtitle),
    },
  };
}
export function albumTile({ id, title, type, year }: DemoAlbum, saysKind: boolean) {
  const facts = [...(saysKind ? [{ text: type }, DOT] : []), { text: String(year) }];
  const { musicTwoRowItemRenderer } = tile(id, title, pageEndpoint(id, "ALBUM"), ...facts);
  return { musicTwoRowItemRenderer: { ...musicTwoRowItemRenderer, thumbnailOverlay: albumButton(id) } };
}
/** The button on the picture of an album that plays it. */
export const albumButton = (id: string) => {
  const playNavigationEndpoint = { watchPlaylistEndpoint: { playlistId: ALL_SONGS + id } };
  return { musicItemThumbnailOverlayRenderer: { content: { musicPlayButtonRenderer: { playNavigationEndpoint } } } };
};
export const videoTile = (video: DemoSong) =>
  tile(video.album.id, video.title, watchEndpoint(video), ...artistRuns(video), DOT, { text: "3.4M views" });
export const artistTile = ({ id, name }: DemoArtist) => tile(id, name, pageEndpoint(id, "ARTIST"), LISTENERS);

/** A playlist outside the library, where the whole tile is the link. */
export const linkedPlaylistTile = ({ id, title, owner }: DemoPlaylist) =>
  tile(id, title, pageEndpoint(`VL${id}`, "PLAYLIST"), { text: `Playlist • ${owner ?? ACCOUNT_NAME}` });

/**
 * A shelf of tiles, with `line` above its title. `more` leads to the full list behind it, and `artist` makes the title
 * lead to the page of that artist. Without contents there is no shelf.
 */
export function shelf(title: string, contents: object[], more?: object, line?: string, artist?: DemoArtist) {
  if (!contents.length) return [];
  const button = more && { moreContentButton: { buttonRenderer: { navigationEndpoint: more } } };
  const strapline = line && { strapline: plain(line) };
  const titleRuns = artist
    ? runs({ text: title, navigationEndpoint: pageEndpoint(artist.id, "ARTIST") })
    : plain(title);
  const header = { musicCarouselShelfBasicHeaderRenderer: { title: titleRuns, ...strapline, ...button } };
  return [{ musicCarouselShelfRenderer: { header, contents } }];
}

export type DemoArtistPage = {
  artist: DemoArtist;
  /** In the order of the page: the most played first. */
  songs: DemoSong[];
  albums: DemoAlbum[];
  singles: DemoAlbum[];
  videos: DemoSong[];
  similar: DemoArtist[];
  allSongsId: string;
  isFollowed: boolean;
};

/** The channel to follow has another id than the page of the artist, as for many artists of YouTube Music. */
export const channelOf = ({ id }: DemoArtist) => `${id}-channel`;

const TOP_SONGS = 5;
/** A shelf shows this many releases; its full list has them all. */
export const RELEASES_ON_PAGE = 3;

export function artistAnswer({
  artist,
  songs,
  albums,
  singles,
  videos,
  similar,
  allSongsId,
  isFollowed,
}: DemoArtistPage) {
  const releases = (title: string, all: DemoAlbum[], saysKind: boolean, params: string) => {
    const tiles = all.slice(0, RELEASES_ON_PAGE).map((album) => albumTile(album, saysKind));
    const hasMore = all.length > RELEASES_ON_PAGE;
    return shelf(title, tiles, hasMore ? pageEndpoint(`MPAD${artist.id}`, "ARTIST_DISCOGRAPHY", params) : undefined);
  };
  const topSongs = {
    musicShelfRenderer: {
      title: plain("Top songs"),
      contents: songs.slice(0, TOP_SONGS).map((song) => songRow({ id: song.id, song })),
      ...(songs.length > TOP_SONGS && { bottomEndpoint: pageEndpoint(`VL${allSongsId}`, "PLAYLIST") }),
    },
  };
  const contents = [
    topSongs,
    ...releases("Albums", albums, false, "albums"),
    ...releases("Singles & EPs", singles, true, "singles"),
    ...shelf("Videos", videos.map(videoTile)),
    ...shelf("Fans might also like", similar.map(artistTile)),
  ];
  return {
    header: {
      musicImmersiveHeaderRenderer: {
        title: plain(artist.name),
        thumbnail: coverPart(artist.id),
        monthlyListenerCount: runs(LISTENERS),
        startRadioButton: {
          buttonRenderer: {
            navigationEndpoint: { watchEndpoint: { videoId: songs[0]?.id, playlistId: `RDEM${artist.id}` } },
          },
        },
        subscriptionButton: {
          subscribeButtonRenderer: { channelId: channelOf(artist), subscribed: isFollowed },
        },
      },
    },
    contents: {
      singleColumnBrowseResultsRenderer: {
        tabs: [{ tabRenderer: { content: { sectionListRenderer: { contents } } } }],
      },
    },
  };
}

export function releasesAnswer(albums: DemoAlbum[]) {
  const content = {
    sectionListRenderer: { contents: [{ gridRenderer: { items: albums.map((each) => albumTile(each, true)) } }] },
  };
  return { contents: { singleColumnBrowseResultsRenderer: { tabs: [{ tabRenderer: { content } }] } } };
}

export type DemoFound =
  | { kind: "song"; song: DemoSong }
  | { kind: "video"; song: DemoSong }
  | { kind: "album"; album: DemoAlbum }
  | { kind: "artist"; artist: DemoArtist }
  | { kind: "playlist"; playlist: DemoPlaylist };

const KIND_WORDS = { song: "Song", video: "Video", artist: "Artist", playlist: "Playlist" };

export function foundRow(found: DemoFound, saysKind: boolean) {
  const line = (word: string, ...facts: object[]) => runs(...(saysKind ? [{ text: word }, DOT] : []), ...facts);
  const row = (coverName: string, title: object, facts: object, rest: object) => ({
    musicResponsiveListItemRenderer: {
      thumbnail: coverPart(coverName),
      flexColumns: [column(runs(title)), column(facts)],
      ...rest,
    },
  });
  if (found.kind === "artist") {
    const { id, name } = found.artist;
    return row(id, { text: name }, runs({ text: "Artist" }, DOT, LISTENERS), {
      navigationEndpoint: pageEndpoint(id, "ARTIST"),
    });
  }
  if (found.kind === "album") {
    const { id, title, type, artist, year } = found.album;
    const facts = runs({ text: type }, DOT, pageRun(artist.name, artist.id), DOT, { text: String(year) });
    return row(id, { text: title }, facts, {
      navigationEndpoint: pageEndpoint(id, "ALBUM"),
      overlay: albumButton(id),
    });
  }
  if (found.kind === "playlist") {
    const { id, title, owner } = found.playlist;
    const facts = line(KIND_WORDS.playlist, { text: owner ?? ACCOUNT_NAME }, DOT, { text: "12K views" });
    return row(id, { text: title }, facts, { navigationEndpoint: pageEndpoint(`VL${id}`, "PLAYLIST") });
  }
  const { song, kind } = found;
  const middle = kind === "song" ? pageRun(song.album.title, song.album.id) : { text: "3.4M views" };
  const facts = line(KIND_WORDS[kind], ...artistRuns(song), DOT, middle, DOT, { text: clock(song.seconds) });
  const content = { musicPlayButtonRenderer: { playNavigationEndpoint: watchEndpoint(song) } };
  const overlay = { musicItemThumbnailOverlayRenderer: { content } };
  return row(song.album.id, { text: song.title, navigationEndpoint: watchEndpoint(song) }, facts, { overlay });
}

/** Each search starts with a message that holds only a button. */
const ABOUT_RESULTS = { itemSectionRenderer: { contents: [{ messageRenderer: { button: {} } }] } };
const noResults = (typed: string) => ({
  itemSectionRenderer: { contents: [{ messageRenderer: { text: plain(`No results for ${typed}`) } }] },
});

function searchPage(contents: object[]) {
  const content = { sectionListRenderer: { contents: [ABOUT_RESULTS, ...contents] } };
  return { contents: { tabbedSearchResultsRenderer: { tabs: [{ tabRenderer: { content } }] } } };
}

/** All kinds mixed, one section a result. */
export const searchAnswer = (typed: string, found: DemoFound[]) =>
  searchPage(
    found.length
      ? found.map((each) => ({ itemSectionRenderer: { contents: [foundRow(each, true)] } }))
      : [noResults(typed)],
  );

export function searchOfKindAnswer(typed: string, found: DemoFound[], next: string | null) {
  if (!found.length) return searchPage([noResults(typed)]);
  return searchPage([
    { musicShelfRenderer: { contents: found.map((each) => foundRow(each, false)), ...continuations(next) } },
  ]);
}

export const moreFoundAnswer = (found: DemoFound[], next: string | null) => ({
  continuationContents: {
    musicShelfContinuation: { contents: found.map((each) => foundRow(each, false)), ...continuations(next) },
  },
});

export function suggestionsAnswer(phrases: string[], results: DemoFound[]) {
  const section = (contents: object[]) => ({ searchSuggestionsSectionRenderer: { contents } });
  const words = phrases.map((phrase) => ({ searchSuggestionRenderer: { suggestion: plain(phrase) } }));
  return { contents: [section(words), section(results.map((each) => foundRow(each, true)))] };
}
