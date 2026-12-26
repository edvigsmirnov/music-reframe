import assert from "node:assert/strict";
import { test } from "node:test";
import { findPart, UnreadableAnswer } from "../../src/youtube/answer.ts";
import { readFoundCard } from "../../src/youtube/found.ts";
import {
  readMoreFound,
  readSearch,
  readSearchOfKind,
  readSuggestions,
  type SearchKind,
} from "../../src/youtube/search.ts";
import type { Found } from "../../src/youtube/types.ts";
import { recordedAnswer, without } from "../answers.ts";
import { albumButton, column, DOT, pageEndpoint, pageRun, runs } from "../pretend/answers.ts";

const answer = recordedAnswer("signed-out-search");
const nameOf = (found: Found) =>
  "song" in found ? found.song.title : "album" in found ? found.album.title : found.item.name;

test("a search over all kinds starts with the best result and leaves out podcasts and profiles", () => {
  const found = readSearch(answer);
  assert.deepEqual(
    found.slice(0, 4).map((each) => [each.kind, nameOf(each)]),
    [
      ["video", "text5"],
      ["video", "text12"],
      ["video", "text16"],
      ["song", "text5"],
    ],
  );
  assert.deepEqual(new Set(found.map(({ kind }) => kind)), new Set(["video", "song", "artist", "album", "playlist"]));
});

test("the episodes of podcasts do not stand among the videos", () => {
  const videos = readSearch(answer).filter(({ kind }) => kind === "video");
  assert.deepEqual(videos.map(nameOf), ["text5", "text12", "text16", "text27", "text31", "text35"]);
});

test("a result below the best one carries its artist and its length", () => {
  const second = readSearch(answer)[1];
  assert.ok(second?.kind === "video");
  assert.deepEqual(
    second.song.artists.map(({ name }) => name),
    ["text13"],
  );
  assert.equal(second.song.seconds, 265);
});

test("a found video names its length apart from its other facts", () => {
  const second = readSearch(answer)[1];
  assert.ok(second?.kind === "video");
  assert.equal(second.facts, "text13 · 11word word");
});

for (const { kind, server } of [
  { kind: "song", server: "lh3.googleusercontent.com" },
  { kind: "video", server: "i.ytimg.com" },
]) {
  test(`a result without a type and with a picture from ${server} is a ${kind}`, () => {
    const thumbnails = [{ url: `https://${server}/picture`, width: 60, height: 60 }];
    const row = {
      flexColumns: [column(runs({ text: "Low Water" })), column(runs({ text: "Song" }, DOT, { text: "Odd Harbour" }))],
      thumbnail: { musicThumbnailRenderer: { thumbnail: { thumbnails } } },
      navigationEndpoint: { watchEndpoint: { videoId: "low-water" } },
    };
    const page = searchPage({ itemSectionRenderer: { contents: [{ musicResponsiveListItemRenderer: row }] } });
    assert.deepEqual(
      readSearch(page).map((found) => [found.kind, nameOf(found)]),
      [[kind, "Low Water"]],
    );
  });
}

test("songs and albums below an artist belong to that artist", () => {
  const row = (title: string, facts: object[], lead: object) => ({
    musicResponsiveListItemRenderer: { flexColumns: [column(runs({ text: title })), column(runs(...facts))], ...lead },
  });
  const watch = { watchEndpoint: { videoId: "low-water" } };
  const card = {
    title: { runs: [{ text: "Odd Harbour", navigationEndpoint: pageEndpoint("UCodd", "ARTIST") }] },
    subtitle: runs({ text: "Artist" }, DOT, { text: "71.3M monthly audience" }),
    contents: [
      row("Low Water", [{ text: "Song" }, DOT, { text: "5:02" }], { navigationEndpoint: watch }),
      row("Tide Tables", [{ text: "Album" }, DOT, { text: "2026" }], {
        navigationEndpoint: pageEndpoint("MPREb_one", "ALBUM"),
      }),
    ],
  };
  const [, song, album] = readSearch(searchPage({ musicCardShelfRenderer: card }));
  const artists = [{ id: "UCodd", name: "Odd Harbour" }];
  assert.ok(song && "song" in song);
  assert.deepEqual([song.song.title, song.song.artists, song.song.seconds], ["Low Water", artists, 302]);
  assert.ok(album?.kind === "album");
  assert.deepEqual([album.album.kind, album.album.artists, album.album.year], ["Album", artists, 2026]);
});

test("the best result carries its artist and its length", () => {
  const [best] = readSearch(answer);
  assert.ok(best?.kind === "video");
  assert.deepEqual(best.song.artists, [{ id: "UCid8", name: "text7" }]);
  assert.equal(best.song.seconds, 237);
});

test("a found album says its kind, its artist, its year and its own playlist", () => {
  const album = readSearch(answer).find(({ kind }) => kind === "album");
  assert.ok(album?.kind === "album");
  const { kind, artists, year, playlistId } = album.album;
  assert.deepEqual([kind, artists, year], ["Single", [{ id: "UCid8", name: "text7" }], 1111]);
  assert.equal(playlistId, "OLAK5uy_id45");
});

for (const [name, facts, expected] of [
  ["a linked artist named like a year", [pageRun("1975", "UCone"), DOT, { text: "2019年" }], ["UCone", 2019]],
  ["an artist without a page named like the year", [{ text: "2019" }, DOT, { text: "2019" }], [null, 2019]],
  ["a linked artist named like a year and no year", [pageRun("1975", "UCone")], ["UCone", null]],
] as const) {
  test(`a found album with ${name} keeps the artist and the year apart`, () => {
    const row = {
      flexColumns: [column(runs({ text: "Tide Tables" })), column(runs({ text: "Single" }, DOT, ...facts))],
      navigationEndpoint: pageEndpoint("MPREb_one", "ALBUM"),
    };
    const [found] = readSearch(
      searchPage({ itemSectionRenderer: { contents: [{ musicResponsiveListItemRenderer: row }] } }),
    );
    assert.ok(found?.kind === "album", "the row is an album");
    const { kind, artists, year } = found.album;
    assert.deepEqual([kind, artists.length, artists[0]?.id, year], ["Single", 1, ...expected]);
  });
}

test("a found playlist has its id without VL and the line below its name", () => {
  const playlist = readSearch(answer).find(({ kind }) => kind === "playlist");
  assert.ok(playlist?.kind === "playlist");
  assert.equal(playlist.item.id, "PLid49");
  assert.equal(playlist.item.facts, "text51 · 111 word");
});

const kinds: [kind: SearchKind, file: string][] = [
  ["song", "signed-out-searchSongs"],
  ["artist", "signed-out-searchArtists"],
  ["album", "signed-out-searchAlbums"],
  ["video", "signed-out-searchVideos"],
  ["playlist", "signed-out-searchPlaylists"],
];
for (const [kind, file] of kinds) {
  test(`a search for the kind ${kind} gives three results of that kind`, () => {
    const { items } = readSearchOfKind(recordedAnswer(file), kind);
    assert.deepEqual(
      items.map((each) => each.kind),
      [kind, kind, kind],
    );
  });
}

test("found songs carry album and length, and a token leads to more of them", () => {
  const { items, next } = readSearchOfKind(recordedAnswer("signed-out-searchSongs"), "song");
  const [first] = items;
  assert.ok(first?.kind === "song");
  assert.equal(first.song.seconds, 239);
  assert.equal(first.song.album?.name, "text7");
  assert.notEqual(next, null);
  const more = readMoreFound(recordedAnswer("signed-out-searchSongsNext"), "song");
  assert.equal(more.items.length, 3);
});

/** The page of a search: a message with a button alone, then `sections`. */
function searchPage(...sections: object[]) {
  const about = { itemSectionRenderer: { contents: [{ messageRenderer: { button: {} } }] } };
  const content = { sectionListRenderer: { contents: [about, ...sections] } };
  return { contents: { tabbedSearchResultsRenderer: { tabs: [{ tabRenderer: { content } }] } } };
}

test("an album that is the best result names its own playlist", () => {
  const title = { runs: [{ text: "Tide Tables", navigationEndpoint: pageEndpoint("MPREb_one", "ALBUM") }] };
  const card = readFoundCard({
    title,
    subtitle: { runs: [{ text: "Album" }] },
    thumbnailOverlay: albumButton("MPREb_one"),
  });
  assert.ok(card !== "unreadable" && card?.kind === "album");
  assert.equal(card.album.playlistId, "OLAK5uy_MPREb_one");
});

test("a search that found nothing gives an empty list", () => {
  const message = { messageRenderer: { text: { runs: [{ text: "No results for " }, { text: "abc" }] } } };
  const nothing = searchPage({ itemSectionRenderer: { contents: [message] } });
  assert.deepEqual(readSearch(nothing), []);
  assert.deepEqual(readSearchOfKind(nothing, "song"), { items: [], next: null });
});

test("a search with neither results nor a message is reported, not read as empty", () => {
  assert.throws(() => readSearch(searchPage()), UnreadableAnswer);
  assert.throws(() => readSearchOfKind(searchPage(), "song"), UnreadableAnswer);
  assert.throws(() => readMoreFound({}, "song"), UnreadableAnswer);
});

for (const missing of ["tabbedSearchResultsRenderer", "flexColumns"]) {
  test(`a search without ${missing} is reported, not read as empty`, () => {
    assert.throws(() => readSearch(without(answer, missing)), UnreadableAnswer);
  });
}

for (const [kind, file, artist] of [
  ["song", "signed-out-searchSongs", { id: "UCid9", name: "text8" }],
  ["video", "signed-out-searchVideos", { id: "UCid9", name: "text8" }],
] as const) {
  test(`a result of the search for the kind ${kind} carries its artist`, () => {
    const [first] = readSearchOfKind(recordedAnswer(file), kind).items;
    assert.ok(first && "song" in first, "the first result is a song or a video");
    assert.deepEqual(first.song.artists, [artist]);
  });
}

test("results of one kind that lead nowhere are reported, not read as empty", () => {
  const broken = without(recordedAnswer("signed-out-searchSongs"), "watchEndpoint");
  assert.throws(() => readSearchOfKind(broken, "song"), UnreadableAnswer);
});

test("one result that leads nowhere is left out", () => {
  const songs = recordedAnswer("signed-out-searchSongs");
  const overlay = findPart(songs, "overlay") as Record<string, unknown>;
  delete overlay.musicItemThumbnailOverlayRenderer;
  assert.equal(readSearchOfKind(songs, "song").items.length, 2);
});

for (const [name, odd] of [
  ["of another form", { somethingNewRenderer: {} }],
  ["without a title", { musicResponsiveListItemRenderer: { flexColumns: [] } }],
] as const) {
  test(`one result ${name} is left out, and the others stay`, () => {
    const songs = recordedAnswer("signed-out-searchSongs");
    const expected = readSearchOfKind(songs, "song").items;
    const { contents } = findPart(songs, "musicShelfRenderer") as { contents: object[] };
    contents.splice(1, 0, odd);
    assert.deepEqual(readSearchOfKind(songs, "song").items, expected);
  });
}

test("a best result that cannot be read is left out, and the others stay", () => {
  const broken = structuredClone(answer);
  const card = findPart(broken, "musicCardShelfRenderer") as Record<string, unknown>;
  delete card.title;
  const names = (found: Found[]) => found.map(nameOf);
  assert.deepEqual(names(readSearch(broken)), names(readSearch(answer)).slice(1));
});

test("an answer without sections has no suggestions", () => {
  assert.deepEqual(readSuggestions({}), { phrases: [], results: [] });
});

test("suggestions in an unknown section are reported, not read as empty", () => {
  const broken = without(recordedAnswer("signed-out-suggestions"), "searchSuggestionsSectionRenderer");
  assert.throws(() => readSuggestions(broken), UnreadableAnswer);
});

test("earlier searches of the user stand among the suggested phrases", () => {
  const suggestion = (kind: string, words: string) => ({ [kind]: { suggestion: runs({ text: words }) } });
  const contents = [
    suggestion("historySuggestionRenderer", "low water"),
    suggestion("searchSuggestionRenderer", "low tide"),
  ];
  const suggestions = { contents: [{ searchSuggestionsSectionRenderer: { contents } }] };
  assert.deepEqual(readSuggestions(suggestions), { phrases: ["low water", "low tide"], results: [] });
});

test("suggestions are phrases to search for and results to open", () => {
  const { phrases, results } = readSuggestions(recordedAnswer("signed-out-suggestions"));
  assert.deepEqual(phrases, ["text1text2", "text1text4", "text1text6"]);
  assert.deepEqual(
    results.map((each) => [each.kind, nameOf(each)]),
    [
      ["artist", "text8"],
      ["song", "text11"],
      ["song", "text14"],
    ],
  );
});
