import assert from "node:assert/strict";
import { test } from "node:test";
import { type BlockChoice, homeRowOf, lastUsed, withHomeRows, withMoved, withShown } from "../../src/rules/blocks.ts";

const DAY_MS = 24 * 60 * 60_000;
const START = 1_000 * DAY_MS;

const row = (id: string) => ({ id, title: `Title of ${id}` });
const idsOf = (choices: BlockChoice[]) => choices.map(({ id }) => id);
const first = (...ids: string[]) => withHomeRows([], ids.map(row), START);

test("at the first reading no row is new, and only the charts are hidden", () => {
  const choices = first("a", "b");
  assert.deepEqual(idsOf(choices), ["a", "releases", "b", "moods", "charts"]);
  assert.deepEqual(idsOf(choices.filter(({ isNew }) => isNew)), []);
  assert.deepEqual(idsOf(choices.filter(({ isShown }) => !isShown)), ["charts"]);
});

test("the list used last is the one whose rows were on the home page last, whatever their order", () => {
  const older = first("a");
  const newer = withHomeRows(first("b"), [row("b")], START + DAY_MS);
  assert.deepEqual([lastUsed([older, newer]), lastUsed([newer, older]), lastUsed([])], [newer, newer, []]);
});

test("a row that joins the home page later is new and stands behind the row before it there", () => {
  const choices = withHomeRows(first("a", "b"), ["a", "late", "b"].map(row), START);
  assert.deepEqual(idsOf(choices), ["a", "late", "releases", "b", "moods", "charts"]);
  assert.deepEqual(idsOf(choices.filter(({ isNew }) => isNew)), ["late"]);
});

test("a row that opens the home page later stands first", () => {
  assert.equal(withHomeRows(first("a"), ["late", "a"].map(row), START)[0]?.id, "late");
});

test("rows that join the home page side by side keep their order there", () => {
  const choices = withHomeRows(first("a", "b"), ["a", "late", "later", "b"].map(row), START);
  assert.deepEqual(idsOf(choices), ["a", "late", "later", "releases", "b", "moods", "charts"]);
});

test("a row that is on the home page twice stands in the list once", () => {
  assert.deepEqual(idsOf(first("a", "a")), ["a", "releases", "moods", "charts"]);
});

test("an order of the user's own stays when the home page is read again", () => {
  const moved = withMoved(first("a", "b"), "b", -1);
  assert.deepEqual(idsOf(withHomeRows(moved, ["a", "b"].map(row), START)), ["a", "b", "releases", "moods", "charts"]);
});

for (const [days, isThere] of [
  [59, true],
  [60, false],
] as const) {
  test(`a shown row missing for ${days} days is ${isThere ? "still" : "no longer"} in the list`, () => {
    const choices = withHomeRows(first("a", "b"), [row("a")], START + days * DAY_MS);
    assert.equal(idsOf(choices).includes("b"), isThere);
  });
}

test("a hidden row stays hidden when it comes back after a year", () => {
  const hidden = withShown(first("a", "b"), "b", false);
  const away = withHomeRows(hidden, [row("a")], START + 300 * DAY_MS);
  const back = withHomeRows(away, ["a", "b"].map(row), START + 365 * DAY_MS);
  assert.deepEqual(
    back.filter(({ id }) => id === "b").map(({ isShown, isNew }) => [isShown, isNew]),
    [[false, false]],
  );
});

for (const isShown of [true, false]) {
  test(`a new row that the user ${isShown ? "keeps" : "hides"} is new no longer`, () => {
    const choices = withShown(withHomeRows(first("a"), ["a", "late"].map(row), START), "late", isShown);
    assert.deepEqual(
      choices.filter(({ id }) => id === "late").map((each) => [each.isShown, each.isNew]),
      [[isShown, false]],
    );
  });
}

for (const [id, offset] of [
  ["a", -1],
  ["charts", 1],
] as const) {
  test(`${id} stays at its end of the list when moved by ${offset}`, () => {
    const choices = first("a");
    assert.deepEqual(withMoved(choices, id, offset), choices);
  });
}

test("a row named after an artist keeps its id while the artist changes", () => {
  const [one, other] = ["Odd Harbour", "Coral Static"].map((title) =>
    homeRowOf({ title, line: "Similar to", isNamedAfterArtist: true }),
  );
  assert.deepEqual(one, other);
  assert.equal(one?.title, "Similar to");
});

test("other rows go by their title, whatever stands above it", () => {
  const { id } = homeRowOf({ title: "Listen again", line: "A listener", isNamedAfterArtist: false });
  assert.equal(id, homeRowOf({ title: "Listen again", line: null, isNamedAfterArtist: false }).id);
});
