import assert from "node:assert/strict";
import { test } from "node:test";
import { YouTubeMusic } from "../../src/library/youtube-music.ts";
import { Player } from "../../src/player/player.ts";
import type { Song } from "../../src/youtube/types.ts";
import { PretendYouTube } from "../pretend/pretend-youtube.ts";

const SOURCE = { title: "Night drive", place: { kind: "playlist", id: "PLdemo0" } } as const;

async function setUp() {
  const youtube = new PretendYouTube();
  const { songs } = await new YouTubeMusic(youtube).playlistStart("PLdemo0");
  const player = new Player(youtube);
  /** Resolves when the player has dealt with everything the page told. */
  let heard = Promise.resolve();
  youtube.listen((event) => {
    const last = heard;
    heard = (async () => {
      await last;
      await player.hear(event);
    })();
  });
  return {
    page: youtube.player,
    player,
    songs: songs.items.map(({ song }) => ({ ...song, isAvailable: true })),
    settled: () => heard,
  };
}

const ids = (songs: { videoId: string }[]) => songs.map(({ videoId }) => videoId);

test("playing from a list plays the chosen song and gives the page the next 25 in our order", async () => {
  const { page, player, songs } = await setUp();
  const reversed = songs.toReversed();
  await player.playFrom(reversed, 3, SOURCE);
  assert.equal(player.song.value?.videoId, reversed[3]?.videoId);
  assert.deepEqual(
    page.songs.map(({ id }) => id),
    ids(reversed.slice(3, 29)),
  );
});

test("a whole list of 100 songs plays in our order although the page holds 25 at a time", async () => {
  const { page, player, songs, settled } = await setUp();
  await player.playFrom(songs, 0, SOURCE);
  const played = [player.song.value?.videoId];
  for (let song = 1; song < songs.length; song++) {
    page.goTo(page.index + 1);
    await settled();
    assert.equal(page.songs[page.index]?.id, player.song.value?.videoId);
    played.push(player.song.value?.videoId);
  }
  assert.deepEqual(played, ids(songs));
});

test("songs that are not available are left out, before and after the chosen one", async () => {
  const { player, songs } = await setUp();
  const some: Song[] = songs.slice(0, 5).map((song, index) => ({ ...song, isAvailable: index !== 1 && index !== 3 }));
  await player.playFrom(some, 2, SOURCE);
  assert.equal(player.song.value?.videoId, songs[2]?.videoId);
  await player.next();
  assert.equal(player.song.value?.videoId, songs[4]?.videoId);
});

test("a list that arrives in parts goes on past its first part", async () => {
  const { page, player, songs } = await setUp();
  await player.playFrom(songs.slice(0, 3), 2, SOURCE, true);
  await player.extend(songs, SOURCE);
  assert.equal(player.queue.value?.songs.length, 100);
  assert.equal(page.songs[page.index + 1]?.id, songs[3]?.videoId);
});

test("another list replaces what came next", async () => {
  const { page, player, songs } = await setUp();
  await player.playFrom(songs.slice(0, 50), 0, SOURCE);
  await player.playFrom(songs.slice(50, 53), 0, SOURCE);
  assert.deepEqual(
    page.songs.slice(page.index).map(({ id }) => id),
    ids(songs.slice(50, 53)),
  );
});

const previousCases: [seconds: number, place: number, secondsAfter: number][] = [
  [3, 4, 0],
  [4, 5, 0],
];
for (const [seconds, place, secondsAfter] of previousCases) {
  test(`"previous" ${seconds} seconds into the song at place 5 leads to the start of place ${place}`, async () => {
    const { player, songs } = await setUp();
    await player.playFrom(songs, 5, SOURCE);
    await player.seek(seconds);
    await player.previous();
    assert.deepEqual([player.queue.value?.index, player.state.value.seconds], [place, secondsAfter]);
  });
}

test("the same song twice in a row counts as two places", async () => {
  const { page, player, songs, settled } = await setUp();
  const [first, second] = songs as [Song, Song];
  await player.playFrom([first, first, second], 0, SOURCE);
  page.goTo(1);
  await settled();
  assert.equal(player.queue.value?.index, 1);
});

test("a song that cannot be played is passed over", async () => {
  const { player, songs } = await setUp();
  await player.playFrom(songs, 0, SOURCE);
  await player.hear({ event: "songFailed", videoId: songs[0]?.videoId ?? "" });
  assert.equal(player.queue.value?.index, 1);
});

test("a song from outside our queue brings the page's own queue", async () => {
  const { page, player, songs } = await setUp();
  await player.playFrom(songs.slice(0, 3), 0, SOURCE);
  await page.startSongs({ videoIds: ids(songs.slice(10, 13)) });
  await player.hear({ event: "song", videoId: songs[10]?.videoId ?? "" });
  assert.equal(player.song.value?.title, songs[10]?.title);
  assert.deepEqual([player.song.value?.artists, player.queue.value?.source], [songs[10]?.artists, null]);
});

test("no jump reaches the page while an ad plays", async () => {
  const { page, player, songs } = await setUp();
  await player.playFrom(songs, 0, SOURCE);
  page.change({ isAd: true, seconds: 0 });
  await player.hear({ event: "player", state: { ...player.state.value, isAd: true, seconds: 0 } });
  await player.seek(30);
  assert.equal(player.state.value.seconds, 0);
});

test("a changed volume turns the sound on again", async () => {
  const { player, settled } = await setUp();
  await player.toggleMuted();
  await settled();
  assert.equal(player.state.value.isMuted, true);
  await player.setVolume(40);
  await settled();
  assert.deepEqual([player.state.value.volumePercent, player.state.value.isMuted], [40, false]);
});
