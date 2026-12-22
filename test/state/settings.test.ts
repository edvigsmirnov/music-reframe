import assert from "node:assert/strict";
import { test } from "node:test";
import { openSettings } from "../../src/state/settings.ts";
import { MemoryStore } from "../memory-store.ts";

test("a changed setting is there at the next start, and the others keep their usual value", async () => {
  const store = new MemoryStore();
  const { queueHeightPx, isQueueUnfolded } = await openSettings(store);
  const usual = isQueueUnfolded.value;
  queueHeightPx.value = 300;
  await new Promise((stored) => setImmediate(stored));
  const next = await openSettings(store);
  assert.deepEqual([next.queueHeightPx.value, next.isQueueUnfolded.value], [300, usual]);
});
