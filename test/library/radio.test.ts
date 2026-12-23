import assert from "node:assert/strict";
import { test } from "node:test";
import { Radio, radioOfPlaylist, radioOfSong } from "../../src/library/radio.ts";
import { YouTubeMusic } from "../../src/library/youtube-music.ts";
import { PretendYouTube, RADIO_SONGS_PER_ANSWER } from "../pretend/pretend-youtube.ts";

test("a radio of a song starts with it, and each part goes on after the one before", async () => {
  const youtube = new PretendYouTube();
  const radio = new Radio(new YouTubeMusic(youtube), radioOfSong("demo-song-3"));
  const [first, second] = [await radio.more(), await radio.more()];
  assert.equal(first[0]?.videoId, "demo-song-3");
  assert.deepEqual([first.length, second.length], [RADIO_SONGS_PER_ANSWER, RADIO_SONGS_PER_ANSWER]);
  const known = new Set(first.map(({ videoId }) => videoId));
  assert.deepEqual(
    second.filter(({ videoId }) => known.has(videoId)),
    [],
  );
});

test("a radio of a playlist starts from the playlist's songs", async () => {
  const youtube = new PretendYouTube();
  const [first] = await new Radio(new YouTubeMusic(youtube), radioOfPlaylist("PLdemo0")).more();
  const playlist = youtube.music.playlists.find(({ id }) => id === "PLdemo0");
  assert.equal(first?.videoId, playlist?.entries[0]?.song.id);
});

test("a radio that has ended gives no more songs and asks for none", async () => {
  let asked = 0;
  const part = async () => {
    asked++;
    return { items: [], next: null };
  };
  const radio = new Radio({ radio: part, moreRadio: part }, radioOfSong("one"));
  await radio.more();
  assert.deepEqual(await radio.more(), []);
  assert.equal(asked, 1);
});
