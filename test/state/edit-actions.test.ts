import assert from "node:assert/strict";
import { test } from "node:test";
import { Edits } from "../../src/library/edits.ts";
import { Likes } from "../../src/library/likes.ts";
import { Playlists } from "../../src/library/playlists.ts";
import { YouTubeMusic } from "../../src/library/youtube-music.ts";
import { canDismiss, EditActions } from "../../src/state/edit-actions.ts";
import { RightSide } from "../../src/state/right-side.ts";
import { ScreenMessages } from "../../src/state/screen-messages.ts";
import { texts } from "../../src/texts/texts.ts";
import type { Song } from "../../src/youtube/types.ts";
import { MemoryStore } from "../memory-store.ts";
import { PretendYouTube } from "../pretend/pretend-youtube.ts";
import { BrowserLocks } from "../pretend/tab-locks.ts";

/** Two own playlists, A with the first five songs and B with the next three; A is the open list. */
async function setUp() {
  const youtube = new PretendYouTube();
  const { songs, playlists: demo } = youtube.music;
  const make = (id: string, from: number, to: number) => {
    const entries = songs.slice(from, to).map((song) => ({ id: `${id}-${song.id}`, song }));
    demo.splice(1, 0, { id, title: `List ${id}`, owner: null, privacy: "PRIVATE", entries });
  };
  make("A", 0, 5);
  make("B", 5, 8);
  const music = new YouTubeMusic(youtube);
  const store = new MemoryStore();
  const browser = new BrowserLocks();
  let nowMs = 0;
  const clock = {
    now: () => nowMs,
    wait: async (ms: number) => {
      nowMs += ms;
    },
  };
  const openTab = () => {
    const playlists = new Playlists(music, store, "account");
    const likes = new Likes(music, playlists);
    const { locks } = browser.openTab();
    const edits = new Edits({
      ...{ youtube: music, playlists, likes, store, accountKey: "account", clock, locks },
      askAccount: async () => (youtube.isSignedIn ? "account" : null),
      onStop: () => {},
      onLeftOut: () => {},
    });
    return { playlists, likes, edits };
  };
  const { playlists, likes, edits } = openTab();
  const messages = new ScreenMessages();
  const right = new RightSide();
  const lists = { isOpen: ({ id }: { id: string }) => id === "A" };
  const editing = new EditActions({
    ...{ edits, playlists, lists, right, messages },
    likeOf: (song) => likes.of(song),
    shuffled: ([first, ...others]) => (first ? [...others, first] : []),
  });
  await Promise.all([playlists.open("A"), playlists.open("B")]);
  const rows = (id: string) => playlists.playlist(id).value.playlist?.entries ?? [];
  const real = (id: string) => demo.find((each) => each.id === id)?.entries.map(({ song }) => songs.indexOf(song));
  const settled = () => Promise.all(edits.all.value.map((edit) => edits.finished(edit)));
  const press = async (label: string) => {
    const button = messages.current.value?.buttons.find((each) => each.label === label);
    assert.ok(button, `the message has the button "${label}"`);
    button.run();
    await youtube.settled();
    await settled();
  };
  const said = () => messages.current.value;
  return { youtube, store, openTab, edits, editing, right, rows, real, settled, press, said };
}

test("adding counts the songs that are there already, and offers undo and a look", async () => {
  const { editing, rows, real, settled, press, said, right } = await setUp();
  await editing.add(
    [...rows("A").slice(0, 2), ...rows("B")].map(({ song }) => song),
    "B",
  );
  assert.equal(said()?.text, "Added 2 songs to List B, 3 already there");
  assert.deepEqual(
    said()?.buttons.map(({ label }) => label),
    ["Undo", "Show"],
  );
  await settled();
  assert.deepEqual(real("B"), [5, 6, 7, 0, 1]);
  await press("Show");
  assert.equal(right.isOpen({ kind: "playlist", id: "B" }), true);
});

for (const [where, row, order] of [
  ["a row in the middle", 1, [0, 1, 5, 6, 2, 3, 4]],
  ["the last row", 4, [0, 1, 2, 3, 4, 5, 6]],
] as const) {
  test(`songs added after ${where} follow it in their order`, async () => {
    const { editing, rows, real, settled } = await setUp();
    const songs = rows("B").slice(0, 2);
    await editing.addAfter(
      songs.map(({ song }) => song),
      "A",
      rows("A")[row]?.entryId ?? "no such row",
    );
    await settled();
    assert.deepEqual(real("A"), order);
  });
}

test("a song added after one that is not saved yet follows it", async () => {
  const { editing, rows, real, settled } = await setUp();
  const [first, second] = rows("B").map(({ song }) => song);
  assert.ok(first && second, "list B has two songs");
  await editing.addAfter([first], "A", rows("A")[0]?.entryId ?? "no such row");
  const unsavedId = rows("A")[1]?.entryId ?? "no such row";
  await editing.addAfter([second], "A", unsavedId);
  await settled();
  assert.deepEqual(real("A"), [0, 5, 6, 1, 2, 3, 4]);
});

test("the message's look at a playlist asks it to scroll to the added songs", async () => {
  const { editing, rows, press } = await setUp();
  const [song] = rows("A").map((row) => row.song);
  assert.ok(song, "list A has a song");
  await editing.add([song], "B");
  await press("Show");
  assert.equal(editing.scrollsToPlaced.value, "B");
  assert.deepEqual(editing.placed.value, { playlistId: "B", videoIds: new Set([song.videoId]) });
});

for (const [place, order] of [
  [0, [1, 2, 0, 3, 4]],
  [4, [0, 3, 1, 2, 4]],
  [5, [0, 3, 4, 1, 2]],
] as const) {
  test(`two rows dropped at place ${place} of their own playlist go there`, async () => {
    const { editing, rows, real, settled } = await setUp();
    const entries = rows("A").slice(1, 3);
    const dropped = { songs: entries.map(({ song }) => song), from: { playlistId: "A", entries } };
    await editing.drop(dropped, "A", place, false);
    await settled();
    assert.deepEqual(real("A"), order);
  });
}

test("rows dropped with Shift on their own playlist go to its end", async () => {
  const { editing, rows, real, settled } = await setUp();
  const entries = rows("A").slice(1, 3);
  const dropped = { songs: entries.map(({ song }) => song), from: { playlistId: "A", entries } };
  await editing.drop(dropped, "A", null, true);
  await settled();
  assert.deepEqual(real("A"), [0, 3, 4, 1, 2]);
});

test("rows dropped where they stand make no edit", async () => {
  const { edits, editing, rows } = await setUp();
  const entries = rows("A").slice(1, 3);
  const dropped = { songs: entries.map(({ song }) => song), from: { playlistId: "A", entries } };
  await editing.drop(dropped, "A", 2, false);
  assert.equal(edits.all.value.length, 0);
});

for (const [isMoving, left] of [
  [false, [0, 1, 2, 3, 4]],
  [true, [1, 2, 3, 4]],
] as const) {
  test(`a row dropped on another playlist with isMoving ${isMoving} leaves the songs ${left}`, async () => {
    const { editing, rows, real, settled } = await setUp();
    const entries = rows("A").slice(0, 1);
    const dropped = { songs: entries.map(({ song }) => song), from: { playlistId: "A", entries } };
    await editing.drop(dropped, "B", 1, isMoving);
    await settled();
    assert.deepEqual([real("A"), real("B")], [left, [5, 0, 6, 7]]);
  });
}

test("the songs of an album go to the place of the drop, also when the rows change while they are read", async () => {
  const { editing, rows, real, settled } = await setUp();
  const reading = Promise.withResolvers<Song[]>();
  const drop = editing.drop({ songs: reading.promise, from: null }, "A", 2, false);
  await editing.remove({ playlistId: "A", entries: rows("A").slice(0, 1) });
  reading.resolve(rows("B").map(({ song }) => song));
  await drop;
  await settled();
  assert.deepEqual(real("A"), [1, 5, 6, 7, 2, 3, 4]);
});

for (const [edge, order] of [
  ["top", [2, 4, 0, 1, 3]],
  ["end", [0, 1, 3, 2, 4]],
] as const) {
  test(`rows moved to the ${edge} keep their order`, async () => {
    const { editing, rows, real, settled } = await setUp();
    const entries = [2, 4].flatMap((index) => rows("A")[index] ?? []);
    await editing.moveToEdge({ playlistId: "A", entries }, edge);
    await settled();
    assert.deepEqual(real("A"), order);
  });
}

test("songs moved to a new playlist leave their own, and one undo takes both back", async () => {
  const { youtube, editing, rows, real, settled, press } = await setUp();
  const entries = rows("A").slice(1, 3);
  const songs = entries.map(({ song }) => song);
  const id = await editing.create("Fresh", songs, { playlistId: "A", entries });
  await settled();
  assert.ok(id, "the playlist was made");
  assert.deepEqual(
    [real("A"), real(id)],
    [
      [0, 3, 4],
      [1, 2],
    ],
  );
  await press("Undo");
  assert.deepEqual(real("A"), [0, 1, 2, 3, 4]);
  assert.equal(
    youtube.music.playlists.some(({ title }) => title === "Fresh"),
    false,
  );
});

test("songs that cannot be played make no new playlist", async () => {
  const { edits, editing, rows, said } = await setUp();
  const [row] = rows("A");
  assert.ok(row, "list A has a row");
  const song = { ...row.song, isAvailable: false };
  const id = await editing.create("Fresh", [song], { playlistId: "A", entries: [{ ...row, song }] });
  assert.deepEqual([id, edits.all.value.length], [null, 0]);
  assert.equal(said()?.text, texts.nothingToAdd);
});

test("the name of a new playlist is cut to the length YouTube Music allows", async () => {
  const { youtube, editing, settled } = await setUp();
  await editing.create("x".repeat(200));
  await settled();
  const titles = youtube.music.playlists.map(({ title }) => title);
  assert.equal(titles.includes("x".repeat(150)), true);
});

test("a song that is there already can still be moved from the message", async () => {
  const { editing, rows, real, settled, press } = await setUp();
  const entries = rows("A").slice(0, 1);
  const songs = entries.map(({ song }) => song);
  await editing.add(songs, "B");
  await settled();
  await editing.add(songs, "B", null, { playlistId: "A", entries });
  await press("Move instead");
  assert.deepEqual(
    [real("A"), real("B")],
    [
      [1, 2, 3, 4],
      [5, 6, 7, 0],
    ],
  );
});

test("the message tells songs that are there apart from those that cannot be played", async () => {
  const { editing, rows, said } = await setUp();
  const [first, second, third] = rows("B").map(({ song }) => song);
  const [present] = rows("A").map(({ song }) => song);
  assert.ok(first && second && third && present, "both lists have songs");
  await editing.add([first, first, { ...second, isAvailable: false }, { ...third, isAvailable: false }, present], "A");
  assert.equal(said()?.text, "Added 1 song to List A, 1 already there, 2 not available");
});

test("an album that is dropped says that it is read, and then that it cannot be", async () => {
  const { edits, editing, said } = await setUp();
  const reading = Promise.withResolvers<Song[]>();
  const drop = editing.drop({ songs: reading.promise, from: null }, "A", null, false);
  assert.equal(said()?.text, texts.readingSongs);
  reading.resolve([]);
  await drop;
  assert.equal(said()?.text, texts.noSongsToAdd);
  assert.equal(edits.all.value.length, 0);
});

test("a song can be moved instead while its addition is still being put to its place", async () => {
  const { youtube, editing, rows, real, press } = await setUp();
  const entries = rows("A").slice(0, 1);
  const placing = Promise.withResolvers<void>();
  const answering = Promise.withResolvers<void>();
  const { call } = youtube;
  youtube.call = async (name, send) => {
    if (JSON.stringify(send).includes("ACTION_MOVE_VIDEO_BEFORE")) {
      placing.resolve();
      await answering.promise;
    }
    return call(name, send);
  };
  await editing.add(
    entries.map(({ song }) => song),
    "B",
    rows("B")[0]?.entryId,
    { playlistId: "A", entries },
  );
  await placing.promise;
  const pressed = press("Move instead");
  answering.resolve();
  await pressed;
  assert.deepEqual(
    [real("A"), real("B")],
    [
      [1, 2, 3, 4],
      [0, 5, 6, 7],
    ],
  );
});

test("songs that are all there make no edit", async () => {
  const { edits, editing, rows, said } = await setUp();
  await editing.add(
    rows("A").map(({ song }) => song),
    "A",
  );
  assert.equal(said()?.text, "Already in List A");
  assert.equal(edits.all.value.length, 0);
});

test("dragged rows are added, and the message moves them instead", async () => {
  const { editing, rows, real, settled, press } = await setUp();
  const entries = rows("A").slice(1, 3);
  await editing.add(
    entries.map(({ song }) => song),
    "B",
    rows("B")[1]?.entryId,
    { playlistId: "A", entries },
  );
  await settled();
  assert.deepEqual(
    [real("A"), real("B")],
    [
      [0, 1, 2, 3, 4],
      [5, 1, 2, 6, 7],
    ],
  );
  await press("Move instead");
  assert.deepEqual(
    [real("A"), real("B")],
    [
      [0, 3, 4],
      [5, 1, 2, 6, 7],
    ],
  );
  assert.deepEqual(
    editing.history.value.map(({ edit, state }) => [edit.label, state]),
    [["Moved 2 songs from List A to List B", "saved"]],
  );
});

test("a moved song that is there already only leaves the first playlist", async () => {
  const { editing, rows, real, settled } = await setUp();
  await editing.add(
    rows("A")
      .slice(0, 1)
      .map(({ song }) => song),
    "B",
  );
  await editing.move({ playlistId: "A", entries: rows("A").slice(0, 2) }, "B");
  await settled();
  assert.deepEqual(
    [real("A"), real("B")],
    [
      [2, 3, 4],
      [5, 6, 7, 0, 1],
    ],
  );
});

const wholeOrders: [name: string, change: (editing: EditActions) => Promise<unknown>, said: string, order: number[]][] =
  [
    ["a reversed playlist", (editing) => editing.reverse("A"), "Reversed List A", [4, 3, 2, 1, 0]],
    ["a shuffled playlist", (editing) => editing.shuffle("A"), "Shuffled the order of List A", [1, 2, 3, 4, 0]],
  ];
for (const [name, change, text, order] of wholeOrders) {
  test(`${name} has its order on YouTube Music, and undo brings the old one back`, async () => {
    const { editing, real, settled, press, said } = await setUp();
    await change(editing);
    assert.equal(said()?.text, text);
    await settled();
    assert.deepEqual(real("A"), order);
    await press("Undo");
    assert.deepEqual(real("A"), [0, 1, 2, 3, 4]);
  });
}

test("duplicates leave several playlists at once, and undo brings each back to its place", async () => {
  const { youtube, editing, rows, real, settled, press, said } = await setUp();
  /** Adds the first song of a playlist once more at its end, and gives that row. */
  const repeatFirst = (id: string) => {
    const entries = youtube.music.playlists.find((each) => each.id === id)?.entries;
    const [[made], [row]] = [entries ?? [], rows(id)];
    assert.ok(entries && made && row, `${id} has a song`);
    entries.push({ id: `${id}-again`, song: made.song });
    return { playlistId: id, entries: [{ ...row, entryId: `${id}-again` }] };
  };
  await editing.removeCopies([repeatFirst("A"), repeatFirst("B")]);
  assert.equal(said()?.text, "Removed 2 duplicates from 2 playlists");
  await settled();
  assert.deepEqual(
    [real("A"), real("B")],
    [
      [0, 1, 2, 3, 4],
      [5, 6, 7],
    ],
  );
  await press("Undo");
  assert.deepEqual(
    [real("A"), real("B")],
    [
      [0, 1, 2, 3, 4, 0],
      [5, 6, 7, 5],
    ],
  );
});

const headChanges: [name: string, change: (editing: EditActions) => Promise<void>, said: string, head: string[]][] = [
  ["a new name", (editing) => editing.rename("A", "Rain"), "Renamed List A to Rain", ["Rain", "PRIVATE"]],
  ["a new privacy", (editing) => editing.setPrivacy("A", "PUBLIC"), "Made List A public", ["List A", "PUBLIC"]],
];
for (const [name, change, text, head] of headChanges) {
  test(`${name} reaches YouTube Music, and undo brings the old one back`, async () => {
    const { youtube, editing, settled, press, said } = await setUp();
    const headOfA = () => {
      const playlist = youtube.music.playlists.find(({ id }) => id === "A");
      return [playlist?.title, playlist?.privacy];
    };
    await change(editing);
    assert.equal(said()?.text, text);
    await settled();
    assert.deepEqual(headOfA(), head);
    await press("Undo");
    assert.deepEqual(headOfA(), ["List A", "PRIVATE"]);
  });
}

test("the name and the privacy a playlist has already make no edit", async () => {
  const { editing } = await setUp();
  await editing.rename("A", "List A");
  await editing.setPrivacy("A", "PRIVATE");
  assert.deepEqual(editing.history.value, []);
});

test("a change the browser cannot store is not made, and a message says so", async () => {
  const { store, editing, rows, said } = await setUp();
  store.set = () => Promise.reject(new Error("the disk is full"));
  await editing.remove({ playlistId: "A", entries: rows("A").slice(0, 1) });
  assert.equal(said()?.text, "The browser could not store the change, so it was not made.");
  assert.equal(rows("A").length, 5);
});

test("a song is not moved instead when the browser cannot store that, and a message says so", async () => {
  const { store, editing, rows, real, settled, press, said } = await setUp();
  const [first] = rows("A");
  assert.ok(first, "List A has a song");
  await editing.add([first.song], "B", null, { playlistId: "A", entries: [first] });
  await settled();
  store.set = () => Promise.reject(new Error("the disk is full"));
  await press("Move instead");
  assert.equal(said()?.text, "The browser could not store the change, so it was not made.");
  assert.deepEqual([real("A")?.length, real("B")], [5, [5, 6, 7, 0]]);
});

test("Undo pressed twice brings a removed song back once", async () => {
  const { youtube, editing, rows, real, settled, said } = await setUp();
  await editing.remove({ playlistId: "A", entries: rows("A").slice(1, 2) });
  await settled();
  const undo = said()?.buttons.find(({ label }) => label === "Undo");
  assert.ok(undo, "the message has the button");
  undo.run();
  undo.run();
  await youtube.settled();
  await settled();
  assert.deepEqual(real("A"), [0, 1, 2, 3, 4]);
});

test("an edit another tab finishes at the moment is not undone, and a message says so", async () => {
  const { youtube, openTab, editing, rows, real, settled, said } = await setUp();
  youtube.isSignedIn = false;
  await editing.remove({ playlistId: "A", entries: rows("A").slice(1, 2) });
  await settled();
  youtube.isSignedIn = true;
  const [removal] = editing.history.value;
  assert.ok(removal, "the removal stands in the history");
  const other = openTab();
  await other.edits.load();
  const { answer } = youtube.holdAnswers();
  await other.edits.finish(removal.edit);
  await editing.undo(removal.edit);
  assert.match(said()?.text ?? "", /^Another tab is saving this change/);
  answer();
  assert.equal((await other.edits.finished(removal.edit)).state, "done");
  assert.deepEqual(real("A"), [0, 2, 3, 4]);
});

test("a saved sorting gives the playlist the order of the rows", async () => {
  const { editing, rows, real, settled, said } = await setUp();
  const ids = rows("A").map(({ entryId }) => entryId);
  const order = [3, 0, 4, 1, 2].map((index) => ids[index] as string);
  assert.equal(await editing.saveSorting("A", order, { column: "year", isDescending: true }), true);
  assert.equal(said()?.text, "Saved List A sorted by year, descending");
  await settled();
  assert.deepEqual(real("A"), [3, 0, 4, 1, 2]);
});

test("a sorting the playlist has already makes no change", async () => {
  const { editing, rows, said } = await setUp();
  const order = rows("A").map(({ entryId }) => entryId);
  assert.equal(await editing.saveSorting("A", order, { column: "title", isDescending: false }), true);
  assert.equal(said()?.text, "List A has this order already");
  assert.deepEqual(editing.history.value, []);
});

test("an edit can still be finished after its undo could not begin", async () => {
  const { youtube, editing, rows, real, settled } = await setUp();
  const actionsOf = () => editing.history.value.map(({ canUndo, canFinish }) => ({ canUndo, canFinish }));
  youtube.isSignedIn = false;
  await editing.remove({ playlistId: "A", entries: rows("A").slice(0, 1) });
  await settled();
  const [removal] = editing.history.value;
  assert.ok(removal, "the removal stands in the history");
  await editing.undo(removal.edit);
  await settled();
  assert.deepEqual(actionsOf(), [{ canUndo: true, canFinish: true }]);
  youtube.isSignedIn = true;
  await editing.finish(removal.edit);
  await settled();
  assert.deepEqual(real("A"), [1, 2, 3, 4]);
  assert.deepEqual(actionsOf(), [{ canUndo: true, canFinish: false }]);
});

test("a dismissed edit that YouTube Music refused stays in the history and no longer waits for the user", async () => {
  const { youtube, editing, rows, settled } = await setUp();
  const [removed] = rows("A");
  assert.ok(removed, "List A has a song");
  const { playlists } = youtube.music;
  playlists.splice(
    playlists.findIndex(({ id }) => id === "A"),
    1,
  );
  await editing.remove({ playlistId: "A", entries: [removed] });
  await settled();
  const [refused] = editing.history.value;
  assert.ok(refused, "the removal stands in the history");
  assert.deepEqual([refused.problem, canDismiss(refused), editing.stoppedCount.value], ["refused", true, 1]);
  await editing.dismiss(refused.edit);
  const after = editing.history.value.map((row) => [row.state, canDismiss(row)]);
  assert.deepEqual([after, editing.stoppedCount.value], [[["stopped", false]], 0]);
});

test("the history shows an undone edit once, and one that stopped until the user decides", async () => {
  const { youtube, editing, rows, real, settled } = await setUp();
  await editing.remove({ playlistId: "A", entries: rows("A").slice(0, 1) });
  await settled();
  const states = () => editing.history.value.map(({ state, problem }) => [state, problem]);
  const [removal] = editing.history.value;
  assert.ok(removal, "the removal stands in the history");
  youtube.isSignedIn = false;
  await editing.undo(removal.edit);
  await settled();
  assert.deepEqual(states(), [["stopped", "signed out"]]);
  assert.equal(editing.stoppedCount.value, 1);
  youtube.isSignedIn = true;
  await editing.undo(removal.edit);
  await settled();
  assert.deepEqual(states(), [["undone", null]]);
  assert.deepEqual(real("A"), [0, 1, 2, 3, 4]);
});
