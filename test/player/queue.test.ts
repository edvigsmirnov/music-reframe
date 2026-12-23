import assert from "node:assert/strict";
import { test } from "node:test";
import { YouTubeMusic } from "../../src/library/youtube-music.ts";
import { Player, type PlayerNeeds, type SongSupply } from "../../src/player/player.ts";
import type { Song } from "../../src/youtube/types.ts";
import { entry } from "../made-songs.ts";
import { PretendYouTube } from "../pretend/pretend-youtube.ts";

const SOURCE = { title: "Night drive", place: { kind: "playlist", id: "PLdemo0" } } as const;

/** Real songs of the pretend library, by their place in it. */
async function setUp(needs: Partial<PlayerNeeds> = {}) {
  const youtube = new PretendYouTube();
  const list = await new YouTubeMusic(youtube).playlistStart("PLdemo0");
  const songs = list.songs.items.map(({ song }) => ({ ...song, isAvailable: true }));
  const player = new Player(youtube, {
    mix: (some) => some.toReversed(),
    similarTo: () => null,
    onStart: () => {},
    ...needs,
  });
  let heard = Promise.resolve();
  youtube.listen((event) => {
    const last = heard;
    heard = (async () => {
      await last;
      await player.hear(event);
    })();
  });
  const place = new Map(songs.map(({ videoId }, index) => [videoId, index]));
  const page = youtube.player;
  return {
    youtube,
    page,
    player,
    songs,
    settled: () => heard,
    /** The places in the list of the songs of our queue from the playing one on. */
    queued: () => player.queue.value?.songs.slice(player.queue.value.index).map(({ videoId }) => place.get(videoId)),
    /** The same for the page's queue, which must agree with ours. */
    inPage: () => page.songs.slice(page.index).map(({ id }) => place.get(id)),
  };
}

const supply = (...parts: Song[][]): SongSupply => ({ more: async () => parts.shift() ?? [] });

test("a song asked for as next plays after the playing one, and one added goes to the end", async () => {
  const { player, songs, queued, inPage } = await setUp();
  await player.playFrom(songs.slice(0, 3), 0, SOURCE);
  await player.add(songs.slice(10, 12), "next");
  await player.add(songs.slice(20, 21), "end");
  assert.deepEqual(queued(), [0, 10, 11, 1, 2, 20]);
  assert.deepEqual(inPage(), queued());
});

test("a song added to an empty queue plays at once", async () => {
  const { player, songs } = await setUp();
  await player.add(songs.slice(4, 6), "end");
  assert.equal(player.song.value?.videoId, songs[4]?.videoId);
  assert.equal(player.state.value.isPlaying, true);
});

test("a song that is not available is not added", async () => {
  const { player, songs, queued } = await setUp();
  await player.playFrom(songs.slice(0, 2), 0, SOURCE);
  await player.add([entry("gone", { isAvailable: false }).song], "next");
  assert.deepEqual(queued(), [0, 1]);
});

test("a removed song leaves both queues", async () => {
  const { player, songs, queued, inPage } = await setUp();
  await player.playFrom(songs.slice(0, 4), 0, SOURCE);
  await player.remove(2);
  assert.deepEqual(queued(), [0, 1, 3]);
  assert.deepEqual(inPage(), queued());
});

test("removing a song that played before keeps the playing one", async () => {
  const { player, songs } = await setUp();
  await player.playFrom(songs.slice(0, 4), 2, SOURCE);
  await player.remove(0);
  assert.deepEqual([player.queue.value?.index, player.song.value?.videoId], [1, songs[2]?.videoId]);
});

test("the playing song cannot be removed", async () => {
  const { player, songs, queued } = await setUp();
  await player.playFrom(songs.slice(0, 3), 1, SOURCE);
  await player.remove(1);
  assert.deepEqual(queued(), [1, 2]);
});

const moves: [from: number, to: number, after: number[]][] = [
  [1, 4, [0, 2, 3, 1, 4]],
  [4, 1, [0, 4, 1, 2, 3]],
  [2, 5, [0, 1, 3, 4, 2]],
  [3, 0, [0, 3, 1, 2, 4]],
  [2, 2, [0, 1, 2, 3, 4]],
];
for (const [from, to, after] of moves) {
  test(`moving the song at ${from} to before ${to} gives ${after}`, async () => {
    const { player, songs, queued, inPage } = await setUp();
    await player.playFrom(songs.slice(0, 5), 0, SOURCE);
    await player.move(from, to);
    assert.deepEqual(queued(), after);
    assert.deepEqual(inPage(), after);
  });
}

test("clearing leaves the playing song, and undo brings the others back", async () => {
  const { player, songs, queued, inPage } = await setUp();
  await player.playFrom(songs.slice(0, 4), 1, SOURCE);
  const { count, undo } = await player.clearUpcoming();
  assert.deepEqual([count, queued(), inPage()], [2, [1], [1]]);
  await undo();
  assert.deepEqual(
    [queued(), inPage()],
    [
      [1, 2, 3],
      [1, 2, 3],
    ],
  );
});

test("a cleared queue does not fill up again when the rest of its list arrives", async () => {
  const { player, songs, queued } = await setUp();
  await player.playFrom(songs.slice(0, 3), 0, SOURCE, true);
  await player.clearUpcoming();
  await player.extend(songs, SOURCE);
  assert.deepEqual(queued(), [0]);
});

test("undo after the rest of a cleared list arrived brings back the whole list", async () => {
  const { player, songs, queued, inPage } = await setUp();
  await player.playFrom(songs.slice(0, 3), 0, SOURCE, true);
  const { undo } = await player.clearUpcoming();
  await player.extend(songs.slice(0, 6), SOURCE);
  await undo();
  assert.deepEqual(queued(), [0, 1, 2, 3, 4, 5]);
  assert.deepEqual(inPage(), queued());
});

test("undo of a cleared queue leaves a queue started since then as it is", async () => {
  const { player, songs, queued } = await setUp();
  await player.playRadio(supply(songs.slice(0, 12)), { title: "Radio", place: null });
  const { undo } = await player.clearUpcoming();
  await player.playFrom(songs.slice(20, 22), 0, SOURCE);
  await undo();
  assert.deepEqual([queued(), player.queue.value?.radio], [[20, 21], null]);
});

test("undo of a cleared queue takes out similar songs that joined it, not songs the user added", async () => {
  const { player, songs, queued } = await setUp({ similarTo: () => ({ more: async () => songs.slice(30, 33) }) });
  await player.playFrom(songs.slice(0, 3), 0, SOURCE);
  const { undo } = await player.clearUpcoming();
  await player.add(songs.slice(20, 21), "next");
  assert.deepEqual(queued(), [0, 20, 30, 31, 32]);
  await undo();
  assert.deepEqual(queued(), [0, 1, 2, 20]);
});

test("shuffle mixes what comes next, and off brings back the order of the list", async () => {
  const { player, songs, queued, inPage } = await setUp();
  await player.playFrom(songs.slice(0, 5), 1, SOURCE);
  await player.toggleShuffle();
  assert.deepEqual([player.isShuffled.value, queued(), inPage()], [true, [1, 4, 3, 2], [1, 4, 3, 2]]);
  await player.toggleShuffle();
  assert.deepEqual([player.isShuffled.value, queued(), inPage()], [false, [1, 2, 3, 4], [1, 2, 3, 4]]);
});

test("songs asked for as next stay next when shuffle is turned on", async () => {
  const { player, songs, queued } = await setUp();
  await player.playFrom(songs.slice(0, 4), 0, SOURCE);
  await player.add(songs.slice(10, 12), "next");
  await player.toggleShuffle();
  assert.deepEqual(queued(), [0, 10, 11, 3, 2, 1]);
});

test("songs asked for as next while the last song plays stay next with shuffle, before songs added to the end", async () => {
  const { player, songs, queued } = await setUp();
  await player.playFrom(songs.slice(0, 1), 0, SOURCE);
  await player.add(songs.slice(20, 22), "end");
  await player.add(songs.slice(10, 12), "next");
  await player.toggleShuffle();
  assert.deepEqual(queued(), [0, 10, 11, 21, 20]);
});

test("the rest of a list goes behind songs asked for as next while its last loaded song played", async () => {
  const { player, songs, queued } = await setUp();
  await player.playFrom(songs.slice(0, 2), 1, SOURCE, true);
  await player.add(songs.slice(20, 21), "next");
  await player.extend(songs.slice(0, 4), SOURCE);
  assert.deepEqual(queued(), [1, 20, 2, 3]);
});

test("the rest of a list goes before a song added to the end while its last loaded song played", async () => {
  const { player, songs, queued } = await setUp();
  await player.playFrom(songs.slice(0, 2), 1, SOURCE, true);
  await player.add(songs.slice(20, 21), "end");
  await player.extend(songs.slice(0, 4), SOURCE);
  assert.deepEqual(queued(), [1, 2, 3, 20]);
});

test("a song moved from the end to the front stays next when shuffle is turned on", async () => {
  const { player, songs, queued } = await setUp();
  await player.playFrom(songs.slice(0, 4), 0, SOURCE);
  await player.add(songs.slice(20, 21), "end");
  await player.move(4, 1);
  await player.toggleShuffle();
  assert.deepEqual(queued(), [0, 20, 3, 2, 1]);
});

test("with shuffle on, a song chosen from a list plays first and all others follow mixed", async () => {
  const { player, songs, queued } = await setUp();
  await player.toggleShuffle();
  await player.playFrom(songs.slice(0, 5), 2, SOURCE);
  assert.deepEqual(queued(), [2, 4, 3, 1, 0]);
});

test("playing a list shuffled turns shuffle on and starts with a mixed order", async () => {
  const { player, songs, queued } = await setUp();
  await player.playShuffled(songs.slice(0, 4), SOURCE);
  assert.deepEqual([player.isShuffled.value, queued()], [true, [3, 2, 1, 0]]);
});

test("the rest of a shuffled list is mixed in when it arrives, without songs that played or were removed", async () => {
  const { player, songs, queued } = await setUp();
  await player.playShuffled(songs.slice(0, 4), SOURCE, true);
  await player.remove(1);
  await player.extend(songs.slice(0, 6), SOURCE);
  assert.deepEqual(queued(), [3, 5, 4, 1, 0]);
});

test("the rest of a list goes between its first songs and those added meanwhile", async () => {
  const { player, songs, queued } = await setUp();
  await player.playFrom(songs.slice(0, 3), 0, SOURCE, true);
  await player.add([songs[20] as Song], "next");
  await player.add([songs[21] as Song], "end");
  await player.extend(songs.slice(0, 5), SOURCE);
  assert.deepEqual(queued(), [0, 20, 1, 2, 3, 4, 21]);
});

test("without repeat the music stops after the last song", async () => {
  const { page, player, songs, settled } = await setUp();
  await player.playFrom(songs.slice(0, 2), 1, SOURCE);
  assert.equal(player.hasNext.value, false);
  page.pass(1000);
  await settled();
  assert.deepEqual([player.state.value.isPlaying, player.queue.value?.index], [false, 1]);
});

test("repeating the queue goes on with its first song, also at the natural end of the last one", async () => {
  const { page, player, songs, settled } = await setUp();
  await player.playFrom(songs.slice(0, 3), 2, SOURCE);
  await player.switchRepeat();
  assert.deepEqual([player.repeat.value, player.hasNext.value], ["queue", true]);
  page.pass(1000);
  await settled();
  assert.deepEqual([player.queue.value?.index, player.song.value?.videoId], [0, songs[0]?.videoId]);
});

test("a repeated queue goes round several times", async () => {
  const { page, player, songs, settled } = await setUp();
  await player.playFrom(songs.slice(0, 3), 0, SOURCE);
  await player.switchRepeat();
  const places: (number | undefined)[] = [];
  for (let song = 0; song < 60; song++) {
    page.pass(1000);
    await settled();
    places.push(player.queue.value?.index);
  }
  assert.deepEqual(
    places,
    Array.from({ length: 60 }, (_, song) => (song + 1) % 3),
  );
});

test("repeating one song starts it again at its end, while next leads on", async () => {
  const { page, player, songs, settled } = await setUp();
  await player.playFrom(songs.slice(0, 3), 0, SOURCE);
  await player.switchRepeat();
  await player.switchRepeat();
  page.pass(1000);
  await settled();
  assert.deepEqual([player.repeat.value, player.queue.value?.index, player.state.value.isPlaying], ["one", 0, true]);
  await player.next();
  assert.equal(player.queue.value?.index, 1);
});

test("songs that all fail end at the last one, although the queue repeats", async () => {
  const { player, songs } = await setUp();
  await player.playFrom(songs.slice(0, 2), 1, SOURCE);
  await player.switchRepeat();
  await player.hear({ event: "songFailed", videoId: songs[1]?.videoId ?? "" });
  assert.equal(player.queue.value?.index, 1);
});

test("a radio asks for more before its songs run out, and adds none twice", async () => {
  const { player, songs, queued } = await setUp();
  const radio = supply(songs.slice(0, 12), songs.slice(10, 20));
  await player.playRadio(radio, { title: "Radio", place: null });
  assert.equal(queued()?.length, 12);
  await player.choose(3);
  assert.deepEqual(queued(), [3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19]);
});

test("undo of Clear on a radio brings its songs back, and the radio goes on", async () => {
  const { player, songs, queued } = await setUp();
  await player.playRadio(supply(songs.slice(0, 12), songs.slice(12, 20)), { title: "Radio", place: null });
  const { undo } = await player.clearUpcoming();
  assert.deepEqual(queued(), [0]);
  await undo();
  assert.deepEqual(queued(), [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
  await player.choose(3);
  assert.deepEqual(queued()?.slice(-9), [11, 12, 13, 14, 15, 16, 17, 18, 19]);
});

test("a radio from the playing song lets it play on and replaces what comes next", async () => {
  const { page, player, songs, queued } = await setUp();
  await player.playFrom(songs.slice(0, 4), 1, SOURCE);
  page.change({ seconds: 40 });
  await player.playRadio(supply(songs.slice(1, 2).concat(songs.slice(30, 45))), SOURCE, songs[1]?.videoId);
  assert.deepEqual(queued()?.slice(0, 3), [1, 30, 31]);
  assert.equal(player.state.value.seconds, 40);
});

test("a radio that arrives after another song was started does not replace it", async () => {
  const { player, songs, queued } = await setUp();
  const late = Promise.withResolvers<Song[]>();
  const starting = player.playRadio({ more: () => late.promise }, { title: "Radio", place: null });
  await player.playFrom(songs.slice(0, 2), 0, SOURCE);
  late.resolve(songs.slice(30, 40));
  await starting;
  assert.deepEqual(queued(), [0, 1]);
});

test("similar songs join as soon as the last song plays", async () => {
  const asked: string[] = [];
  const context = await setUp({
    similarTo: (song) => {
      asked.push(song.videoId);
      return supply(context.songs.slice(1, 2).concat(context.songs.slice(40, 52)));
    },
  });
  const { player, songs, queued } = context;
  await player.playFrom(songs.slice(0, 2), 0, SOURCE);
  assert.deepEqual([asked, queued()], [[], [0, 1]]);
  await player.next();
  assert.deepEqual(asked, [songs[1]?.videoId]);
  assert.deepEqual(queued()?.slice(0, 3), [1, 40, 41]);
});

test("a song started while similar songs of the one before are read gets its own", async () => {
  const asked = Promise.withResolvers<void>();
  const late = Promise.withResolvers<Song[]>();
  const lateSupply: SongSupply = {
    more: () => {
      asked.resolve();
      return late.promise;
    },
  };
  const context = await setUp({
    similarTo: ({ videoId }) =>
      videoId === context.songs[0]?.videoId ? lateSupply : supply(context.songs.slice(40, 52)),
  });
  const { player, songs, queued } = context;
  const first = player.playFrom(songs.slice(0, 1), 0, SOURCE);
  await asked.promise;
  await player.playFrom(songs.slice(1, 2), 0, { title: "Another song", place: null });
  late.resolve(songs.slice(30, 42));
  await first;
  assert.deepEqual(queued()?.slice(0, 3), [1, 40, 41]);
});

test("songs that join a radio after some were removed stay behind the others when shuffle goes off", async () => {
  const { player, songs, queued } = await setUp();
  await player.playRadio(supply(songs.slice(0, 12), songs.slice(20, 23)), { title: "Radio", place: null });
  for (let removed = 0; removed < 3; removed++) await player.remove(1);
  const before = queued();
  assert.deepEqual(before, [0, 4, 5, 6, 7, 8, 9, 10, 11, 20, 21, 22]);
  await player.toggleShuffle();
  await player.toggleShuffle();
  assert.deepEqual(queued(), before);
});

test("similar songs do not join while the rest of the list still arrives", async () => {
  const { player, songs, queued } = await setUp({ similarTo: () => supply([]) });
  await player.playFrom(songs.slice(0, 1), 0, SOURCE, true);
  await player.extend(songs.slice(0, 3), SOURCE);
  assert.deepEqual(queued(), [0, 1, 2]);
});

test("each song that starts is told once", async () => {
  const started: string[] = [];
  const { page, player, songs, settled } = await setUp({ onStart: ({ videoId }) => started.push(videoId) });
  await player.playFrom(songs.slice(0, 3), 0, SOURCE);
  page.pass(1000);
  await settled();
  assert.deepEqual(started, [songs[0]?.videoId, songs[1]?.videoId]);
});

test("the queue of a chosen song stays when the page goes on to another song before the chosen one starts", async () => {
  const { youtube, player, songs, queued } = await setUp();
  await player.playFrom(songs.slice(0, 3), 0, SOURCE);
  const { call } = youtube;
  youtube.call = async (name, send) => {
    if (name === "startSongs") await player.hear({ event: "song", videoId: songs[1]?.videoId ?? "" });
    return call(name, send);
  };
  await player.playFrom(songs.slice(10, 12), 0, { title: "Another list", place: null });
  assert.deepEqual(queued(), [10, 11]);
});
