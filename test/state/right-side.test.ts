import assert from "node:assert/strict";
import { test } from "node:test";
import { type Detail, RightSide } from "../../src/state/right-side.ts";

const artist: Detail = { kind: "artist", id: "UCone" };
const album: Detail = { kind: "album", id: "MPREone" };
const search = (typed: string): Detail => ({ kind: "search", id: typed });
const shown = (right: RightSide) => right.current.value?.detail ?? null;

test("back leads through the opened details to the queue alone", () => {
  const right = new RightSide();
  right.open(artist);
  right.open(album);
  right.back();
  assert.deepEqual(shown(right), artist);
  right.back();
  assert.equal(shown(right), null);
  right.back();
  assert.equal(shown(right), null);
});

test("a detail that is reached again by back keeps what was set in it", () => {
  const right = new RightSide();
  right.open(artist);
  const opened = right.current.value;
  assert.ok(opened);
  opened.scrollTop = 420;
  opened.chosenKind.value = "EP";
  right.open(album);
  right.back();
  assert.equal(right.current.value?.scrollTop, 420);
  assert.equal(right.current.value?.chosenKind.value, "EP");
});

test("opening what is open already adds no step to the way back", () => {
  const right = new RightSide();
  right.open(artist);
  right.open({ ...artist });
  right.back();
  assert.equal(shown(right), null);
});

test("a search takes the place of the search before it", () => {
  const right = new RightSide();
  right.open(artist);
  right.open(search("rain"));
  right.open(search("rainbow"));
  assert.deepEqual(shown(right), search("rainbow"));
  right.back();
  assert.deepEqual(shown(right), artist);
});

test("closing leaves the queue alone, whatever was open before", () => {
  const right = new RightSide();
  right.open(artist);
  right.open(album);
  right.close();
  assert.equal(shown(right), null);
});
