import assert from "node:assert/strict";
import { test } from "node:test";
import { keyName } from "../../src/state/keys.ts";

const released = { ctrlKey: false, metaKey: false, altKey: false, shiftKey: false };
const keys: [pressed: Partial<KeyboardEvent>, name: string][] = [
  [{ key: " " }, " "],
  [{ key: "ArrowRight", shiftKey: true }, "Shift+ArrowRight"],
  [{ key: "A", ctrlKey: true }, "Ctrl+a"],
  [{ key: "a", metaKey: true }, "Ctrl+a"],
  [{ key: "?", shiftKey: true }, "?"],
];
for (const [pressed, name] of keys) {
  test(`${JSON.stringify(pressed)} is named "${name}"`, () => {
    assert.equal(keyName({ ...released, ...pressed } as KeyboardEvent), name);
  });
}
