import assert from "node:assert/strict";
import { test } from "node:test";
import { pageSections, UnreadableAnswer } from "../../src/youtube/answer.ts";
import { readArtist, readReleases } from "../../src/youtube/artist.ts";
import { recordedAnswer, without } from "../answers.ts";

const answer = recordedAnswer("signed-out-artist");
const PICTURE = "https://example.invalid/picture";
const withoutCover = <Item extends { cover: string | null }>({ cover, ...rest }: Item) => {
  assert.ok(cover?.startsWith(PICTURE), `${cover} is no picture`);
  return rest;
};

test("an artist's page gives the name, the listeners and the way to all songs", () => {
  const { id, name, facts, allSongsId } = readArtist(answer, "UCone");
  assert.deepEqual([id, name, facts], ["UCone", "text10", "111word word word"]);
  assert.equal(allSongsId, "id5");
});

test("an artist's page names its radio, and the channel to follow", () => {
  const { radio, channelId, isFollowed } = readArtist(answer, "UCone");
  assert.deepEqual(radio, { playlistId: "RDEMid107", videoId: "id106" });
  assert.deepEqual([channelId, isFollowed], ["UCid73", false]);
});

test("the top songs carry their artist and their album", () => {
  const { topSongs } = readArtist(answer, "UCone");
  assert.equal(topSongs.length, 3);
  assert.deepEqual(topSongs[0]?.artists, [{ id: "UCid1", name: "text10" }]);
  assert.deepEqual(topSongs[0]?.album, { id: "MPREb_id12", name: "text11" });
});

test("albums, singles and EPs stand together, each shelf with the way to its full list", () => {
  const { releases, moreReleases } = readArtist(answer, "UCone");
  assert.deepEqual(
    releases.map(({ title, kind, year }) => [title, kind, year]),
    [
      ["text26", null, 1111],
      ["text29", null, 1111],
      ["text15", null, 1111],
      ["text36", "Single", 1111],
      ["text39", "Single", 1111],
      ["text42", "Single", 1111],
    ],
  );
  assert.equal(moreReleases.length, 2);
  assert.ok(moreReleases.every(({ browseId, params }) => browseId && params));
});

test("videos and live recordings stand together, and similar artists by themselves", () => {
  const { videos, similar } = readArtist(answer, "UCone");
  assert.deepEqual(
    videos.map(({ title }) => title),
    ["text9", "text14", "text51", "text55", "text57", "text59"],
  );
  assert.deepEqual(similar.map(withoutCover)[0], { id: "UCid80", name: "text79", facts: "11.1word word word" });
  assert.equal(similar.length, 3);
});

test("a full list of releases names the kind and the year of each", () => {
  const releases = readReleases(recordedAnswer("signed-out-releases"));
  assert.deepEqual(
    releases.map(({ kind, year }) => [kind, year]),
    [
      ["Single", 1111],
      ["Single", 1111],
      ["Single", 1111],
    ],
  );
});

test("a release names its own playlist only where its button that plays it does", () => {
  const releases = readReleases(recordedAnswer("signed-out-releases"));
  assert.deepEqual(
    releases.map(({ playlistId }) => playlistId),
    ["OLAK5uy_id4", null, null],
  );
});

for (const missing of ["header", "sectionListRenderer", "musicTwoRowItemRenderer", "pageType", "watchEndpoint"]) {
  test(`an artist without ${missing} is reported, not read as empty`, () => {
    assert.throws(() => readArtist(without(answer, missing), "UCone"), UnreadableAnswer);
  });
}

for (const missing of ["gridRenderer", "items", "pageType"]) {
  test(`a list of releases without ${missing} is reported, not read as empty`, () => {
    const broken = without(recordedAnswer("signed-out-releases"), missing);
    assert.throws(() => readReleases(broken), UnreadableAnswer);
  });
}

test("a shelf with episodes of a podcast is left out", () => {
  const withEpisodes = structuredClone(answer);
  const shelf = { musicCarouselShelfRenderer: { contents: [{ musicMultiRowListItemRenderer: {} }] } };
  pageSections(withEpisodes, "the page of an artist").push(shelf);
  assert.deepEqual(readArtist(withEpisodes, "UCone"), readArtist(answer, "UCone"));
});
