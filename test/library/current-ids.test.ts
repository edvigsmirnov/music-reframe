import assert from "node:assert/strict";
import { test } from "node:test";
import { CurrentIds } from "../../src/library/current-ids.ts";
import { returningId } from "../../src/rules/edit-steps.ts";

test("a row that returned twice has its last id", () => {
  const ids = new CurrentIds();
  ids.addRow("list", "row", "row-2");
  ids.addRow("list", "row-2", "row-3");
  assert.equal(ids.row("list", "row"), "row-3");
});

test("a row that got its first id back leads to it", () => {
  const ids = new CurrentIds();
  ids.addRow("list", "row", "row-2");
  ids.addRow("list", "row-2", "row");
  assert.deepEqual([ids.row("list", "row"), ids.row("list", "row-2")], ["row", "row"]);
});

test("a row that keeps its id leads to itself", () => {
  const ids = new CurrentIds();
  ids.addRow("list", "row", "row");
  assert.equal(ids.row("list", "row"), "row");
});

test("the rows of a playlist that was made again are found although they took over the ids of each other", () => {
  const ids = new CurrentIds();
  ids.addRow("list", "first", "second");
  ids.addPlaylist("list", "list-2");
  ids.addRow("list", returningId("second"), "third");
  ids.addRow("list", returningId("third"), "second");
  assert.deepEqual(
    [ids.playlist("list"), ids.row("list", "first"), ids.row("list", "third"), ids.row("list-2", "third")],
    ["list-2", "third", "second", "third"],
  );
});

test("a planned playlist hands its rows on to the real one", () => {
  const ids = new CurrentIds();
  ids.addPlaylist("planned-list", "list");
  ids.addRow("planned-list", "planned-row", "row");
  assert.deepEqual([ids.row("planned-list", "planned-row"), ids.row("list", "planned-row")], ["row", "row"]);
});
