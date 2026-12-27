import assert from "node:assert/strict";
import { test } from "node:test";
import { Recommendations } from "../../src/library/recommendations.ts";
import { YouTubeMusic } from "../../src/library/youtube-music.ts";
import { MemoryStore } from "../memory-store.ts";
import { PretendYouTube } from "../pretend/pretend-youtube.ts";

const HOUR_MS = 60 * 60_000;

function setUp() {
  const youtube = new PretendYouTube();
  const store = new MemoryStore();
  const clock = { time: 1_000 * HOUR_MS };
  const start = (language = "en") =>
    new Recommendations(new YouTubeMusic(youtube, language), store, "account", () => clock.time);
  const homeTitles = () => youtube.home.map(({ title }) => title);
  const homesRead = () => youtube.requests.filter(({ body }) => body.browseId === "FEmusic_home").length;
  return { youtube, clock, start, homeTitles, homesRead };
}

test("the home page is read to its last row", async () => {
  const { start, homeTitles } = setUp();
  const recommendations = start();
  await recommendations.open("home");
  assert.deepEqual(
    recommendations.part("home").value.content?.map(({ title }) => title),
    homeTitles(),
  );
});

for (const [age, count] of [
  [HOUR_MS - 1, 1],
  [HOUR_MS, 2],
] as const) {
  test(`a home page read ${age} ms ago has been read ${count} times after a second start`, async () => {
    const { clock, start, homesRead } = setUp();
    await start().open("home");
    clock.time += age;
    await start().open("home");
    assert.equal(homesRead(), count);
  });
}

test("a home page stored in another language does not show, however fresh it is", async () => {
  const { youtube, start } = setUp();
  await start("en").open("home");
  youtube.failNext("/browse", "refuse");
  const second = start("ru-RU");
  await second.open("home");
  assert.deepEqual(second.part("home").value, { content: null, problem: "unreachable" });
});

test("the stored home page stays when a later reading gets no answer", async () => {
  const { youtube, clock, start, homeTitles } = setUp();
  await start().open("home");
  clock.time += HOUR_MS;
  youtube.failNext("/browse", "refuse");
  const second = start();
  await second.open("home");
  const { content, problem } = second.part("home").value;
  assert.deepEqual([content?.map(({ title }) => title), problem], [homeTitles(), "unreachable"]);
});

test("a home page that failed to be read again is read at its next opening, however fresh its copy is", async () => {
  const { youtube, start, homesRead } = setUp();
  const recommendations = start();
  await recommendations.open("home");
  youtube.failNext("/browse", "refuse");
  await recommendations.read("home");
  assert.equal(recommendations.part("home").value.problem, "unreachable");
  await recommendations.open("home");
  assert.deepEqual([recommendations.part("home").value.problem, homesRead()], [null, 3]);
});

test("a mood has its name and its playlists", async () => {
  const { start } = setUp();
  const recommendations = start();
  await recommendations.open("moods");
  const mood = recommendations.part("moods").value.content?.[0]?.moods[0];
  assert.ok(mood, "there is a mood");
  await recommendations.openMood(mood.params);
  assert.equal(recommendations.moodName(mood.params), mood.name);
  assert.deepEqual(
    recommendations.mood(mood.params).value.content?.map(({ found }) => new Set(found.map(({ kind }) => kind))),
    [new Set(["playlist"]), new Set(["playlist"])],
  );
});

test("a mood that got no answer is read when it is opened again", async () => {
  const { youtube, start } = setUp();
  const recommendations = start();
  youtube.failNext("/browse", "refuse");
  await recommendations.openMood("Jazz");
  assert.equal(recommendations.mood("Jazz").value.problem, "unreachable");
  await recommendations.openMood("Jazz");
  assert.deepEqual(
    [recommendations.mood("Jazz").value.problem, recommendations.mood("Jazz").value.content?.length],
    [null, 2],
  );
});
