import assert from "node:assert/strict";
import { test } from "node:test";
import { namesVideos, readAlbum, withRecordings } from "../../src/youtube/album.ts";
import { findPart, UnreadableAnswer } from "../../src/youtube/answer.ts";
import { recordedAnswer, without } from "../answers.ts";

const answer = recordedAnswer("signed-out-album");

test("a recorded album gives what its head says", () => {
  const { songs, cover, ...head } = readAlbum(answer, "MPREone");
  assert.deepEqual(head, {
    id: "MPREone",
    title: "text4",
    playlistId: "OLAK5uy_id2",
    kind: "text91",
    artists: [{ id: "UCid54", name: "text53" }],
    year: 1111,
  });
  assert.equal(songs.length, 5);
});

for (const written of ["1997", "1997年", "1997.", "1997. g.", "1997 г."]) {
  test(`the year of an album written as "${written}" is read, and its kind too`, () => {
    const translated = structuredClone(answer);
    const head = findPart(translated, "musicResponsiveHeaderRenderer") as Record<string, unknown>;
    head.subtitle = { runs: [{ text: "Album" }, { text: " • " }, { text: written }] };
    const { kind, year } = readAlbum(translated, "MPREone");
    assert.deepEqual([kind, year], ["Album", 1997]);
  });
}

test("an album whose head gives only the year has no kind", () => {
  const plain = structuredClone(answer);
  const head = findPart(plain, "musicResponsiveHeaderRenderer") as Record<string, unknown>;
  head.subtitle = { runs: [{ text: "1997" }] };
  const { kind, year } = readAlbum(plain, "MPREone");
  assert.deepEqual([kind, year], [null, 1997]);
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

test("a recorded album with music videos among its songs says so", () => {
  assert.equal(namesVideos(answer), true);
});

test("an album of recordings only says that it names no videos", () => {
  const text = JSON.stringify(answer).replaceAll("MUSIC_VIDEO_TYPE_OMV", "MUSIC_VIDEO_TYPE_ATV");
  assert.equal(namesVideos(JSON.parse(text)), false);
});

test("a recording takes the place of the video only when it has the same title and can be played", () => {
  const album = readAlbum(answer, "MPREone");
  const [first, second, third] = album.songs;
  assert.ok(first && second && third, "the album has three songs");
  const recordings = [
    { ...first, videoId: "recording1", seconds: 200 },
    { ...second, videoId: "recording2", title: "Another song" },
    { ...third, videoId: "recording3", isAvailable: false },
  ];
  assert.deepEqual(withRecordings(album, recordings).songs, [
    { ...first, videoId: "recording1", seconds: 200 },
    ...album.songs.slice(1),
  ]);
});
