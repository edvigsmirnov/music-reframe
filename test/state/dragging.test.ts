import assert from "node:assert/strict";
import { test } from "node:test";
import { Dragging } from "../../src/state/dragging.ts";
import { entry } from "../made-songs.ts";

/** A drag of one song from a row, which is an element of its own. */
function drag() {
  const dragging = new Dragging();
  const row = new EventTarget();
  row.addEventListener("dragstart", (event) => {
    dragging.start(event as DragEvent, { songs: [entry("a").song], queuePlace: null });
  });
  row.dispatchEvent(new Event("dragstart"));
  return { dragging, row };
}

test("a drag ends with its row, also when nothing around the row hears of it", () => {
  const { dragging, row } = drag();
  dragging.queueTarget.value = 3;
  assert.equal(dragging.songs.value?.songs.length, 1);
  row.dispatchEvent(new Event("dragend"));
  assert.deepEqual([dragging.songs.value, dragging.queueTarget.value], [null, null]);
});

test("the queue unfolds once a drag went over it, and only until the drag ends", () => {
  const { dragging, row } = drag();
  assert.equal(dragging.unfoldsQueue.value, false);
  dragging.meetQueue();
  assert.equal(dragging.unfoldsQueue.value, true);
  row.dispatchEvent(new Event("dragend"));
  assert.equal(dragging.unfoldsQueue.value, false);
  row.dispatchEvent(new Event("dragstart"));
  assert.equal(dragging.unfoldsQueue.value, false);
});
