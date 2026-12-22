import assert from "node:assert/strict";
import { test } from "node:test";
import { orderPlaylists, type PlaylistOrder } from "../../src/rules/playlist-order.ts";

const playlists = [
  { id: "b", title: "Beta", cover: null, songCount: 5 },
  { id: "a", title: "alpha", cover: null, songCount: null },
  { id: "c", title: "Gamma", cover: null, songCount: 9 },
];

const orders: [order: PlaylistOrder, ids: string[]][] = [
  ["youtube", ["b", "a", "c"]],
  ["name", ["a", "b", "c"]],
  ["count", ["c", "b", "a"]],
  ["opened", ["a", "c", "b"]],
];
for (const [order, ids] of orders) {
  test(`playlists in the order "${order}"`, () => {
    const ordered = orderPlaylists(playlists, { order, pinned: [], openedAt: { a: 20, c: 10 } });
    assert.deepEqual(
      ordered.map(({ id }) => id),
      ids,
    );
  });
}

test("pinned playlists come first, in the chosen order among themselves", () => {
  const ordered = orderPlaylists(playlists, { order: "name", pinned: ["c", "b"], openedAt: {} });
  assert.deepEqual(
    ordered.map(({ id }) => id),
    ["b", "c", "a"],
  );
});
