import assert from "node:assert/strict";
import { test } from "node:test";
import { readAlbum } from "../../src/youtube/album.ts";
import { findPart, UnreadableAnswer } from "../../src/youtube/answer.ts";
import { recordedAnswer, without } from "../answers.ts";

const answer = recordedAnswer("signed-out-album");

test("a recorded album gives what its head says", () => {
  const { songs, cover, ...head } = readAlbum(answer, "MPREone");
  assert.deepEqual(head, {
    id: "MPREone",
    title: "text4",
    kind: "text91",
    artists: [{ id: "UCid54", name: "text53" }],
    year: 1111,
  });
  assert.equal(songs.length, 5);
});

test("a song that names its own artist keeps it, as on a compilation", () => {
  const compilation = structuredClone(answer);
  const guest = { text: "Guest", navigationEndpoint: { browseEndpoint: { browseId: "UCguest" } } };
  const columns = findPart(compilation, "flexColumns") as object[];
  columns[1] = { musicResponsiveListItemFlexColumnRenderer: { text: { runs: [guest] } } };
  const { songs, artists } = readAlbum(compilation, "MPREone");
  assert.deepEqual(songs[0]?.artists, [{ id: "UCguest", name: "Guest" }]);
  assert.deepEqual(songs[1]?.artists, artists);
});

test("a song of an album takes the artist, the album and the cover from the head", () => {
  const { songs, cover } = readAlbum(answer, "MPREone");
  assert.deepEqual(songs[0], {
    videoId: "id1",
    title: "text4",
    artists: [{ id: "UCid54", name: "text53" }],
    album: { id: "MPREone", name: "text4" },
    seconds: 239,
    cover,
    like: "none",
    isAvailable: true,
  });
});

for (const missing of ["musicShelfRenderer", "musicResponsiveHeaderRenderer"]) {
  test(`an album without ${missing} is reported, not read as empty`, () => {
    assert.throws(() => readAlbum(without(answer, missing), "MPREone"), UnreadableAnswer);
  });
}
