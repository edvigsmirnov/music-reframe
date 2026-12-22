import assert from "node:assert/strict";
import { test } from "node:test";
import { readBrowseId } from "../../src/youtube/address.ts";
import { UnreadableAnswer } from "../../src/youtube/answer.ts";

test("an address of a page gives the name the page is opened by", () => {
  assert.equal(readBrowseId({ endpoint: { browseEndpoint: { browseId: "UCone" } } }), "UCone");
});

test("an address of a search opens no page of a list", () => {
  assert.equal(readBrowseId({ endpoint: { searchEndpoint: { query: "odd harbour" } } }), null);
});

test("an answer without what the address opens is reported", () => {
  assert.throws(() => readBrowseId({}), UnreadableAnswer);
});
