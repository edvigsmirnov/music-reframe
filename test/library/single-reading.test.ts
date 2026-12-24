import assert from "node:assert/strict";
import { test } from "node:test";
import { signal } from "@preact/signals";
import { readSingly } from "../../src/library/single-reading.ts";
import type { Problem } from "../../src/library/youtube-music.ts";

type State = { title: string; problem: Problem | null };

test("two readings at the same time ask once, and the next one asks again", async () => {
  const known = { state: signal<State>({ title: "", problem: null }) };
  let asked = 0;
  const read = async () => ({ title: `answer ${++asked}`, problem: null });
  await Promise.all([readSingly(known, read), readSingly(known, read)]);
  assert.equal(known.state.value.title, "answer 1");
  await readSingly(known, read);
  assert.equal(known.state.value.title, "answer 2");
});
