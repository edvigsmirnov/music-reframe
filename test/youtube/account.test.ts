import assert from "node:assert/strict";
import { test } from "node:test";
import { readAccount } from "../../src/youtube/account.ts";
import { UnreadableAnswer } from "../../src/youtube/answer.ts";
import { recordedAnswer } from "../answers.ts";

test("nobody is signed in when the menu has no account", () => {
  assert.equal(readAccount(recordedAnswer("signed-out-accountMenu")), null);
});

test("the signed-in account has a name, a handle and a picture", () => {
  assert.deepEqual(readAccount(recordedAnswer("signed-in-accountMenu")), {
    name: "text36",
    handle: "text249",
    picture: "https://example.invalid/picture=s108-c-k-c0x00ffffff-no-rj",
  });
});

test("an answer without the menu is reported, not read as signed out", () => {
  assert.throws(() => readAccount({}), UnreadableAnswer);
});
