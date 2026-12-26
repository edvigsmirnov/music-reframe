import assert from "node:assert/strict";
import { test } from "node:test";
import { type Edit, Edits } from "../../src/library/edits.ts";
import { Likes } from "../../src/library/likes.ts";
import { Playlists } from "../../src/library/playlists.ts";
import { YouTubeMusic } from "../../src/library/youtube-music.ts";
import type { LeftOutCounts, Step } from "../../src/rules/edit-steps.ts";
import { LIKED_MUSIC } from "../../src/rules/places.ts";
import type { Entry } from "../../src/youtube/types.ts";
import { entry } from "../made-songs.ts";
import { MemoryStore } from "../memory-store.ts";
import { refusalAnswer } from "../pretend/edit-answers.ts";
import type { DemoPlaylist } from "../pretend/music.ts";
import { PretendYouTube } from "../pretend/pretend-youtube.ts";
import { BrowserLocks } from "../pretend/tab-locks.ts";

const EDIT = "/browse/edit_playlist";
const accountKey = "account";
const readingOf = (id: string) => ({ path: "/browse", body: { browseId: `VL${id}` } }) as const;

/** Two own playlists of five songs that share none, named by letters: A has abcde, B has vwxyz; f to j are in neither. */
async function setUp() {
  const youtube = new PretendYouTube();
  const store = new MemoryStore();
  const browser = new BrowserLocks();
  let nowMs = 1_000_000;
  const clock = {
    now: () => nowMs,
    wait: async (ms: number) => {
      nowMs += ms;
    },
  };
  const songs = new Map([..."abcdefghijvwxyz"].map((letter, index) => [letter, youtube.music.songs[index]]));
  const songOf = (letter: string) => {
    const song = songs.get(letter);
    assert.ok(song, `there is a song ${letter}`);
    return song;
  };
  const letterOf = (videoId: string) => [...songs].find(([, song]) => song?.id === videoId)?.[0] ?? "?";
  const makePlaylist = (id: string, letters: string) => {
    const entries = [...letters].map((letter) => ({ id: `${id}-${letter}`, song: songOf(letter) }));
    const playlist: DemoPlaylist = { id, title: `List ${id}`, owner: null, privacy: "PRIVATE", entries };
    youtube.music.playlists.splice(1, 0, playlist);
  };
  makePlaylist("A", "abcde");
  makePlaylist("B", "vwxyz");

  const openTab = async () => {
    const music = new YouTubeMusic(youtube);
    const playlists = new Playlists(music, store, accountKey, clock.now);
    const likes = new Likes(music, playlists);
    const stopped: string[] = [];
    const leftOutCounts: LeftOutCounts[] = [];
    const askAccount = async () => (youtube.isSignedIn ? accountKey : null);
    const onStop = ({ problem }: Edit) => stopped.push(String(problem));
    const { locks, close } = browser.openTab();
    const onLeftOut = (_: Edit, counts: LeftOutCounts) => leftOutCounts.push(counts);
    const parts = { youtube: music, playlists, likes, store, accountKey, askAccount, clock, locks };
    const edits = new Edits({ ...parts, onStop, onLeftOut });
    await playlists.openList();
    await Promise.all([playlists.open("A"), playlists.open("B")]);
    await edits.load();
    const rows = (id: string) => playlists.playlist(id).value.playlist?.entries ?? [];
    return {
      ...{ edits, playlists, likes, stopped, leftOutCounts, rows, close },
      shown: (id: string) =>
        rows(id)
          .map(({ song }) => letterOf(song.videoId))
          .join(""),
      make: async (...steps: Step[]) => edits.finished(await edits.make("An edit", steps)),
    };
  };
  const tab = await openTab();
  const real = (id: string) => {
    const playlist = youtube.music.playlists.find((each) => each.id === id);
    return playlist?.entries.map(({ song }) => letterOf(song.id)).join("") ?? null;
  };
  /** Rows of a playlist by the letters of their songs. */
  const rowsOf = (id: string, letters: string): Entry[] =>
    [...letters].map((letter) => {
      const row = tab.rows(id).find(({ song }) => song.videoId === songOf(letter).id);
      assert.ok(row, `${id} has ${letter}`);
      return row;
    });
  const made = (letters: string): Entry[] =>
    [...letters].map((letter) => ({ entryId: `planned-${letter}`, song: entry(songOf(letter).id).song }));
  const insert = (playlistId: string, letters: string, before: string | null = null): Step => {
    const entries = made(letters);
    const placing = { ids: entries.map(({ entryId }) => entryId), before };
    return { kind: "insert", playlistId, entries, placing, keepsRepeats: false };
  };
  const remove = (playlistId: string, letters: string, onlyIfIn: string | null = null): Step => ({
    ...{ kind: "remove", playlistId, entries: rowsOf(playlistId, letters), onlyIfIn },
  });
  const arrange = (playlistId: string, letters: string, before: string | null): Step => {
    const ids = rowsOf(playlistId, letters).map(({ entryId }) => entryId);
    return { kind: "arrange", playlistId, placing: { ids, before } };
  };
  const editRequests = () => youtube.requests.filter(({ path }) => path === EDIT).length;
  /** The next reading of a playlist gives this answer. */
  const readNextAs = (id: string, answer: string) => {
    const { call } = youtube;
    const reading = JSON.stringify(readingOf(id));
    youtube.call = async (name, sent) => {
      if (JSON.stringify(sent) !== reading) return call.call(youtube, name, sent);
      youtube.call = call;
      return answer as Awaited<ReturnType<typeof call>>;
    };
  };
  const doing = { insert, remove, arrange, editRequests, readNextAs };
  return { ...tab, ...doing, ...{ youtube, store, openTab, real, rowsOf, songOf, clock } };
}

test("added songs show at once, and stand at their place on YouTube Music", async () => {
  const { edits, insert, shown, real } = await setUp();
  const edit = await edits.make("Added", [insert("A", "fg", "A-c")]);
  assert.equal(shown("A"), "abfgcde");
  assert.equal(edits.savingRows("A").size, 2);
  assert.equal((await edits.finished(edit)).state, "done");
  assert.deepEqual([shown("A"), real("A")], ["abfgcde", "abfgcde"]);
  assert.equal(edits.savingRows("A").size, 0);
});

test("songs the playlist has already are not added again", async () => {
  const { make, insert, real, editRequests } = await setUp();
  await make(insert("A", "bfd"));
  assert.equal(real("A"), "abcdef");
  await make(insert("A", "ab"));
  assert.equal(real("A"), "abcdef");
  assert.equal(editRequests(), 1);
});

test("a song that nobody can add does not keep the others out", async () => {
  const { make, insert, real, shown } = await setUp();
  const step = insert("A", "fghij") as Extract<Step, { kind: "insert" }>;
  step.entries.splice(2, 0, entry("planned-unknown"));
  const edit = await make(step);
  assert.equal(edit.state, "done");
  assert.deepEqual(edit.courses[0]?.leftOut, ["planned-unknown"]);
  assert.deepEqual([real("A"), shown("A")], ["abcdefghij", "abcdefghij"]);
});

test("an edit tells how many songs YouTube Music did not take", async () => {
  const { edits, leftOutCounts, make, insert } = await setUp();
  const step = insert("A", "bf") as Extract<Step, { kind: "insert" }>;
  step.entries.push(entry("planned-unknown"));
  const edit = await make(step);
  const counts = { refused: 1, staying: 0, keptPlaylists: 0 };
  assert.deepEqual([leftOutCounts, edits.leftOutCounts(edit)], [[counts], counts]);
});

test("a move tells how many songs stay because the other playlist lost them meanwhile", async () => {
  const { youtube, edits, leftOutCounts, make, insert, remove, real } = await setUp();
  const inB = youtube.music.playlists.find(({ id }) => id === "B");
  assert.ok(inB, "there is a playlist B");
  await make(insert("B", "b"));
  assert.equal(real("B"), "vwxyzb");
  const steps = [insert("B", "d"), remove("A", "bd", "B")];
  inB.entries.pop();
  const edit = await make(...steps);
  assert.deepEqual([real("A"), real("B")], ["abce", "vwxyzd"]);
  const counts = { refused: 0, staying: 1, keptPlaylists: 0 };
  assert.deepEqual([leftOutCounts, edits.leftOutCounts(edit)], [[counts], counts]);
});

/** What happens to song b in the playlist B while a move of b and d from A to B has stopped, and what finishing gives. */
const meanwhile: [name: string, atStart: string, later: string, finished: string][] = [
  ["loses", "b", "", "abce"],
  ["gets", "", "b", "ace"],
];
for (const [name, atStart, later, finished] of meanwhile) {
  test(`undo of a move is exact although the other playlist ${name} a song before it is finished`, async () => {
    const { youtube, edits, make, insert, remove, real, songOf, clock } = await setUp();
    const inB = youtube.music.playlists.find(({ id }) => id === "B");
    assert.ok(inB, "there is a playlist B");
    const { entries } = inB;
    const withSongs = (letters: string) => [
      ...entries,
      ...[...letters].map((letter) => ({ id: `B-${letter}`, song: songOf(letter) })),
    ];
    inB.entries = withSongs(`${atStart}d`);
    const { call } = youtube;
    youtube.call = (name, sent) => {
      const isRemoval = JSON.stringify(sent).includes("ACTION_REMOVE_VIDEO");
      return isRemoval ? Promise.reject(new Error("no answer")) : call(name, sent);
    };
    const edit = await make(remove("A", "bd", "B"), insert("B", "f"));
    assert.deepEqual([edit.state, real("A")], ["stopped", "abcde"]);
    youtube.call = call;
    inB.entries = withSongs(`${later}d`);
    await clock.wait(60_000);
    await edits.finish(edit);
    await edits.finished(edit);
    assert.equal(real("A"), finished);
    await edits.undo(edit);
    await edits.finished(edits.all.value[0] as Edit);
    assert.equal(real("A"), "abcde");
  });
}

test("an undo tells how many songs it could not bring back", async () => {
  const { youtube, edits, leftOutCounts, make, remove, real, songOf } = await setUp();
  const edit = await make(remove("A", "ab"));
  const { songs } = youtube.music;
  songs.splice(songs.indexOf(songOf("a")), 1);
  await edits.undo(edit);
  await edits.finished(edits.all.value[0] as Edit);
  assert.equal(real("A"), "bcde");
  const counts = { refused: 1, staying: 0, keptPlaylists: 0 };
  assert.deepEqual([leftOutCounts, edits.leftOutCounts(edit)], [[counts], counts]);
});

test("a move adds to the one playlist before it removes from the other", async () => {
  const { youtube, make, insert, remove, real, shown } = await setUp();
  await make(insert("B", "bd", "B-w"), remove("A", "bd", "B"));
  assert.deepEqual([real("A"), real("B")], ["ace", "vbdwxyz"]);
  assert.deepEqual([shown("A"), shown("B")], ["ace", "vbdwxyz"]);
  const targets = youtube.requests.filter(({ path }) => path === EDIT).map(({ body }) => body.playlistId);
  assert.deepEqual(targets, ["B", "B", "A"]);
});

test("a song that could not be added to the other playlist stays where it was", async () => {
  const { youtube, leftOutCounts, make, insert, remove, real } = await setUp();
  const steps = [insert("B", "bd"), remove("A", "bd", "B")];
  const { songs } = youtube.music;
  const [lost] = songs.splice(1, 1);
  assert.ok(lost, "the song b is taken out of YouTube Music");
  await make(...steps);
  assert.deepEqual([real("A")?.replace("?", "b"), real("B")], ["abce", "vwxyzd"]);
  assert.deepEqual(leftOutCounts, [{ refused: 1, staying: 0, keptPlaylists: 0 }]);
});

test("undo of a move leaves a song in the other playlist when its own does not take it back", async () => {
  const { youtube, edits, leftOutCounts, make, insert, remove, real, songOf } = await setUp();
  const edit = await make(insert("B", "bdf"), remove("A", "bd", "B"));
  assert.deepEqual([real("A"), real("B")], ["ace", "vwxyzbdf"]);
  const { songs } = youtube.music;
  songs.splice(songs.indexOf(songOf("b")), 1);
  await edits.undo(edit);
  await edits.finished(edits.all.value[0] as Edit);
  assert.deepEqual([real("A"), real("B")], ["acde", "vwxyzb"]);
  assert.deepEqual(leftOutCounts, [{ refused: 1, staying: 0, keptPlaylists: 0 }]);
});

test("more songs than one request takes are all added, and all put in a new order", async () => {
  const { youtube, make } = await setUp();
  const inA = () => youtube.music.playlists.find(({ id }) => id === "A")?.entries ?? [];
  const before = inA().map(({ song }) => song.id);
  const added = youtube.music.songs.filter(({ id }) => !before.includes(id)).slice(0, 60);
  assert.equal(added.length, 60);
  const entries = added.map(({ id }) => ({ ...entry(id), entryId: `planned-${id}` }));
  const placing = { ids: entries.map(({ entryId }) => entryId), before: null };
  await make({ kind: "insert", playlistId: "A", entries, placing, keepsRepeats: false });
  const all = [...before, ...added.map(({ id }) => id)];
  assert.deepEqual(
    inA().map(({ song }) => song.id),
    all,
  );
  const order = inA().map(({ id }) => id);
  await make({ kind: "arrange", playlistId: "A", placing: { order: order.toReversed() } });
  assert.deepEqual(
    inA().map(({ song }) => song.id),
    all.toReversed(),
  );
});

test("rows move and a whole order is saved in few moves", async () => {
  const { make, arrange, rowsOf, real, youtube } = await setUp();
  await make(arrange("A", "eb", "A-a"));
  assert.equal(real("A"), "ebacd");
  const order = rowsOf("A", "abcde").map(({ entryId }) => entryId);
  await make({ kind: "arrange", playlistId: "A", placing: { order } });
  assert.equal(real("A"), "abcde");
  const moves = youtube.requests.filter(({ path }) => path === EDIT).map(({ body }) => (body.actions as []).length);
  assert.deepEqual(moves, [2, 2]);
});

const undone: [name: string, steps: (up: Awaited<ReturnType<typeof setUp>>) => Step[], after: [string, string]][] = [
  ["an addition at a place", ({ insert }) => [insert("A", "fg", "A-c")], ["abfgcde", "vwxyz"]],
  ["a removal", ({ remove }) => [remove("A", "ace")], ["bd", "vwxyz"]],
  [
    "a move to another playlist",
    ({ insert, remove }) => [insert("B", "ad"), remove("A", "ad", "B")],
    ["bce", "vwxyzad"],
  ],
  ["a move within a playlist", ({ arrange }) => [arrange("A", "ae", "A-c")], ["baecd", "vwxyz"]],
];
for (const [name, steps, [a, b]] of undone) {
  test(`${name} can be undone`, async () => {
    const up = await setUp();
    const edit = await up.make(...steps(up));
    assert.deepEqual([up.real("A"), up.real("B")], [a, b]);
    await up.edits.undo(edit);
    assert.deepEqual([up.shown("A"), up.shown("B")], ["abcde", "vwxyz"]);
    const undo = up.edits.all.value.find(({ undoes }) => undoes === edit.id);
    assert.ok(undo, "the undo is an edit of its own");
    await up.edits.finished(undo);
    assert.deepEqual([up.real("A"), up.real("B")], ["abcde", "vwxyz"]);
    assert.equal(up.edits.all.value.find(({ id }) => id === edit.id)?.state, "undone");
  });
}

test("an undo leaves later changes alone, also after the rows got other ids", async () => {
  const { edits, make, remove, insert, arrange, real } = await setUp();
  const undo = async (edit: Edit) => {
    await edits.undo(edit);
    const [newest] = edits.all.value;
    assert.ok(newest, "the undo stands first");
    await edits.finished(newest);
  };
  const moved = await make(arrange("A", "b", "A-e"));
  const removed = await make(remove("A", "b"));
  await make(insert("A", "f", "A-a"));
  await undo(removed);
  assert.equal(real("A"), "facdbe");
  await undo(moved);
  assert.equal(real("A"), "fabcde");
});

test("an edit taken back before its turn is never sent", async () => {
  const { edits, insert, arrange, shown, real, editRequests } = await setUp();
  const first = await edits.make("First", [insert("A", "f")]);
  const second = await edits.make("Second", [arrange("A", "a", null)]);
  await edits.undo(second);
  assert.equal(shown("A"), "abcdef");
  await edits.finished(first);
  assert.equal(real("A"), "abcdef");
  assert.equal(editRequests(), 1);
});

test("a playlist that reads as before for a while is read until it shows the edit", async () => {
  const { youtube, make, insert, remove, real, shown } = await setUp();
  youtube.staleReads = 3;
  await make(insert("A", "f", "A-a"));
  await make(remove("A", "cd"));
  assert.deepEqual([real("A"), shown("A")], ["fabe", "fabe"]);
});

test("a song moves although the playlist reads once more as before the last edit", async () => {
  const { youtube, make, insert, remove, real, readNextAs } = await setUp();
  await make(insert("B", "b"));
  const withSong = await youtube.call("request", readingOf("B"));
  await make(remove("B", "b"));
  readNextAs("B", withSong);
  await make(insert("B", "b"), remove("A", "b", "B"));
  assert.deepEqual([real("A"), real("B")], ["acde", "vwxyzb"]);
});

test("an order is taken back although the playlist reads once more as before it", async () => {
  const { youtube, edits, make, arrange, real, readNextAs } = await setUp();
  const inOldOrder = await youtube.call("request", readingOf("A"));
  const edit = await make(arrange("A", "e", "A-a"));
  assert.equal(real("A"), "eabcd");
  readNextAs("A", inOldOrder);
  await edits.undo(edit);
  await edits.finished(edits.all.value[0] as Edit);
  assert.equal(real("A"), "abcde");
});

test("a playlist that cannot be read for a moment is read again", async () => {
  const { make, remove, real, readNextAs } = await setUp();
  readNextAs("A", "{}");
  const edit = await make(remove("A", "b"));
  assert.deepEqual([edit.state, real("A")], ["done", "acde"]);
});

test("a change that YouTube Music never shows stops with a problem of its own", async () => {
  const { youtube, make, stopped } = await setUp();
  youtube.staleReads = Number.POSITIVE_INFINITY;
  const edit = await make({ kind: "head", playlistId: "A", change: { title: "Another name" } });
  assert.deepEqual([edit.state, edit.problem, stopped], ["stopped", "not shown", ["not shown"]]);
});

test("an answer that never arrives does not add a song twice", async () => {
  const { youtube, make, insert, real, editRequests } = await setUp();
  youtube.failNext(EDIT, "lose answer");
  const edit = await make(insert("A", "fg"));
  assert.equal(edit.state, "done");
  assert.equal(real("A"), "abcdefg");
  assert.equal(editRequests(), 1);
});

test("removals and moves without an answer are looked at and tried again", async () => {
  const { youtube, make, remove, arrange, real } = await setUp();
  youtube.failNext(EDIT, "lose answer");
  await make(remove("A", "ab"));
  youtube.failNext(EDIT, "refuse");
  await make(arrange("A", "e", "A-c"));
  assert.equal(real("A"), "ecd");
});

test("a new playlist takes its songs, and undo deletes it", async () => {
  const { youtube, edits, playlists, make, insert } = await setUp();
  youtube.staleReads = 2;
  const edit = await make(
    { kind: "create", playlistId: "planned", title: "Made just now", privacy: "PRIVATE" },
    insert("planned", "ab"),
  );
  assert.equal(edit.state, "done");
  const made = youtube.music.playlists.find(({ title }) => title === "Made just now");
  assert.equal(made?.entries.length, 2);
  const listed = playlists.list.value?.find(({ title }) => title === "Made just now");
  assert.deepEqual([listed?.id, listed?.songCount], [made?.id, 2]);
  await edits.undo(edit);
  await edits.finished(edits.all.value[0] as Edit);
  assert.equal(
    youtube.music.playlists.some(({ title }) => title === "Made just now"),
    false,
  );
  assert.equal(
    playlists.list.value?.some(({ title }) => title === "Made just now"),
    false,
  );
});

test("a deleted playlist comes back with its songs, and earlier edits of it can still be undone", async () => {
  const { youtube, edits, make, remove } = await setUp();
  const removal = await make(remove("A", "b"));
  const deletion = await make({ kind: "delete", playlistId: "A", onlyIfEmpty: false });
  assert.equal(
    youtube.music.playlists.some(({ title }) => title === "List A"),
    false,
  );
  for (const edit of [deletion, removal]) {
    await edits.undo(edit);
    await edits.finished(edits.all.value[0] as Edit);
  }
  const restored = youtube.music.playlists.find(({ title }) => title === "List A");
  const videoIds = restored?.entries.map(({ song }) => song.id);
  assert.deepEqual(
    videoIds,
    youtube.music.songs.slice(0, 5).map(({ id }) => id),
  );
});

test("a playlist whose rows return with the ids of other rows keeps its order, and earlier edits can be undone", async () => {
  const { youtube, edits, playlists, make } = await setUp();
  const present = () => youtube.music.playlists.find(({ title }) => title === "Fresh");
  const songs = youtube.music.songs.slice(0, 3);
  const entries = songs.map(({ id }) => ({ entryId: `planned-${id}`, song: entry(id).song }));
  const placing = { ids: entries.map(({ entryId }) => entryId), before: null };
  await make(
    { kind: "create", playlistId: "planned", title: "Fresh", privacy: "PRIVATE" },
    { kind: "insert", playlistId: "planned", entries, placing, keepsRepeats: false },
  );
  const playlistId = edits.currentPlaylist("planned");
  await playlists.open(playlistId);
  const [first, second, third] = playlists.playlist(playlistId).value.playlist?.entries ?? [];
  assert.ok(first && second && third, "the new playlist has three rows");
  const order = [third, first, second].map(({ entryId }) => entryId);
  const reordering = await make({ kind: "arrange", playlistId, placing: { order } });
  const removal = await make({ kind: "remove", playlistId, entries: [first], onlyIfIn: null });
  const deletion = await make({ kind: "delete", playlistId, onlyIfEmpty: false });
  const orders: (number[] | undefined)[] = [];
  for (const edit of [deletion, removal, reordering]) {
    await edits.undo(edit);
    await edits.finished(edits.all.value[0] as Edit);
    orders.push(present()?.entries.map(({ song }) => songs.indexOf(song)));
  }
  assert.deepEqual(orders, [
    [2, 1],
    [2, 0, 1],
    [0, 1, 2],
  ]);
});

test("undoing a new playlist deletes it although the library does not list it yet", async () => {
  const { youtube, edits, make } = await setUp();
  const { call } = youtube;
  const isMade = ({ title }: DemoPlaylist) => title === "Made just now";
  const creation = await make({ kind: "create", playlistId: "planned", title: "Made just now", privacy: "PRIVATE" });
  youtube.call = async (name, send) => {
    const { playlists } = youtube.music;
    const isLibrary = JSON.stringify(send).includes("FEmusic_liked_playlists");
    if (isLibrary) youtube.music.playlists = playlists.filter((playlist) => !isMade(playlist));
    const answer = await call(name, send);
    if (isLibrary) youtube.music.playlists = playlists;
    return answer;
  };
  await edits.undo(creation);
  await edits.finished(edits.all.value[0] as Edit);
  assert.equal(youtube.music.playlists.some(isMade), false);
});

test("undoing a new playlist keeps it when it got songs since", async () => {
  const { youtube, edits, playlists, leftOutCounts, make, insert, songOf } = await setUp();
  const creation = await make(
    { kind: "create", playlistId: "planned", title: "Made just now", privacy: "PRIVATE" },
    insert("planned", "ab"),
  );
  const made = youtube.music.playlists.find(({ title }) => title === "Made just now");
  assert.ok(made, "YouTube Music has the playlist");
  made.entries.push({ id: "from-the-phone", song: songOf("c") });
  await edits.undo(creation);
  await edits.finished(edits.all.value[0] as Edit);
  assert.deepEqual(
    made.entries.map(({ id }) => id),
    ["from-the-phone"],
  );
  assert.equal(youtube.music.playlists.includes(made), true);
  assert.equal(
    playlists.list.value?.some(({ id }) => id === made.id),
    true,
  );
  const counts = { refused: 0, staying: 0, keptPlaylists: 1 };
  assert.deepEqual([leftOutCounts, edits.leftOutCounts(creation)], [[counts], counts]);
});

test("a deletion that is finished later keeps the songs that came in between", async () => {
  const { youtube, edits, make, songOf } = await setUp();
  youtube.failNext("/playlist/delete", "refuse");
  const deletion = await make({ kind: "delete", playlistId: "A", onlyIfEmpty: false });
  assert.equal(deletion.state, "stopped");
  youtube.music.playlists.find(({ id }) => id === "A")?.entries.push({ id: "from-the-phone", song: songOf("f") });
  await edits.finish(deletion);
  await edits.finished(deletion);
  await edits.undo(deletion);
  await edits.finished(edits.all.value[0] as Edit);
  const restored = youtube.music.playlists.find(({ title }) => title === "List A");
  assert.deepEqual(
    restored?.entries.map(({ song }) => song),
    [..."abcdef"].map(songOf),
  );
});

test("a move leaves a song in place that is gone from the middle of a large playlist", async () => {
  const { youtube, playlists, make, remove, songOf, real } = await setUp();
  const target = youtube.music.playlists.find(({ id }) => id === "B");
  assert.ok(target, "there is the playlist B");
  const others = youtube.music.songs.slice(20, 620).map((song) => ({ id: `B-${song.id}`, song }));
  target.entries = others.toSpliced(300, 0, { id: "B-b", song: songOf("b") });
  await playlists.read("B");
  target.entries = [...others, { id: "from-the-phone", song: songOf("c") }];
  await make(remove("A", "b", "B"));
  assert.equal(real("A"), "abcde");
});

test("a name and a privacy change and change back", async () => {
  const { youtube, edits, playlists, make } = await setUp();
  const head = () => {
    const found = youtube.music.playlists.find(({ id }) => id === "A");
    return [found?.title, found?.privacy];
  };
  const edit = await make({ kind: "head", playlistId: "A", change: { title: "Made just now" } });
  assert.deepEqual(head(), ["Made just now", "PRIVATE"]);
  assert.equal(playlists.list.value?.find(({ id }) => id === "A")?.title, "Made just now");
  await make({ kind: "head", playlistId: "A", change: { privacy: "UNLISTED" } });
  await edits.undo(edit);
  await edits.finished(edits.all.value[0] as Edit);
  assert.deepEqual(head(), ["List A", "UNLISTED"]);
});

test("a new name shows at once in the playlist and in the list of playlists", async () => {
  const { youtube, edits, playlists } = await setUp();
  const { answer } = youtube.holdAnswers();
  const edit = await edits.make("Rename", [{ kind: "head", playlistId: "A", change: { title: "Made just now" } }]);
  const titles = () => [
    playlists.playlist("A").value.playlist?.title,
    playlists.list.value?.find(({ id }) => id === "A")?.title,
  ];
  assert.deepEqual(titles(), ["Made just now", "Made just now"]);
  answer();
  await edits.finished(edit);
  assert.deepEqual(titles(), ["Made just now", "Made just now"]);
});

test("a deleted playlist leaves the list at once, and is back in it when the deletion is refused", async () => {
  const { youtube, edits, playlists } = await setUp();
  const isListed = () => playlists.list.value?.some(({ id }) => id === "A");
  const { answer } = youtube.holdAnswers();
  youtube.failNext("/playlist/delete", "refuse");
  const edit = await edits.make("Delete", [{ kind: "delete", playlistId: "A", onlyIfEmpty: false }]);
  assert.equal(isListed(), false);
  assert.deepEqual(edits.deletedPlaylists.value, new Set(["A"]));
  answer();
  assert.equal((await edits.finished(edit)).state, "stopped");
  assert.equal(isListed(), true);
});

test("the likes of an edit show at once, and the saved ones stay as they were until YouTube Music has them", async () => {
  const { youtube, edits, likes, songOf } = await setUp();
  songOf("a").like = "INDIFFERENT";
  const { song } = entry(songOf("a").id);
  const { answer } = youtube.holdAnswers();
  const edit = await edits.make("Like", [{ kind: "like", songs: [song], like: "like" }]);
  assert.deepEqual([likes.of(song), likes.saved(song), likes.isInEdit(song)], ["like", "none", true]);
  answer();
  await edits.finished(edit);
  assert.deepEqual([likes.of(song), likes.saved(song), likes.isInEdit(song)], ["like", "like", false]);
});

test("likes that were sent before an edit stopped stand in Liked Music, the last one first", async () => {
  const { youtube, playlists, make, songOf } = await setUp();
  const letters = [..."abc"];
  for (const letter of letters) songOf(letter).like = "INDIFFERENT";
  await playlists.open(LIKED_MUSIC);
  const likedIds = () => playlists.playlist(LIKED_MUSIC).value.playlist?.entries.map(({ song }) => song.videoId) ?? [];
  const [a, b, c] = letters.map((letter) => songOf(letter).id);
  const isNew = (id: string) => [a, b, c].includes(id);
  const before = likedIds().filter((id) => !isNew(id));
  const { call } = youtube;
  youtube.call = (name, sent) => {
    const isThird = JSON.stringify(sent).includes(`"${c}"`);
    return isThird ? Promise.reject(new Error("no answer")) : call(name, sent);
  };
  const songs = letters.map((letter) => entry(songOf(letter).id, { like: "none" }).song);
  assert.equal((await make({ kind: "like", songs, like: "like" })).state, "stopped");
  assert.deepEqual(likedIds(), [b, a, ...before]);
});

test("songs are liked together, and undo gives each the like it had", async () => {
  const { edits, make, songOf } = await setUp();
  songOf("a").like = "DISLIKE";
  songOf("b").like = "INDIFFERENT";
  const like = ({ a, b }: { a: "dislike" | "none"; b: "none" }) => [
    entry(songOf("a").id, { like: a }).song,
    entry(songOf("b").id, { like: b }).song,
  ];
  const edit = await make({ kind: "like", songs: like({ a: "dislike", b: "none" }), like: "like" });
  assert.deepEqual([songOf("a").like, songOf("b").like], ["LIKE", "LIKE"]);
  await edits.undo(edit);
  await edits.finished(edits.all.value[0] as Edit);
  assert.deepEqual([songOf("a").like, songOf("b").like], ["DISLIKE", "INDIFFERENT"]);
});

test("a lost sign-in stops the edits that wait, and they can be finished later", async () => {
  const { youtube, edits, insert, stopped, shown, real } = await setUp();
  youtube.isSignedIn = false;
  const first = await edits.make("First", [insert("A", "f")]);
  const second = await edits.make("Second", [insert("A", "g")]);
  await edits.finished(second);
  assert.deepEqual(
    edits.all.value.map(({ state, problem }) => [state, problem]),
    [
      ["stopped", "signed out"],
      ["stopped", "signed out"],
    ],
  );
  assert.deepEqual(stopped, ["signed out"]);
  assert.equal(shown("A"), "abcde");
  youtube.isSignedIn = true;
  for (const edit of [first, second]) {
    await edits.finish(edit);
    await edits.finished(edit);
  }
  assert.equal(real("A"), "abcdefg");
});

test("an edit of a playlist that is gone is refused, the ones after it go on", async () => {
  const { youtube, edits, insert, stopped, real } = await setUp();
  const { playlists } = youtube.music;
  playlists.splice(
    playlists.findIndex(({ id }) => id === "B"),
    1,
  );
  const lost = await edits.make("Lost", [insert("B", "f")]);
  const next = await edits.make("Next", [insert("A", "f")]);
  await edits.finished(next);
  assert.equal(edits.all.value.find(({ id }) => id === lost.id)?.state, "stopped");
  assert.deepEqual(stopped, ["refused"]);
  assert.equal(real("A"), "abcdef");
});

test("a playlist that goes while songs are added is asked for once", async () => {
  const { youtube, make, insert, editRequests } = await setUp();
  const { playlists } = youtube.music;
  const { call } = youtube;
  youtube.call = (name, sent) => {
    const index = playlists.findIndex(({ id }) => id === "B");
    if (JSON.stringify(sent).includes(EDIT) && index >= 0) playlists.splice(index, 1);
    return call(name, sent);
  };
  const edit = await make(insert("B", "fgh"));
  assert.deepEqual([edit.state, edit.problem, editRequests()], ["stopped", "refused", 1]);
});

test("a song that cannot be liked does not keep the others from it", async () => {
  const { youtube, make, songOf } = await setUp();
  const letters = [..."abc"];
  for (const letter of letters) songOf(letter).like = "INDIFFERENT";
  const { call } = youtube;
  youtube.call = async (name, sent) => {
    const isRefused = JSON.stringify(sent).includes(`"${songOf("b").id}"`);
    return isRefused ? JSON.stringify(refusalAnswer(400)) : call(name, sent);
  };
  const songs = letters.map((letter) => entry(songOf(letter).id).song);
  const edit = await make({ kind: "like", songs, like: "like" });
  assert.equal(edit.state, "done");
  assert.deepEqual(
    letters.map((letter) => songOf(letter).like),
    ["LIKE", "INDIFFERENT", "LIKE"],
  );
});

test("undo of likes leaves out the song that could not be liked", async () => {
  const { youtube, edits, leftOutCounts, make, songOf } = await setUp();
  const letters = [..."abc"];
  for (const letter of letters) songOf(letter).like = "INDIFFERENT";
  const { call } = youtube;
  youtube.call = async (name, sent) => {
    const isRefused = JSON.stringify(sent).includes(`"${songOf("b").id}"`);
    return isRefused ? JSON.stringify(refusalAnswer(400)) : call(name, sent);
  };
  const songs = letters.map((letter) => entry(songOf(letter).id, { like: "none" }).song);
  const edit = await make({ kind: "like", songs, like: "like" });
  await edits.undo(edit);
  await edits.finished(edits.all.value[0] as Edit);
  assert.deepEqual(
    letters.map((letter) => songOf(letter).like),
    ["INDIFFERENT", "INDIFFERENT", "INDIFFERENT"],
  );
  assert.deepEqual(leftOutCounts, [{ refused: 1, staying: 0, keptPlaylists: 0 }]);
});

test("an order YouTube Music does not answer is tried three times", async () => {
  const { youtube, make, arrange, editRequests } = await setUp();
  for (let count = 0; count < 5; count++) youtube.failNext(EDIT, "refuse");
  const edit = await make(arrange("A", "e", "A-a"));
  assert.deepEqual([edit.state, edit.problem, editRequests()], ["stopped", "unreachable", 3]);
});

test("changes are sent with a pause between them", async () => {
  const { youtube, make, remove, clock } = await setUp();
  const sentAt: number[] = [];
  const { call } = youtube;
  youtube.call = (name, sent) => {
    if (JSON.stringify(sent).includes(EDIT)) sentAt.push(clock.now());
    return call(name, sent);
  };
  const startedAt = clock.now();
  await make(remove("A", "a"), remove("B", "v"));
  assert.deepEqual(
    sentAt.map((at) => at - startedAt),
    [0, 350],
  );
});

test("an edit starts from the playlist as another device left it", async () => {
  const { youtube, make, remove, insert, songOf, real } = await setUp();
  const playlist = youtube.music.playlists.find(({ id }) => id === "A");
  playlist?.entries.push({ id: "added-elsewhere", song: songOf("f") });
  // The first step takes a while, so the copy of A from before the edit is older than the edit.
  youtube.staleReads = 1;
  await make(remove("B", "v"), insert("A", "fg"));
  assert.equal(real("A"), "abcdefg");
});

test("an edit that cannot be stored is not begun and leaves the screen", async () => {
  const { store, edits, insert, shown, editRequests } = await setUp();
  store.set = () => Promise.reject(new Error("the disk is full"));
  await assert.rejects(edits.make("Added", [insert("A", "f")]), /the disk is full/);
  assert.deepEqual([edits.all.value, shown("A"), editRequests()], [[], "abcde", 0]);
});

test("a tab is busy until its own edits are saved", async () => {
  const { youtube, edits, insert, openTab } = await setUp();
  const other = await openTab();
  const { answer } = youtube.holdAnswers();
  const edit = await edits.make("Added", [insert("A", "f")]);
  await other.edits.load();
  assert.deepEqual([edits.isBusy, other.edits.isBusy], [true, false]);
  answer();
  await edits.finished(edit);
  assert.equal(edits.isBusy, false);
});

test("an edit under way in another tab cannot be taken back", async () => {
  const { youtube, edits, insert, openTab, real } = await setUp();
  const other = await openTab();
  const { answer } = youtube.holdAnswers();
  const edit = await edits.make("Added", [insert("A", "f")]);
  await other.edits.load();
  const [seen] = other.edits.all.value;
  assert.equal(seen?.id, edit.id);
  assert.equal(await other.edits.undo(seen), false);
  assert.equal(other.edits.all.value.length, 1);
  answer();
  assert.equal((await edits.finished(edit)).state, "done");
  assert.equal(real("A"), "abcdef");
});

test("an edit goes on after its undo could not begin", async () => {
  const { youtube, edits, make, insert, real } = await setUp();
  youtube.isSignedIn = false;
  const edit = await make(insert("A", "f"));
  await edits.undo(edit);
  await edits.finished(edits.all.value[0] as Edit);
  assert.equal(edits.undoOf(edit)?.state, "stopped");
  youtube.isSignedIn = true;
  await edits.finish(edit);
  assert.equal((await edits.finished(edit)).state, "done");
  assert.equal(edits.undoOf(edit), undefined);
  assert.equal(real("A"), "abcdef");
});

test("an edit whose undo cannot be stored does not count as replaced", async () => {
  const { store, edits, make, insert, openTab, real } = await setUp();
  const addition = await make(insert("A", "f"));
  const { set } = store;
  store.set = async (records) => {
    if (JSON.stringify(records).includes(`"undoes":"${addition.id}"`)) throw new Error("no room left");
    await set.call(store, records);
  };
  await assert.rejects(edits.undo(addition, { isReplaced: true }), /no room left/);
  const next = await openTab();
  const seen = [edits, next.edits].map(({ all }) => all.value.map(({ state, isReplaced }) => [state, isReplaced]));
  assert.deepEqual(seen, [[["done", false]], [["done", false]]]);
  assert.equal(real("A"), "abcdef");
});

test("the history keeps the last 200 edits", async () => {
  const { store, edits, make, openTab, songOf } = await setUp();
  const { song } = entry(songOf("a").id);
  const isStored = async ({ id }: Edit) => {
    const [listKey, recordKey] = [`${accountKey}/edits`, `${accountKey}/edit/${id}`];
    const stored = await store.get([listKey, recordKey]);
    return { inList: JSON.stringify(stored[listKey]).includes(id), asRecord: recordKey in stored };
  };
  const first = await make({ kind: "like", songs: [song], like: "like" });
  assert.deepEqual(await isStored(first), { inList: true, asRecord: true });
  for (let count = 0; count < 200; count++) {
    await make({ kind: "like", songs: [song], like: count % 2 ? "like" : "none" });
  }
  const next = await openTab();
  const newest = edits.all.value.slice(0, 200).map(({ id }) => id);
  assert.deepEqual(new Set(next.edits.all.value.map(({ id }) => id)), new Set(newest));
  assert.deepEqual(await isStored(first), { inList: false, asRecord: false });
});

type Tab = { edits: Edits; close: () => void };

/** Closes the tab at its request to `path`, which YouTube Music carries out or never gets. Resolves once it is closed. */
async function closeAt(
  { youtube }: { youtube: PretendYouTube },
  { edits, close }: Tab,
  { path, isCarriedOut }: { path: string; isCarriedOut: boolean },
  begin: (edits: Edits) => Promise<unknown>,
) {
  const { promise: closed, resolve: reachPoint } = Promise.withResolvers<void>();
  const { call } = youtube;
  let isOpen = true;
  youtube.call = async (name, sent) => {
    const isPoint = isOpen && JSON.stringify(sent).includes(`"${path}"`);
    if (isOpen && !isPoint) return call(name, sent);
    isOpen = false;
    if (isPoint && isCarriedOut) await call(name, sent);
    reachPoint();
    return new Promise<never>(() => {});
  };
  await begin(edits);
  await closed;
  close();
  youtube.call = call;
}

/** Closes the first tab in the middle of an edit with these steps, and opens the next one. */
async function closeTabAt(up: Awaited<ReturnType<typeof setUp>>, path: string, isCarriedOut: boolean, steps: Step[]) {
  await closeAt(up, up, { path, isCarriedOut }, (edits) => edits.make("Interrupted", steps));
  const next = await up.openTab();
  const [edit] = next.edits.all.value;
  assert.ok(edit, "the edit is in the history");
  assert.deepEqual([edit.state, edit.problem], ["stopped", "closed"]);
  return { next, edit };
}

for (const isCarriedOut of [false, true]) {
  const point = isCarriedOut ? "after YouTube Music carried out" : "before it sent";
  test(`an undo whose tab closed ${point} the removal takes the added songs out in the next tab`, async () => {
    const up = await setUp();
    const { next, edit } = await closeTabAt(up, "ACTION_ADD_VIDEO", true, [up.insert("A", "fg")]);
    assert.equal(up.real("A"), "abcdefg");
    await closeAt(up, next, { path: "ACTION_REMOVE_VIDEO", isCarriedOut }, (edits) => edits.undo(edit));
    const { edits } = await up.openTab();
    await edits.undo(edit);
    await edits.finished(edits.all.value[0] as Edit);
    assert.deepEqual([edits.all.value.map(({ state }) => state), up.real("A")], [["done", "undone"], "abcde"]);
  });
}

for (const isCarriedOut of [false, true]) {
  const point = isCarriedOut ? "after YouTube Music carried it out" : "before it was sent";
  const settle = { finish: "finished", undo: "undone" } as const;
  for (const way of ["finish", "undo"] as const) {
    test(`a creation whose tab closed ${point} is ${settle[way]} without a second playlist`, async () => {
      const up = await setUp();
      const creation = { kind: "create", playlistId: "planned", title: "Fresh", privacy: "PRIVATE" } as const;
      const steps = [creation, up.insert("planned", "ab")];
      const { next, edit } = await closeTabAt(up, "/playlist/create", isCarriedOut, steps);
      await next.edits[way](edit);
      const last = await next.edits.finished(next.edits.all.value[0] as Edit);
      assert.equal(last.state, "done");
      const made = up.youtube.music.playlists.filter(({ title }) => title === "Fresh");
      const songs = made.map(({ entries }) => entries.map(({ song }) => song.id));
      assert.deepEqual(songs, way === "finish" ? [[up.songOf("a").id, up.songOf("b").id]] : []);
    });

    test(`a deletion whose tab closed ${point} is ${settle[way]} without a second playlist`, async () => {
      const up = await setUp();
      const deletion = { kind: "delete", playlistId: "A", onlyIfEmpty: false } as const;
      const { next, edit } = await closeTabAt(up, "/playlist/delete", isCarriedOut, [deletion]);
      await next.edits[way](edit);
      const last = await next.edits.finished(next.edits.all.value[0] as Edit);
      assert.equal(last.state, "done");
      const left = up.youtube.music.playlists.filter(({ title }) => title === "List A");
      const songs = left.map(({ entries }) => entries.map(({ song }) => song.id));
      assert.deepEqual(songs, way === "finish" ? [] : [[..."abcde"].map((letter) => up.songOf(letter).id)]);
    });
  }
}

test("undo of a removal whose tab closed brings the rows back although the playlist reads late", async () => {
  const up = await setUp();
  up.youtube.staleReads = 4;
  const { next, edit } = await closeTabAt(up, "ACTION_REMOVE_VIDEO", true, [up.remove("A", "bc")]);
  await next.edits.undo(edit);
  assert.equal((await next.edits.finished(next.edits.all.value[0] as Edit)).state, "done");
  assert.equal(up.real("A"), "abcde");
});

test("undo of a deletion whose tab closed brings the playlist back although the library reads late", async () => {
  const up = await setUp();
  const { youtube } = up;
  const isOfLibrary = (sent: unknown) => JSON.stringify(sent).includes("FEmusic_liked_playlists");
  const lateList = await youtube.call("request", { path: "/browse", body: { browseId: "FEmusic_liked_playlists" } });
  const deletion = { kind: "delete", playlistId: "A", onlyIfEmpty: false } as const;
  const { next, edit } = await closeTabAt(up, "/playlist/delete", true, [deletion]);
  const { call } = youtube;
  let lateReadings = 3;
  youtube.call = async (name, sent) => {
    if (!isOfLibrary(sent) || lateReadings-- <= 0) return call(name, sent);
    return lateList as Awaited<ReturnType<typeof call<typeof name>>>;
  };
  await next.edits.undo(edit);
  assert.equal((await next.edits.finished(next.edits.all.value[0] as Edit)).state, "done");
  const restored = youtube.music.playlists.filter(({ title }) => title === "List A");
  assert.deepEqual(
    restored.map(({ entries }) => entries.map(({ song }) => song)),
    [[..."abcde"].map(up.songOf)],
  );
});

test("a removal whose answer is lost ends well although the playlist reads late", async () => {
  const { youtube, make, remove, real, editRequests } = await setUp();
  youtube.failNext(EDIT, "lose answer");
  youtube.staleReads = 2;
  const edit = await make(remove("A", "bc"));
  assert.deepEqual([edit.state, real("A"), editRequests()], ["done", "ade", 1]);
});

/** Three songs that all have this like, and their likes on YouTube Music. */
async function withLikes(up: Awaited<ReturnType<typeof setUp>>, like: "like" | "none") {
  const letters = [..."abc"];
  for (const letter of letters) up.songOf(letter).like = like === "like" ? "LIKE" : "INDIFFERENT";
  await up.playlists.open(LIKED_MUSIC);
  return {
    songs: letters.map((letter) => entry(up.songOf(letter).id, { like }).song),
    saved: () => letters.map((letter) => up.songOf(letter).like),
  };
}

test("undo of taken-back likes gives them again after a reload", async () => {
  const up = await setUp();
  const { songs, saved } = await withLikes(up, "like");
  const edit = await up.make({ kind: "like", songs, like: "none" });
  assert.deepEqual(saved(), ["INDIFFERENT", "INDIFFERENT", "INDIFFERENT"]);
  up.close();
  const { edits, playlists } = await up.openTab();
  await playlists.open(LIKED_MUSIC);
  await edits.undo(edit);
  await edits.finished(edits.all.value[0] as Edit);
  assert.deepEqual(saved(), ["LIKE", "LIKE", "LIKE"]);
});

test("undo of likes whose tab closed at the last song takes all of them back", async () => {
  const up = await setUp();
  const { songs, saved } = await withLikes(up, "none");
  const { next, edit } = await closeTabAt(up, up.songOf("c").id, true, [{ kind: "like", songs, like: "like" }]);
  assert.deepEqual(saved(), ["LIKE", "LIKE", "LIKE"]);
  await next.playlists.open(LIKED_MUSIC);
  await next.edits.undo(edit);
  await next.edits.finished(next.edits.all.value[0] as Edit);
  assert.deepEqual(saved(), ["INDIFFERENT", "INDIFFERENT", "INDIFFERENT"]);
});

test("a creation whose answer never arrives makes one playlist", async () => {
  const { youtube, make } = await setUp();
  youtube.failNext("/playlist/create", "lose answer");
  const edit = await make({ kind: "create", playlistId: "planned", title: "Fresh", privacy: "PRIVATE" });
  assert.equal(edit.state, "done");
  assert.equal(youtube.music.playlists.filter(({ title }) => title === "Fresh").length, 1);
});

/** The edit whose tab closes after each of its requests. */
const interrupted = (up: Awaited<ReturnType<typeof setUp>>): Step[] => [
  up.insert("B", "bd", "B-w"),
  up.remove("A", "bd", "B"),
];
const REQUESTS_OF_THE_MOVE = 3;

for (let count = 0; count <= REQUESTS_OF_THE_MOVE; count++) {
  for (const way of ["finish", "undo"] as const) {
    test(`a move whose tab closed after ${count} changes loses no song, and the next tab can ${way} it`, async () => {
      const up = await setUp();
      const { youtube, edits, openTab, real } = up;
      const { promise: closed, resolve: reachPoint } = Promise.withResolvers<void>();
      const { call } = youtube;
      let left = count;
      // From the closing on, nothing the first tab asks for is sent or answered.
      let isOpen = true;
      const never = new Promise<never>(() => {});
      youtube.call = async (name, send) => {
        const isEdit = name === "request" && (send as { path: string }).path === EDIT;
        if (!isOpen) return never;
        if (isEdit && left === 0) {
          isOpen = false;
          reachPoint();
          return never;
        }
        const answer = await call(name, send);
        if (isEdit && --left === 0 && count === REQUESTS_OF_THE_MOVE) {
          isOpen = false;
          reachPoint();
          return never;
        }
        return answer;
      };
      await edits.make("Moved", interrupted(up));
      await closed;
      up.close();
      const both = `${real("A")}${real("B")}`;
      for (const letter of "abcdevwxyz") assert.ok(both.includes(letter), `${letter} is in ${both}`);

      youtube.call = call;
      const next = await openTab();
      const [edit] = next.edits.all.value;
      assert.ok(edit, "the edit is in the history");
      assert.deepEqual([edit.state, edit.problem], ["stopped", "closed"]);
      await next.edits[way](edit);
      await next.edits.finished(next.edits.all.value[0] as Edit);
      assert.deepEqual([real("A"), real("B")], way === "finish" ? ["ace", "vbdwxyz"] : ["abcde", "vwxyz"]);
      assert.deepEqual([next.shown("A"), next.shown("B")], [real("A"), real("B")]);
    });
  }
}

test("an edit of a tab that is still open is not taken for an interrupted one", async () => {
  const { youtube, edits, insert, openTab, real } = await setUp();
  const { answer } = youtube.holdAnswers();
  const edit = await edits.make("Added", [insert("A", "f")]);
  const opening = openTab();
  answer();
  const other = await opening;
  const seen = other.edits.all.value.find(({ id }) => id === edit.id);
  assert.equal(seen?.state, "running");
  await edits.finished(edit);
  assert.equal(real("A"), "abcdef");
});

test("two tabs edit one playlist in turn", async () => {
  const { edits, insert, openTab, real } = await setUp();
  const other = await openTab();
  const [first, second] = await Promise.all([
    edits.make("First", [insert("A", "fg")]),
    other.edits.make("Second", [insert("A", "gh")]),
  ]);
  await Promise.all([edits.finished(first), other.edits.finished(second)]);
  assert.deepEqual([...(real("A") ?? "")].toSorted().join(""), "abcdefgh");
  await edits.load();
  assert.deepEqual(new Set(edits.all.value.map(({ label }) => label)), new Set(["First", "Second"]));
});

const newest = ({ all }: Edits): Edit => {
  const [edit] = all.value;
  assert.ok(edit, "there is an edit");
  return edit;
};

test("a removal that one tab took back is not taken back again by another tab", async () => {
  const { edits, make, remove, openTab, real } = await setUp();
  const removal = await make(remove("A", "b"));
  const other = await openTab();
  await other.edits.undo(removal);
  await other.edits.finished(newest(other.edits));
  await edits.undo(removal);
  assert.equal(real("A"), "abcde");
  assert.deepEqual(
    edits.all.value.map(({ state }) => state),
    ["done", "undone"],
  );
});

test("an undo whose tab closed after it stored the edit as undone counts as done", async () => {
  const { store, edits, make, insert, close, openTab, real } = await setUp();
  const addition = await make(insert("A", "f"));
  const { promise: closed, resolve: reachPoint } = Promise.withResolvers<void>();
  const { set } = store;
  store.set = async (records) => {
    await set.call(store, records);
    if (!JSON.stringify(records).includes('"state":"undone"')) return;
    store.set = () => {
      reachPoint();
      return new Promise<never>(() => {});
    };
  };
  await edits.undo(addition);
  await closed;
  close();
  store.set = set;
  const next = await openTab();
  assert.equal(real("A"), "abcde");
  assert.deepEqual(
    next.edits.all.value.map(({ state, problem }) => [state, problem]),
    [
      ["done", null],
      ["undone", null],
    ],
  );
});

test("an edit whose undo is under way stays so when the edits are read again", async () => {
  const { youtube, make, remove, close, openTab } = await setUp();
  const removal = await make(remove("A", "b"));
  close();
  const { edits } = await openTab();
  const { answer } = youtube.holdAnswers();
  await edits.undo(removal);
  await edits.load();
  answer();
  await edits.finished(newest(edits));
  assert.equal(edits.all.value.find(({ id }) => id === removal.id)?.state, "undone");
});

test("a row that returned under another id is still found when the edits are read again", async () => {
  const { make, insert, close, openTab, real } = await setUp();
  const addition = await make(insert("A", "f"));
  close();
  const { edits, rows, make: makeNext } = await openTab();
  const removal = await makeNext({ kind: "remove", playlistId: "A", entries: rows("A").slice(-1), onlyIfIn: null });
  await edits.undo(removal);
  await edits.finished(newest(edits));
  await edits.load();
  await edits.undo(addition);
  await edits.finished(newest(edits));
  assert.equal(real("A"), "abcde");
});

test("a tab learns when the edit of another tab is done", async () => {
  const { youtube, edits, insert, openTab } = await setUp();
  const other = await openTab();
  const { answer } = youtube.holdAnswers();
  const edit = await edits.make("Added", [insert("A", "f")]);
  await other.edits.load();
  assert.equal(newest(other.edits).state, "running");
  answer();
  await edits.finished(edit);
  await youtube.settled();
  assert.equal(newest(other.edits).state, "done");
});

test("everyone who waits for the end of an edit hears of it", async () => {
  const { edits, insert } = await setUp();
  const edit = await edits.make("Added", [insert("A", "f")]);
  const ended = await Promise.all([edits.finished(edit), edits.finished(edit)]);
  assert.deepEqual(
    ended.map(({ state }) => state),
    ["done", "done"],
  );
});

for (const way of ["undo", "finish"] as const) {
  test(`a stopped edit stays as it was when the browser cannot store its ${way}`, async () => {
    const { youtube, edits, store, make, remove, real } = await setUp();
    youtube.isSignedIn = false;
    const edit = await make(remove("A", "b"));
    youtube.isSignedIn = true;
    store.set = async () => {
      throw new Error("the storage is full");
    };
    await assert.rejects(edits[way](edit), /the storage is full/);
    assert.deepEqual([newest(edits).state, newest(edits).problem, edits.isBusy], ["stopped", "signed out", false]);
    assert.equal(real("A"), "abcde");
  });
}
