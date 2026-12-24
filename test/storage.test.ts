import assert from "node:assert/strict";
import { test } from "node:test";
import { RecordShelf } from "../src/storage/storage.ts";
import { MemoryStore } from "./memory-store.ts";

test("a record is read back by its id, and only from its own shelf", async () => {
  const store = new MemoryStore();
  await new RecordShelf(store, "a/", 1).write("x", { songs: 3 });
  assert.deepEqual(await new RecordShelf(store, "a/", 1).read("x"), { songs: 3 });
  assert.equal(await new RecordShelf(store, "b/", 1).read("x"), null);
});

test("a record of another version counts as missing", async () => {
  const store = new MemoryStore();
  await new RecordShelf(store, "a/", 1).write("x", "old form");
  assert.equal(await new RecordShelf(store, "a/", 2).read("x"), null);
});
