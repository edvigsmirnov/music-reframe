import assert from "node:assert/strict";
import { test } from "node:test";
import { UnreadableAnswer } from "../../src/youtube/answer.ts";
import { readPublishDay } from "../../src/youtube/release-date.ts";
import { readCredits, readLyrics, readRelated, readSongPages } from "../../src/youtube/song-details.ts";
import { recordedAnswer, without } from "../answers.ts";
import { creditsAnswer, lyricsAnswer, nextAnswer } from "../pretend/discovery-answers.ts";

test("the tabs of a song name the pages of its lyrics and of related music", () => {
  const { lyrics, related } = readSongPages(recordedAnswer("signed-out-songNext"));
  assert.match(lyrics ?? "", /^id\d+$/);
  assert.match(related ?? "", /^id\d+$/);
  assert.notEqual(lyrics, related);
});

test("lyrics, credits and related music of an account are read like those without one", () => {
  assert.ok(readSongPages(recordedAnswer("signed-in-songNext")).lyrics);
  assert.deepEqual(readLyrics(recordedAnswer("signed-in-lyrics")), { text: "text1097", source: "text1099" });
  assert.deepEqual(readCredits(recordedAnswer("signed-in-credits"))[1], {
    role: "text1188",
    names: ["text266", "text1189"],
  });
  assert.deepEqual(
    readRelated(recordedAnswer("signed-in-related")).map(({ found }) => found[0]?.kind),
    ["song", "artist", "album"],
  );
});

test("a song whose tabs lead nowhere has no pages", () => {
  assert.deepEqual(readSongPages(nextAnswer([], null, null)), { lyrics: null, related: null });
});

test("a song without tabs is reported, not read as one without lyrics", () => {
  assert.throws(() => readSongPages(without(recordedAnswer("signed-out-songNext"), "tabs")), UnreadableAnswer);
});

test("lyrics come with their source", () => {
  assert.deepEqual(readLyrics(recordedAnswer("signed-out-lyrics")), { text: "text1", source: "text3" });
});

test("the lines of the lyrics stay apart", () => {
  assert.equal(readLyrics(lyricsAnswer(["one", "", "two"]))?.text, "one\n\ntwo");
});

test("a page that says there are no lyrics gives none", () => {
  const answer = { contents: { messageRenderer: { text: { runs: [{ text: "Lyrics not available" }] } } } };
  assert.equal(readLyrics(answer), null);
});

test("credits give each role with its names", () => {
  assert.deepEqual(readCredits(recordedAnswer("signed-out-credits")).slice(0, 2), [
    { role: "text2", names: ["text3"] },
    { role: "text4", names: ["text5", "text6", "text7"] },
  ]);
});

test("an empty line among the names of a credit is no name", () => {
  const answer = creditsAnswer([{ role: "Written by", names: ["Odd Harbour", "", "Coral Static"] }]);
  assert.deepEqual(readCredits(answer), [{ role: "Written by", names: ["Odd Harbour", "Coral Static"] }]);
});

test("related music has the songs, playlists, artists and albums on their shelves", () => {
  const shelves = readRelated(recordedAnswer("signed-out-related"));
  assert.deepEqual(
    shelves.map(({ found }) => found[0]?.kind),
    ["song", "playlist", "song", "artist", "album"],
  );
  const [first] = shelves;
  assert.equal(first?.title, "text1");
  assert.equal(first?.found.length, 3);
});

test("the shelf with more music of the artist has the small line above its title", () => {
  assert.equal(typeof readRelated(recordedAnswer("signed-out-related")).at(-1)?.line, "string");
});

test("a song's date is read as a day", () => {
  assert.equal(readPublishDay(recordedAnswer("signed-out-player")), "2008-07-18");
});

for (const [name, key, read] of [
  ["lyrics", "musicDescriptionShelfRenderer", readLyrics],
  ["credits", "dismissableDialogRenderer", readCredits],
  ["related", "contents", readRelated],
  ["related", "title", readRelated],
  ["player", "microformatDataRenderer", readPublishDay],
] as const) {
  test(`${name} without ${key} is reported, not read as empty`, () => {
    assert.throws(() => read(without(recordedAnswer(`signed-out-${name}`), key)), UnreadableAnswer);
  });
}
