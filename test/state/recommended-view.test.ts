import assert from "node:assert/strict";
import { test } from "node:test";
import { signal } from "@preact/signals";
import type { PartState } from "../../src/library/recommendations.ts";
import type { BlockChoice } from "../../src/rules/blocks.ts";
import { RecommendedView } from "../../src/state/recommended-view.ts";
import type { Shelf } from "../../src/youtube/shelves.ts";

const shelf = (title: string, artistLine?: string): Shelf => ({
  title,
  line: artistLine ?? null,
  isNamedAfterArtist: artistLine !== undefined,
  found: [],
});

function setUp(...shelves: Shelf[]) {
  const home = signal<PartState<Shelf[]>>({ content: null, problem: null });
  const read: string[] = [];
  const answer = async (part: string) => {
    read.push(part);
    if (part === "home") home.value = { content: shelves, problem: null };
  };
  // Only the home page is asked for its state here.
  const recommendations = { part: (() => home) as never, open: answer, read: answer };
  const recommendedBlocks = signal<BlockChoice[]>([]);
  const view = new RecommendedView({ recommendations, settings: { recommendedBlocks } }, () => 1);
  return { view, read, recommendedBlocks };
}

const titlesOf = (view: RecommendedView, id: string) =>
  view.blocks.value.find((block) => block.id === id)?.shelves.map(({ title }) => title);

test("rows named after artists below the same line share a block", async () => {
  const { view } = setUp(shelf("One", "Similar to"), shelf("Quick picks"), shelf("Other", "Similar to"));
  await view.open();
  assert.deepEqual(titlesOf(view, "artist row: Similar to"), ["One", "Other"]);
  assert.deepEqual(titlesOf(view, "row: Quick picks"), ["Quick picks"]);
});

test("hidden blocks do not show, and restoring the choices brings them back", async () => {
  const { view } = setUp(shelf("Quick picks"));
  await view.open();
  const before = view.choices;
  view.setShown("row: Quick picks", false);
  assert.deepEqual(
    view.shown.value.map(({ id }) => id),
    ["releases", "moods"],
  );
  view.restore(before);
  assert.deepEqual(
    view.shown.value.map(({ id }) => id),
    ["row: Quick picks", "releases", "moods"],
  );
});

test("reading again asks only for the parts that show", async () => {
  const { view, read } = setUp(shelf("Quick picks"));
  await view.open();
  read.length = 0;
  await view.read();
  assert.deepEqual(new Set(read), new Set(["home", "moods"]));
});
