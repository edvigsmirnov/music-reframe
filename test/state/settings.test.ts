import assert from "node:assert/strict";
import { test } from "node:test";
import { openSettings, readSettingsAgain } from "../../src/state/settings.ts";
import { MemoryStore } from "../memory-store.ts";

const stored = () => new Promise((resolve) => setImmediate(resolve));

test("a changed setting is there at the next start, and the others keep their usual value", async () => {
  const store = new MemoryStore();
  const { queueHeightPx, isQueueUnfolded } = await openSettings(store);
  const usual = isQueueUnfolded.value;
  queueHeightPx.value = 300;
  await stored();
  const next = await openSettings(store);
  assert.deepEqual([next.queueHeightPx.value, next.isQueueUnfolded.value], [300, usual]);
});

test("playlists pinned in two tabs are both there at the next start", async () => {
  const store = new MemoryStore();
  const [one, other] = [await openSettings(store), await openSettings(store)];
  one.pinnedPlaylists.value = ["PLa"];
  await stored();
  await readSettingsAgain(other, store);
  other.pinnedPlaylists.value = [...other.pinnedPlaylists.value, "PLb"];
  await stored();
  assert.deepEqual((await openSettings(store)).pinnedPlaylists.value, ["PLa", "PLb"]);
});

test("a setting changed while the stored ones are read again keeps the change", async () => {
  const store = new MemoryStore();
  const [one, other] = [await openSettings(store), await openSettings(store)];
  one.textScale.value = 0.8;
  await stored();
  const reading = readSettingsAgain(other, store);
  other.textScale.value = 1.2;
  await reading;
  assert.equal(other.textScale.value, 1.2);
});
