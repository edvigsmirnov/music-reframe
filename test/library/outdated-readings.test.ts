import assert from "node:assert/strict";
import { test } from "node:test";
import { OutdatedReadings } from "../../src/library/outdated-readings.ts";
import type { Playlist } from "../../src/library/playlists.ts";

const LAG_MS = 1_000;

const named = (title: string): Playlist => ({
  ...{ id: "PL", title, cover: null, isOwn: true, privacy: null, description: "" },
  ...{ collaborators: null, songCount: null, entries: [] },
});

for (const [age, isOutdated] of [
  [LAG_MS - 1, true],
  [LAG_MS, false],
] as const) {
  test(`the state before an edit is ${isOutdated ? "outdated" : "accepted"} ${age} ms after it`, () => {
    const readings = new OutdatedReadings(LAG_MS);
    readings.accept(named("before"), 0);
    readings.accept(named("after"), 10);
    assert.equal(readings.includes(named("before"), 10 + age), isOutdated);
  });
}

test("a playlist changed back at once is not outdated, but the state between is", () => {
  const readings = new OutdatedReadings(LAG_MS);
  readings.accept(named("before"), 0);
  readings.accept(named("between"), 1);
  readings.accept(named("before"), 2);
  assert.deepEqual([readings.includes(named("before"), 3), readings.includes(named("between"), 3)], [false, true]);
});
