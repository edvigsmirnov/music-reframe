import assert from "node:assert/strict";
import { test } from "node:test";
import { findPart, list, UnreadableAnswer } from "../../src/youtube/answer.ts";
import { readPlaylistList } from "../../src/youtube/library.ts";
import { recordedAnswer, without } from "../answers.ts";
import { pageRun } from "../pretend/answers.ts";

const answer = recordedAnswer("signed-in-playlists");

test("the library lists its playlists without the tile for a new one", () => {
  const { items, next } = readPlaylistList(answer);
  assert.deepEqual(
    items.map(({ id, songCount }) => [id, songCount]),
    [
      ["LM", null],
      ["PLid35", 111],
      ["PLid41", 11],
      ["PLid44", 111],
      ["PLid47", 111],
      ["PLid50", 11],
    ],
  );
  assert.equal(next, "id52");
});

for (const [line, count] of [
  [{ text: "1,240 songs" }, 1240],
  [{ text: "트랙 991개" }, 991],
  [{ text: "Nyimbo 991" }, 991],
  [{ text: "ශ්‍රව්‍ය ඛණ්ඩ 991ක්" }, 991],
  [{ text: "Auto playlist" }, null],
  [{ text: "Anna91" }, null],
  [pageRun("DJ 99", "UCowner"), null],
] as const) {
  test(`a playlist with the line "${line.text}" has the number of songs ${count}`, () => {
    const title = { runs: [pageRun("Rain", "VLPLrain")] };
    const tile = { musicTwoRowItemRenderer: { title, subtitle: { runs: [line] } } };
    const { items } = readPlaylistList({ continuationContents: { gridContinuation: { items: [tile] } } });
    assert.deepEqual(
      items.map(({ songCount }) => songCount),
      [count],
    );
  });
}

test("a following part of the library is read the same way", () => {
  const [tile] = readPlaylistList(answer).items;
  const items = list(findPart(answer, "gridRenderer"), "items");
  const page = readPlaylistList({ continuationContents: { gridContinuation: { items } } });
  assert.deepEqual([page.items[0], page.next], [tile, null]);
});

test("an answer without the grid is reported, not read as an empty library", () => {
  assert.throws(() => readPlaylistList(without(answer, "gridRenderer")), UnreadableAnswer);
});
