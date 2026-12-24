import assert from "node:assert/strict";
import { test } from "node:test";
import { type Problem, problemOf, YouTubeMusic } from "../../src/library/youtube-music.ts";
import { recordedAnswer, without } from "../answers.ts";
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
