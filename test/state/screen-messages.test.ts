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
