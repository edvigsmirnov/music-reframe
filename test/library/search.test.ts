import assert from "node:assert/strict";
import { test } from "node:test";
import { Search } from "../../src/library/search.ts";
import { YouTubeMusic } from "../../src/library/youtube-music.ts";
import { FOUND_PER_ANSWER, PretendYouTube } from "../pretend/pretend-youtube.ts";

const MINUTE_MS = 60_000;

function setUp() {
  const youtube = new PretendYouTube();
  const clock = { time: 0 };
  return { youtube, clock, search: new Search(new YouTubeMusic(youtube), () => clock.time) };
}

test("more results of a kind come after those that are there", async () => {
  const { search } = setUp();
  await search.open("odd harbour", "song");
  const first = search.results("odd harbour", "song").value.found;
  await search.more("odd harbour", "song");
  const all = search.results("odd harbour", "song").value.found;
  assert.equal(first?.length, FOUND_PER_ANSWER);
  assert.ok(all && all.length > FOUND_PER_ANSWER);
  assert.deepEqual(all.slice(0, FOUND_PER_ANSWER), first);
});

for (const [minutes, requests] of [
  [14, 1],
  [15, 2],
]) {
  test(`the same search after ${minutes} minutes makes ${requests} request(s) in all`, async () => {
    const { youtube, clock, search } = setUp();
    await search.open("rain", null);
    clock.time = (minutes ?? 0) * MINUTE_MS;
    await search.open("rain", null);
    assert.equal(youtube.requests.length, requests);
  });
}

test("a search that failed is asked again when it is opened again", async () => {
  const { youtube, search } = setUp();
  youtube.failNext("/search", "refuse");
  await search.open("odd harbour", null);
  assert.deepEqual(search.results("odd harbour", null).value, { found: null, next: null, problem: "unreachable" });
  await search.open("odd harbour", null);
  const { found, problem } = search.results("odd harbour", null).value;
  assert.equal(problem, null);
  assert.ok(found?.some((each) => each.kind === "artist" && each.item.name === "Odd Harbour"));
});

test("a search whose next results did not come is asked again when it is opened again", async () => {
  const { youtube, search } = setUp();
  await search.open("odd harbour", "song");
  youtube.failNext("/search", "refuse");
  await search.more("odd harbour", "song");
  assert.equal(search.results("odd harbour", "song").value.problem, "unreachable");
  await search.open("odd harbour", "song");
  const { found, problem } = search.results("odd harbour", "song").value;
  assert.deepEqual([found?.length, problem], [FOUND_PER_ANSWER, null]);
});

test("a search without results is an empty list, not a problem", async () => {
  const { search } = setUp();
  await search.open("no such words", null);
  assert.deepEqual(search.results("no such words", null).value, { found: [], next: null, problem: null });
});
