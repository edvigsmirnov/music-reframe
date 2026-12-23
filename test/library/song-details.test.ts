import assert from "node:assert/strict";
import { test } from "node:test";
import { SongDetails, type SongPart } from "../../src/library/song-details.ts";
import { YouTubeMusic } from "../../src/library/youtube-music.ts";
import { PretendYouTube } from "../pretend/pretend-youtube.ts";

function setUp() {
  const youtube = new PretendYouTube();
  const { songs, videos } = youtube.music;
  const onAlbum = songs.find(({ album }) => album.type !== "Single");
  const onSingle = songs.find(({ album }) => album.type === "Single");
  const [video] = videos;
  assert.ok(onAlbum && onSingle && video, "there is a song with lyrics, one without and a video");
  return { youtube, details: new SongDetails(new YouTubeMusic(youtube)), onAlbum, onSingle, video };
}

test("the lyrics of a song hold its words", async () => {
  const { details, onAlbum } = setUp();
  await details.open(onAlbum.id, "lyrics");
  const { content } = details.part(onAlbum.id, "lyrics").value;
  assert.equal(content?.text.split("\n")[0], "The harbour lights are going out");
});

test("a song without a page for lyrics has none", async () => {
  const { details, onSingle } = setUp();
  await details.open(onSingle.id, "lyrics");
  assert.deepEqual(details.part(onSingle.id, "lyrics").value, { content: null, problem: null });
});

test("a video without credits has an empty list of them", async () => {
  const { details, video } = setUp();
  await details.open(video.id, "credits");
  assert.deepEqual(details.part(video.id, "credits").value, { content: [], problem: null });
});

test("lyrics and related music ask for the pages of a song once", async () => {
  const { youtube, details, onAlbum } = setUp();
  await Promise.all([details.open(onAlbum.id, "lyrics"), details.open(onAlbum.id, "related")]);
  assert.deepEqual(
    details.part(onAlbum.id, "related").value.content?.map(({ title }) => title),
    ["You might also like", "Similar artists"],
  );
  assert.equal(youtube.requests.filter(({ path }) => path === "/next").length, 1);
});

for (const part of ["lyrics", "credits", "related"] satisfies SongPart[]) {
  test(`${part} opened a second time are not read again`, async () => {
    const { youtube, details, onAlbum } = setUp();
    await details.open(onAlbum.id, part);
    const asked = youtube.requests.length;
    await details.open(onAlbum.id, part);
    assert.equal(youtube.requests.length, asked);
  });
}

test("lyrics that could not be read are read at the next opening", async () => {
  const { youtube, details, onAlbum } = setUp();
  youtube.failNext("/next", "refuse");
  await details.open(onAlbum.id, "lyrics");
  assert.deepEqual(details.part(onAlbum.id, "lyrics").value, { content: undefined, problem: "unreachable" });
  await details.open(onAlbum.id, "lyrics");
  const { content, problem } = details.part(onAlbum.id, "lyrics").value;
  assert.deepEqual([typeof content?.text, problem], ["string", null]);
});
