import assert from "node:assert/strict";
import { test } from "node:test";
import { findPart, list, UnreadableAnswer } from "../../src/youtube/answer.ts";
import { readQueue, readRadio } from "../../src/youtube/queue.ts";
import { recordedAnswer, without } from "../answers.ts";

const itemsOf = (answer: unknown) =>
  (answer as { queueDatas: { content: unknown }[] }).queueDatas.map(({ content }) => content);

test("the page's queue gives its songs with artist, album and length", () => {
  const songs = readQueue(itemsOf(recordedAnswer("signed-out-queue")));
  assert.deepEqual(
    songs.map(({ videoId, title, artists, album, seconds }) => ({ videoId, title, artists, album, seconds })),
    [
      { videoId: "id17", title: "text19", artists: [{ id: "UCid21", name: "text20" }], album: null, seconds: 360 },
      {
        videoId: "id149",
        title: "text145",
        artists: [{ id: "UCid147", name: "text146" }],
        album: { id: "MPREb_id148", name: "text145" },
        seconds: 239,
      },
    ],
  );
});

test("a queue item without its title is reported", () => {
  assert.throws(() => readQueue(itemsOf(without(recordedAnswer("signed-out-queue"), "title"))), UnreadableAnswer);
});

test("a radio gives its songs and the way to the next ones", () => {
  const { items, next } = readRadio(recordedAnswer("signed-out-radio"));
  assert.deepEqual(
    items.map(({ title }) => title),
    ["text2", "text11", "text14"],
  );
  assert.match(next ?? "", /^id\d+$/);
});

test("an offer among the songs of a radio is left out", () => {
  const answer = recordedAnswer("signed-out-radio");
  const radio = readRadio(answer);
  list(findPart(answer, "playlistPanelRenderer"), "contents").push({ automixPreviewVideoRenderer: {} });
  assert.deepEqual(readRadio(answer), radio);
});

test("the next part of a radio is read like the first", () => {
  const { items, next } = readRadio(recordedAnswer("signed-out-radioNext"));
  assert.deepEqual(
    items.map(({ title }) => title),
    ["text2", "text11", "text16"],
  );
  assert.match(next ?? "", /^id\d+$/);
});

test("a radio without songs is reported, not read as empty", () => {
  const broken = without(recordedAnswer("signed-out-radio"), "playlistPanelVideoRenderer");
  assert.throws(() => readRadio(broken), UnreadableAnswer);
});
