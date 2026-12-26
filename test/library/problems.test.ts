import assert from "node:assert/strict";
import { test } from "node:test";
import { Albums } from "../../src/library/albums.ts";
import { Artists } from "../../src/library/artists.ts";
import { LibraryPlaces } from "../../src/library/library-places.ts";
import { Playlists } from "../../src/library/playlists.ts";
import { Recommendations } from "../../src/library/recommendations.ts";
import { Search } from "../../src/library/search.ts";
import { type Problem, problemOf, YouTubeMusic } from "../../src/library/youtube-music.ts";
import { UnreadableAnswer } from "../../src/youtube/answer.ts";
import { recordedAnswer, without } from "../answers.ts";
import { MemoryStore } from "../memory-store.ts";
import { refusalAnswer } from "../pretend/edit-answers.ts";
import { PretendYouTube } from "../pretend/pretend-youtube.ts";

/** What stands in an answer for a playlist, album or artist that does not exist, as the real page gives it. */
const GONE = { responseContext: {}, trackingParams: "", microformat: {} };

const readings: [what: string, read: (music: YouTubeMusic) => Promise<unknown>][] = [
  ["playlist", (music) => music.playlistStart("PLone")],
  ["album", (music) => music.album("MPREb_one")],
  ["artist", (music) => music.artist("UCone")],
];

/** The reason why `read` fails when YouTube Music gives this answer; null when it does not fail. */
function problemWith(answer: unknown, read: (music: YouTubeMusic) => Promise<unknown>): Promise<Problem | null> {
  const youtube = Object.assign(new PretendYouTube(), { call: async () => JSON.stringify(answer) });
  return read(new YouTubeMusic(youtube)).then(() => null, problemOf);
}

for (const [what, read] of readings) {
  test(`${what}: a page without contents is missing, not changed`, async () => {
    assert.equal(await problemWith(GONE, read), "missing");
  });
}

const changedPlaylist = without(recordedAnswer("signed-out-playlist"), "musicPlaylistShelfRenderer");
for (const [what, answer, problem] of [
  ["a playlist in an unknown form", changedPlaylist, "changed"],
  ["a refusal of something that does not exist", refusalAnswer(404), "missing"],
  ["a refusal for the moment", refusalAnswer(503), "unreachable"],
] satisfies [string, unknown, Problem][]) {
  test(`${what} is ${problem}`, async () => {
    assert.equal(await problemWith(answer, (music) => music.playlistStart("PLone")), problem);
  });
}

const openings: [what: string, open: (music: YouTubeMusic) => Promise<unknown>][] = [
  ["a playlist", (music) => new Playlists(music, new MemoryStore(), "account").open("PLone")],
  ["the list of playlists", (music) => new Playlists(music, new MemoryStore(), "account").readList()],
  ["an album", (music) => new Albums(music, new MemoryStore(), "account").open("MPREb_one")],
  ["an artist", (music) => new Artists(music, new MemoryStore(), "account").open("UCone")],
  ["a list of the library", (music) => new LibraryPlaces(music, new MemoryStore(), "account").open("albums")],
  ["the home page", (music) => new Recommendations(music, new MemoryStore(), "account").open("home")],
  ["a search", (music) => new Search(music).open("words", null)],
];

for (const [what, open] of openings) {
  test(`${what} in an unknown form leaves its exact reason in the console`, async (context) => {
    const reported = context.mock.method(console, "error", () => {});
    const call = async () => JSON.stringify({ contents: { unknownForm: {} } });
    await open(new YouTubeMusic(Object.assign(new PretendYouTube(), { call })));
    const reasons = reported.mock.calls.map(({ arguments: [, reason] }) => reason);
    assert.deepEqual(
      reasons.map((reason) => reason instanceof UnreadableAnswer),
      [true],
    );
  });
}
