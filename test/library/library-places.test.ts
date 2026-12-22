import assert from "node:assert/strict";
import { test } from "node:test";
import { LibraryPlaces, type LibraryState } from "../../src/library/library-places.ts";
import { YouTubeMusic } from "../../src/library/youtube-music.ts";
import type { GroupSection } from "../../src/rules/places.ts";
import { MemoryStore } from "../memory-store.ts";
import { LIBRARY_PER_ANSWER, PretendYouTube } from "../pretend/pretend-youtube.ts";

const MINUTE_MS = 60_000;

function setUp() {
  const youtube = new PretendYouTube();
  const store = new MemoryStore();
  const clock = { time: 0 };
  const start = () => new LibraryPlaces(new YouTubeMusic(youtube), store, "account", () => clock.time);
  return { youtube, clock, start };
}

const idsIn = ({ places }: LibraryState) =>
  places?.map((each) => (each.kind === "album" ? each.album.id : each.item.id));

for (const section of ["albums", "artists", "followed"] satisfies GroupSection[]) {
  test(`the section ${section} holds all of the library's`, async () => {
    const { youtube, start } = setUp();
    const library = start();
    await library.open(section);
    const state = library.section(section).value;
    assert.deepEqual(
      idsIn(state),
      youtube.music.library[section].map(({ id }) => id),
    );
    assert.equal(state.isComplete, true);
  });
}

test("the parts of a list show as they arrive when nothing is stored", async () => {
  const { youtube, start } = setUp();
  const library = start();
  const counts: number[] = [];
  library.section("artists").subscribe(({ places }) => {
    if (places) counts.push(places.length);
  });
  await library.open("artists");
  const total = youtube.music.library.artists.length;
  assert.deepEqual(counts, [LIBRARY_PER_ANSWER, 2 * LIBRARY_PER_ANSWER, total]);
});

for (const [age, isAsked] of [
  [5 * MINUTE_MS - 1, false],
  [5 * MINUTE_MS, true],
] as const) {
  test(`a stored list ${age} ms old is ${isAsked ? "" : "not "}read again after a second start`, async () => {
    const { youtube, clock, start } = setUp();
    await start().open("followed");
    const before = youtube.requests.length;
    clock.time = age;
    await start().open("followed");
    assert.equal(youtube.requests.length > before, isAsked);
  });
}

test("a list that could not be read is read when it is opened again", async () => {
  const { youtube, start } = setUp();
  const library = start();
  youtube.failNext("/browse", "refuse");
  await library.open("albums");
  assert.deepEqual(library.section("albums").value, { places: null, isComplete: false, problem: "unreachable" });
  await library.open("albums");
  assert.equal(library.section("albums").value.problem, null);
  assert.equal(library.section("albums").value.places?.length, youtube.music.library.albums.length);
});
