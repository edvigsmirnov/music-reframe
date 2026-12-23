// The made-up music in the shapes of YouTube Music's answers for radios, songs, the home page, charts and moods.
import {
  albumTile,
  artistTile,
  continuations,
  type DemoFound,
  foundRow,
  libraryPage,
  linkedPlaylistTile,
  pageEndpoint,
  plain,
  queueItem,
  runs,
  shelf,
  videoTile,
} from "./answers.ts";
import type { DemoArtist, DemoSong } from "./music.ts";

/** A row of music on a page, such as "Listen again" on the home page. */
export type DemoShelf = { title: string; line?: string; artist?: DemoArtist; items: DemoFound[] };

/** Songs stand as rows, everything else as tiles. */
function shelfItem(found: DemoFound) {
  switch (found.kind) {
    case "song":
      return foundRow(found, false);
    case "video":
      return videoTile(found.song);
    case "album":
      return albumTile(found.album, true);
    case "artist":
      return artistTile(found.artist);
    case "playlist":
      return linkedPlaylistTile(found.playlist);
  }
}

const shelfOf = ({ title, line, artist, items }: DemoShelf) =>
  shelf(title, items.map(shelfItem), undefined, line, artist);

/** Ends with an offer to improve the suggestions, which lists no music. */
export function homeAnswer(shelves: DemoShelf[], next: string | null) {
  const sectionListRenderer = {
    contents: [...shelves.flatMap(shelfOf), { musicTastebuilderShelfRenderer: {} }],
    ...continuations(next),
  };
  const tabs = [{ tabRenderer: { content: { sectionListRenderer } } }];
  return { contents: { singleColumnBrowseResultsRenderer: { tabs } } };
}

export const moreHomeAnswer = (shelves: DemoShelf[], next: string | null) => ({
  continuationContents: { sectionListContinuation: { contents: shelves.flatMap(shelfOf), ...continuations(next) } },
});

export const shelvesAnswer = (shelves: DemoShelf[]) => libraryPage(shelves.flatMap(shelfOf));

export type DemoMoods = { title: string; names: string[] }[];

export const moodsAnswer = (groups: DemoMoods) =>
  libraryPage(
    groups.map(({ title, names }) => ({
      gridRenderer: {
        header: { gridHeaderRenderer: { title: plain(title) } },
        items: names.map((name) => ({
          musicNavigationButtonRenderer: {
            buttonText: plain(name),
            clickCommand: { browseEndpoint: { browseId: "FEmusic_moods_and_genres_category", params: name } },
          },
        })),
      },
    })),
  );

type SongPageIds = { lyrics: string | null; related: string };

/** What belongs to a playing song: the tabs of its page and the start of its queue. */
export function nextAnswer(songs: DemoSong[], pages: SongPageIds | null, next: string | null) {
  const playlistPanelRenderer = {
    contents: songs.map(queueItem),
    ...continuations(next, "nextRadioContinuationData"),
  };
  const tabs = [
    { tabRenderer: { content: { musicQueueRenderer: { content: { playlistPanelRenderer } } } } },
    { tabRenderer: pages?.lyrics ? { endpoint: pageEndpoint(pages.lyrics, "TRACK_LYRICS") } : { unselectable: true } },
    { tabRenderer: pages ? { endpoint: pageEndpoint(pages.related, "TRACK_RELATED") } : { unselectable: true } },
  ];
  return {
    contents: {
      singleColumnMusicWatchNextResultsRenderer: {
        tabbedRenderer: { watchNextTabbedResultsRenderer: { tabs } },
      },
    },
  };
}

export const moreRadioAnswer = (songs: DemoSong[], next: string | null) => ({
  continuationContents: {
    playlistPanelContinuation: {
      contents: songs.map(queueItem),
      ...continuations(next, "nextRadioContinuationData"),
    },
  },
});

const sectionList = (contents: object[]) => ({ contents: { sectionListRenderer: { contents } } });

export const lyricsAnswer = (lines: string[]) =>
  sectionList([
    { musicDescriptionShelfRenderer: { description: plain(lines.join("\n")), footer: plain("Source: Demo Words") } },
  ]);

export const relatedAnswer = (shelves: DemoShelf[]) =>
  sectionList([...shelves.flatMap(shelfOf), { musicDescriptionShelfRenderer: { description: plain("About") } }]);

export function creditsAnswer(credits: { role: string; names: string[] }[]) {
  const sections = credits.map(({ role, names }) => ({
    dismissableDialogContentSectionRenderer: {
      title: plain(role),
      subtitle: runs(...names.flatMap((name, index) => [...(index ? [{ text: "\n" }] : []), { text: name }])),
    },
  }));
  const popup = { dismissableDialogRenderer: { title: "Song credits", ...(credits.length && { sections }) } };
  return { onResponseReceivedActions: [{ openPopupAction: { popup, popupType: "DIALOG" } }] };
}

export const playerAnswer = (day: string) => ({
  microformat: { microformatDataRenderer: { publishDate: `${day}T00:00:00-08:00` } },
});
