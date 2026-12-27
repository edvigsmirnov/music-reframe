import assert from "node:assert/strict";
import { test } from "node:test";
import { ScreenMessages } from "../../src/state/screen-messages.ts";

test("a message stays for its own time when it follows another", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const messages = new ScreenMessages();
  messages.say("first");
  t.mock.timers.tick(2000);
  messages.say("second");
  t.mock.timers.tick(2499);
  assert.equal(messages.current.value?.text, "second");
  t.mock.timers.tick(1);
  assert.equal(messages.current.value, null);
});

for (const [said, left] of [
  [null, undefined],
  ["another", "another"],
] as const) {
  test(`when the work ends, its message closes and ${said ?? "no other"} message shows`, async () => {
    const messages = new ScreenMessages();
    const { promise, resolve } = Promise.withResolvers<string>();
    const work = messages.holdDuring("working", promise);
    assert.equal(messages.current.value?.text, "working");
    if (said) messages.hold(said);
    resolve("result");
    assert.equal(await work, "result");
    assert.equal(messages.current.value?.text, left);
  });
}
