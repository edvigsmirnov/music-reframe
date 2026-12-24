import assert from "node:assert/strict";
import { test } from "node:test";
import { RefusedRequest, refusalIn } from "../../src/youtube/answer.ts";
import { addition, headChanges, move, readAddedIds, removal } from "../../src/youtube/edits.ts";
import { recordedAnswer, without } from "../answers.ts";
import { entry } from "../made-songs.ts";

test("the rows of added songs read in the order of the request", () => {
  assert.deepEqual(readAddedIds(recordedAnswer("signed-in-editAdded"), 2), ["id3", "id5"]);
});

test("an answer that does not name the row of every added song cannot be read", () => {
  const answer = recordedAnswer("signed-in-editAdded");
  assert.throws(() => readAddedIds(answer, 3), /cannot read the rows of added songs/);
  assert.throws(() => readAddedIds(without(answer, "setVideoId"), 2), /cannot read the rows of added songs/);
});

const refusals: [name: string, code: number | null][] = [
  ["signed-in-editAdded", null],
  ["signed-in-editFailed", 200],
  ["signed-in-editRefused", 400],
  ["signed-out-home", null],
];
for (const [name, code] of refusals) {
  test(`the answer ${name} ${code === null ? "is no refusal" : `is a refusal with the number ${code}`}`, () => {
    assert.equal(refusalIn(recordedAnswer(name)), code);
  });
}

const meanings: [code: number, meaning: Pick<RefusedRequest, "isFinal" | "isSignInMissing">][] = [
  [200, { isFinal: true, isSignInMissing: false }],
  [400, { isFinal: true, isSignInMissing: false }],
  [404, { isFinal: true, isSignInMissing: false }],
  [401, { isFinal: false, isSignInMissing: true }],
  [403, { isFinal: false, isSignInMissing: true }],
  [500, { isFinal: false, isSignInMissing: false }],
];
for (const [code, meaning] of meanings) {
  test(`a refusal with the number ${code} means ${JSON.stringify(meaning)}`, () => {
    const { isFinal, isSignInMissing } = new RefusedRequest("/browse", code);
    assert.deepEqual({ isFinal, isSignInMissing }, meaning);
  });
}

test("the changes stand in a request as YouTube Music takes them", () => {
  assert.deepEqual(addition("video"), {
    action: "ACTION_ADD_VIDEO",
    addedVideoId: "video",
    dedupeOption: "DEDUPE_OPTION_SKIP",
  });
  assert.deepEqual(move({ id: "row", before: "next" }), {
    action: "ACTION_MOVE_VIDEO_BEFORE",
    setVideoId: "row",
    movedSetVideoIdSuccessor: "next",
  });
  assert.deepEqual(move({ id: "row", before: null }), { action: "ACTION_MOVE_VIDEO_BEFORE", setVideoId: "row" });
  assert.deepEqual(removal({ ...entry("row"), song: entry("video").song }), {
    action: "ACTION_REMOVE_VIDEO",
    setVideoId: "row",
    removedVideoId: "video",
  });
  assert.deepEqual(headChanges({ title: "Rain" }), [{ action: "ACTION_SET_PLAYLIST_NAME", playlistName: "Rain" }]);
  assert.deepEqual(headChanges({ privacy: "UNLISTED" }), [
    { action: "ACTION_SET_PLAYLIST_PRIVACY", playlistPrivacy: "UNLISTED" },
  ]);
});
