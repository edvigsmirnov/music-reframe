import assert from "node:assert/strict";
import { test } from "node:test";
import { keyName } from "../../src/state/keys.ts";

const released = { code: "", ctrlKey: false, metaKey: false, altKey: false, shiftKey: false };
const keys: [pressed: Partial<KeyboardEvent>, name: string][] = [
  [{ key: " " }, " "],
  [{ key: "ArrowRight", shiftKey: true }, "Shift+ArrowRight"],
  [{ key: "A", ctrlKey: true }, "Ctrl+a"],
  [{ key: "a", metaKey: true }, "Ctrl+a"],
  [{ key: "?", shiftKey: true }, "?"],
  [{ key: "ы", code: "KeyS" }, "s"],
  [{ key: "Л", code: "KeyK", ctrlKey: true }, "Ctrl+k"],
  [{ key: "ж", code: "Semicolon" }, "ж"],
  [{ key: "a", code: "KeyQ" }, "a"],
  [{ key: "\u0947", code: "KeyS" }, "s"],
  [{ key: "य", code: "Slash" }, "/"],
  [{ key: "य़", code: "Slash", shiftKey: true }, "?"],
  [{ key: ".", code: "Slash" }, "."],
];
for (const [pressed, name] of keys) {
  test(`${JSON.stringify(pressed)} is named "${name}"`, () => {
    assert.equal(keyName({ ...released, ...pressed } as KeyboardEvent), name);
  });
}
