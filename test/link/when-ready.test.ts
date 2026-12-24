import assert from "node:assert/strict";
import { test } from "node:test";
import { whenReady } from "../../src/link/when-ready.ts";

test("a part of the page that comes later is waited for", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  let part: string | null = null;
  let found: string | null = null;
  whenReady(() => part).then((ready) => {
    found = ready;
  });
  t.mock.timers.tick(30);
  part = "player";
  t.mock.timers.tick(30);
  await new Promise(setImmediate);
  assert.equal(found, "player");
});
