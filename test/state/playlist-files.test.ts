import assert from "node:assert/strict";
import { mock, test } from "node:test";
import { Playlists } from "../../src/library/playlists.ts";
import { YouTubeMusic } from "../../src/library/youtube-music.ts";
import { dayAt } from "../../src/rules/days.ts";
import { PlaylistFiles } from "../../src/state/playlist-files.ts";
import { ScreenMessages } from "../../src/state/screen-messages.ts";
import { texts } from "../../src/texts/texts.ts";
import { MemoryStore } from "../memory-store.ts";
import { PretendYouTube, SONGS_PER_ANSWER } from "../pretend/pretend-youtube.ts";

// A message on screen would keep the test process running until it closes, and midnight would change the file name.
mock.timers.enable({ apis: ["setTimeout", "Date"], now: new Date(2026, 2, 5, 23, 59) });

/** Liked Music without songs, and two own playlists: "Long", which takes several answers, and "Short" with two songs. */
function setUp() {
  const youtube = new PretendYouTube();
  const { music } = youtube;
  const songs = Array.from({ length: SONGS_PER_ANSWER + 1 }, (_, index) => {
    const song = music.songs[index % music.songs.length];
    assert.ok(song, "there are songs");
    return song;
  });
  const make = (id: string, title: string, count: number) => ({
    ...{ id, title, owner: null, privacy: "PRIVATE" as const },
    entries: songs.slice(0, count).map((song, index) => ({ id: `${id}-${index}`, song })),
  });
  const liked = music.playlists.find(({ id }) => id === "LM");
  assert.ok(liked, "there is Liked Music");
  liked.entries = [];
  music.playlists = [liked, make("PLlong", "Long", songs.length), make("PLshort", "Short", 2)];
  let nowMs = Date.now();
  const playlists = new Playlists(new YouTubeMusic(youtube), new MemoryStore(), "account", () => nowMs);
  const passHour = () => {
    nowMs += 60 * 60_000;
  };
  const messages = new ScreenMessages();
  const saved: { name: string; titles: (string | undefined)[] }[] = [];
  const songsSaved: (string | undefined)[] = [];
  const saveFile = (name: string, table: string) => {
    const rows = table.split("\r\n").slice(1, -1);
    saved.push({ name, titles: rows.map((row) => row.split(",")[0]) });
    songsSaved.push(...rows.map((row) => row.split("watch?v=")[1]));
  };
  const files = new PlaylistFiles({ playlists, messages, saveFile });
  return { youtube, playlists, passHour, files, saved, songsSaved, said: () => messages.current.value?.text };
}

const times = (count: number, title: string) => Array.from({ length: count }, () => title);

test("a playlist nobody opened yet is saved with all its songs", async () => {
  const { files, saved, said } = setUp();
  await files.save("PLlong");
  assert.deepEqual(saved, [{ name: "Long.csv", titles: times(SONGS_PER_ANSWER + 1, "Long") }]);
  assert.equal(said(), texts.savedToFile("Long"));
});

test("a message tells that the songs of a playlist are read before it is saved", async () => {
  const { youtube, files, saved, said } = setUp();
  const { answer } = youtube.holdAnswers();
  const saving = files.save("PLshort");
  assert.deepEqual([said(), saved], [texts.readingSongs, []]);
  answer();
  await saving;
  assert.equal(said(), texts.savedToFile("Short"));
});

test("a playlist that cannot be read makes no file and says so", async () => {
  const { youtube, files, saved, said } = setUp();
  youtube.failNext("/browse", "refuse");
  await files.save("PLshort");
  assert.deepEqual(saved, []);
  assert.equal(said(), texts.playlistNotSaved);
});

test("a playlist whose reading breaks off after the first songs makes no file", async () => {
  const { youtube, files, saved, said } = setUp();
  const { call } = youtube;
  youtube.call = (name, send) => {
    if (youtube.requests.length === 1) youtube.failNext("/browse", "refuse");
    return call(name, send);
  };
  await files.save("PLlong");
  assert.equal(youtube.requests.length, 2);
  assert.deepEqual(saved, []);
  assert.equal(said(), texts.playlistNotSaved);
});

test("all playlists go into one file named after the day", async () => {
  const { files, saved, said } = setUp();
  await files.saveAll();
  const titles = [...times(SONGS_PER_ANSWER + 1, "Long"), ...times(2, "Short")];
  assert.deepEqual(saved, [{ name: `Playlists ${dayAt(Date.now())}.csv`, titles }]);
  assert.equal(said(), "Saved 2 playlists to a file");
});

test("the message about reading all playlists stays until the file is there", async () => {
  const { files, said } = setUp();
  const saving = files.saveAll();
  mock.timers.tick(60_000);
  assert.equal(said(), texts.readingAllPlaylists);
  await saving;
  assert.notEqual(said(), texts.readingAllPlaylists);
});

test("without a connection no file of all playlists is made", async () => {
  const { youtube, files, saved, said } = setUp();
  youtube.failNext("/browse", "refuse");
  await files.saveAll();
  assert.deepEqual(saved, []);
  assert.equal(said(), texts.playlistNotSaved);
});

test("a playlist that is gone is left out of the file of all playlists, and the message counts it", async () => {
  const { youtube, playlists, files, saved, said } = setUp();
  await playlists.openList();
  youtube.music.playlists = youtube.music.playlists.filter(({ id }) => id !== "PLlong");
  await files.saveAll();
  assert.deepEqual(
    saved.map(({ titles }) => titles),
    [times(2, "Short")],
  );
  assert.equal(said(), "Saved 1 playlist to a file; 1 could not be read");
});

test("a playlist rearranged elsewhere is saved in its present order", async () => {
  const { youtube, passHour, files, songsSaved } = setUp();
  const short = youtube.music.playlists.find(({ id }) => id === "PLshort");
  assert.ok(short, "there is the short playlist");
  await files.save("PLshort");
  const before = songsSaved.splice(0);
  short.entries.reverse();
  passHour();
  await files.saveAll();
  assert.deepEqual(songsSaved.slice(-2), before.toReversed());
});

test("a playlist whose stored copy cannot be checked makes no file", async () => {
  const { youtube, passHour, files, saved, said } = setUp();
  await files.save("PLshort");
  passHour();
  youtube.failNext("/browse", "refuse");
  await files.save("PLshort");
  assert.deepEqual(
    saved.map(({ name }) => name),
    ["Short.csv"],
  );
  assert.equal(said(), texts.playlistNotSaved);
});
