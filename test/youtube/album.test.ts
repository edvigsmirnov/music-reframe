import assert from "node:assert/strict";
import { test } from "node:test";
import { readAlbumFacts } from "../../src/youtube/album.ts";
import { UnreadableAnswer } from "../../src/youtube/answer.ts";
import { recordedAnswer, without } from "../answers.ts";

const answer = recordedAnswer("signed-out-album");

test("a recorded album gives its year and its tracks", () => {
  const { year, tracks } = readAlbumFacts(answer);
  assert.equal(year, 1111);
  assert.equal(tracks.length, 5);
  assert.deepEqual(tracks[0], { videoId: "id1", title: "text4" });
});

for (const missing of ["musicShelfRenderer", "musicResponsiveHeaderRenderer"]) {
  test(`an album without ${missing} is reported, not read as empty`, () => {
    assert.throws(() => readAlbumFacts(without(answer, missing)), UnreadableAnswer);
  });
}
