import assert from "node:assert/strict";
import { test } from "node:test";
import { pageSections, part, UnreadableAnswer } from "../../src/youtube/answer.ts";
import { readHome, readMoods, readShelves } from "../../src/youtube/shelves.ts";
import { recordedAnswer, without } from "../answers.ts";

const shape = (shelves: ReturnType<typeof readShelves>) =>
  shelves.map(({ title, found }) => [title, found[0]?.kind, found.length]);

test("the home page gives its shelves and the way to the next ones", () => {
  const { items, next } = readHome(recordedAnswer("signed-out-home"));
  assert.deepEqual(shape(items), [
    ["text2", "playlist", 3],
    ["text25", "song", 3],
  ]);
  assert.equal(items[0]?.line, "text3");
  assert.equal(items[1]?.line, null);
  assert.match(next ?? "", /^id\d+$/);
});

test("the next part of the home page is read like the first", () => {
  const { items, next } = readHome(recordedAnswer("signed-out-homeNext"));
  assert.deepEqual(
    items.map(({ title }) => title),
    ["text3", "text25", "111% word"],
  );
  assert.match(next ?? "", /^id\d+$/);
});

test("the home page of an account mixes playlists, albums and songs on one shelf", () => {
  const { items, next } = readHome(recordedAnswer("signed-in-home"));
  assert.deepEqual(
    items.map(({ title, found }) => [title, [...new Set(found.map(({ kind }) => kind))]]),
    [
      ["text763", ["playlist", "album", "song"]],
      ["text784", ["song"]],
      ["text836", ["song"]],
    ],
  );
  assert.match(next ?? "", /^id\d+$/);
  assert.equal(readHome(recordedAnswer("signed-in-homeNext")).items.length, 3);
});

test("only a shelf whose title leads to an artist is named after one", () => {
  const { items } = readHome(recordedAnswer("signed-in-homeNext"));
  assert.deepEqual(
    items.map(({ isNamedAfterArtist }) => isNamedAfterArtist),
    [true, false, false],
  );
});

test("the charts have playlists and artists", () => {
  const charts = readShelves(recordedAnswer("signed-out-charts"), "the charts");
  assert.deepEqual(shape(charts), [
    ["text2", "playlist", 3],
    ["text12", "artist", 3],
  ]);
});

test("a mood gives the playlists of its grid and of its shelves", () => {
  const mood = readShelves(recordedAnswer("signed-out-mood"), "a mood");
  assert.deepEqual(shape(mood), [
    ["text12", "playlist", 2],
    ["text13", "playlist", 3],
    ["text31", "playlist", 3],
  ]);
});

test("moods and genres stand in two groups, each with the way to its playlists", () => {
  const groups = readMoods(recordedAnswer("signed-out-moods"));
  assert.equal(groups.length, 2);
  assert.deepEqual(groups[0]?.moods[0], { name: "text1", params: "params2" });
});

test("a shelf that lists only podcasts is left out, and the others stay", () => {
  const answer = recordedAnswer("signed-out-charts");
  const known = shape(readShelves(answer, "the charts"));
  const sections = pageSections(answer, "the charts");
  const [shelf] = sections.filter((section) => part(section, "musicCarouselShelfRenderer"));
  assert.ok(shelf, "the charts have a shelf");
  const podcasts = JSON.stringify(shelf).replaceAll(/MUSIC_PAGE_TYPE_\w+/g, "MUSIC_PAGE_TYPE_PODCAST_SHOW_DETAIL_PAGE");
  sections.push(JSON.parse(podcasts));
  assert.deepEqual(shape(readShelves(answer, "the charts")), known);
});

test("one shelf in an unknown form is left out, and the others stay", () => {
  const answer = structuredClone(recordedAnswer("signed-out-home"));
  const known = shape(readHome(answer).items);
  pageSections(answer, "the home page").unshift({ musicCarouselShelfRenderer: { contents: [{ newRenderer: {} }] } });
  assert.deepEqual(shape(readHome(answer).items), known);
});

for (const missing of ["sectionListRenderer", "title", "pageType"]) {
  test(`a page of shelves without ${missing} is reported, not read as empty`, () => {
    const broken = without(recordedAnswer("signed-out-charts"), missing);
    assert.throws(() => readShelves(broken, "the charts"), UnreadableAnswer);
  });
}

for (const missing of ["gridRenderer", "items", "buttonText", "params"]) {
  test(`moods without ${missing} are reported, not read as empty`, () => {
    assert.throws(() => readMoods(without(recordedAnswer("signed-out-moods"), missing)), UnreadableAnswer);
  });
}
