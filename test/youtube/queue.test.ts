import assert from "node:assert/strict";
import { test } from "node:test";
import { UnreadableAnswer } from "../../src/youtube/answer.ts";
import { readQueue } from "../../src/youtube/queue.ts";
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
