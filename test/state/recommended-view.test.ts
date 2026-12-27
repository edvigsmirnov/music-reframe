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

const emptySettings = () => ({
  recommendedBlocksIn: signal<Record<string, BlockChoice[]>>({}),
  recommendedBlocks: signal<BlockChoice[]>([]),
});

const setUp = (...shelves: Shelf[]) => setUpIn("en", emptySettings(), ...shelves);

function setUpIn(language: string, settings: ReturnType<typeof emptySettings>, ...shelves: Shelf[]) {
  const home = signal<PartState<Shelf[]>>({ content: null, problem: null });
  const read: string[] = [];
  const answer = async (part: string) => {
    read.push(part);
    if (part === "home") home.value = { content: shelves, problem: null };
  };
  // Only the home page is asked for its state here.
  const recommendations = { part: (() => home) as never, open: answer, read: answer };
  const view = new RecommendedView({ recommendations, settings, language }, () => 1);
  return { view, read };
}

const shownIds = (view: RecommendedView) => view.shown.value.map(({ id }) => id);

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

test("each language keeps its own order and hidden rows", async () => {
  const settings = emptySettings();
  const english = setUpIn("en", settings, shelf("Quick picks"), shelf("Mixes for you")).view;
  await english.open();
  english.setShown("row: Quick picks", false);
  english.move("row: Mixes for you", -1);
  const russian = setUpIn("ru-RU", settings, shelf("Быстрый выбор"), shelf("Миксы для вас")).view;
  await russian.open();
  assert.deepEqual(shownIds(russian), ["row: Быстрый выбор", "releases", "row: Миксы для вас", "moods"]);
  assert.deepEqual(
    russian.blocks.value.filter(({ isNew }) => isNew),
    [],
  );
  const englishAgain = setUpIn("en", settings, shelf("Quick picks"), shelf("Mixes for you")).view;
  await englishAgain.open();
  assert.deepEqual(shownIds(englishAgain), ["row: Mixes for you", "releases", "moods"]);
});

test("a block without a row of the home page stays hidden in a language read for the first time", async () => {
  const settings = emptySettings();
  const english = setUpIn("en", settings, shelf("Quick picks")).view;
  await english.open();
  english.setShown("moods", false);
  english.setShown("charts", true);
  const russian = setUpIn("ru-RU", settings, shelf("Быстрый выбор")).view;
  await russian.open();
  assert.deepEqual(shownIds(russian), ["row: Быстрый выбор", "releases", "charts"]);
});

test("a language read for the first time follows the language used last in its fixed blocks", async () => {
  const settings = emptySettings();
  const usedLast = 2;
  for (const [language, seenAt] of [
    ["en", 1],
    ["de", usedLast],
  ] as const) {
    const isShown = seenAt !== usedLast;
    settings.recommendedBlocksIn.value = {
      ...settings.recommendedBlocksIn.value,
      [language]: [{ id: "moods", title: "", isShown, isNew: false, seenAt }],
    };
  }
  const russian = setUpIn("ru-RU", settings, shelf("Быстрый выбор")).view;
  await russian.open();
  assert.deepEqual(shownIds(russian), ["row: Быстрый выбор", "releases"]);
});

test("choices stored without a language hold for the first language that is read, and for no other", async () => {
  const settings = emptySettings();
  settings.recommendedBlocks.value = [
    { id: "releases", title: "", isShown: true, isNew: false, seenAt: 1 },
    { id: "row: Quick picks", title: "Quick picks", isShown: false, isNew: false, seenAt: 1 },
  ];
  const english = setUpIn("en", settings, shelf("Quick picks")).view;
  await english.open();
  assert.deepEqual(shownIds(english), ["releases"]);
  const russian = setUpIn("ru-RU", settings, shelf("Быстрый выбор")).view;
  await russian.open();
  assert.equal(
    russian.blocks.value.some(({ id }) => id === "row: Quick picks"),
    false,
  );
});

test("reading again asks only for the parts that show", async () => {
  const { view, read } = setUp(shelf("Quick picks"));
  await view.open();
  read.length = 0;
  await view.read();
  assert.deepEqual(new Set(read), new Set(["home", "moods"]));
});
