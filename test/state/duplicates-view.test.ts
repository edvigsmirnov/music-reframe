import assert from "node:assert/strict";
import { test } from "node:test";
import { Albums } from "../../src/library/albums.ts";
import { Playlists } from "../../src/library/playlists.ts";
import { YouTubeMusic } from "../../src/library/youtube-music.ts";
import { ACROSS_ALL, INSIDE_EACH } from "../../src/rules/places.ts";
import { DuplicatesView } from "../../src/state/duplicates-view.ts";
import type { OwnRows } from "../../src/state/edit-actions.ts";
import { MemoryStore } from "../memory-store.ts";
import type { DemoSong } from "../pretend/music.ts";
import { PretendYouTube } from "../pretend/pretend-youtube.ts";

const HOUR_MS = 3_600_000;

/**
 * Two own playlists and one of somebody else. A song stands on a single and on an album: A has both, the single first,
 * and one other song twice; B and the playlist of the other person have the album version.
 */
async function setUp(id: string, isLost: (browseId: unknown) => boolean = () => false) {
  const youtube = new PretendYouTube();
  const { music } = youtube;
  const album = music.albums.find(({ type, songs }) => type === "Album" && songs.length > 5);
  const single = music.albums.find(({ type }) => type === "Single");
  const [onAlbum, other] = album?.songs ?? [];
  const [onSingle] = single?.songs ?? [];
  assert.ok(onAlbum && other && onSingle, "the made-up music has an album and a single");
  Object.assign(onAlbum, { title: "Creep", isAvailable: true });
  Object.assign(onSingle, { title: "Creep", isAvailable: true, artists: onAlbum.artists });
  Object.assign(other, { title: "Lucky", isAvailable: true });
  const make = (playlistId: string, owner: string | null, songs: DemoSong[]) => ({
    ...{ id: playlistId, title: `List ${playlistId}`, owner, privacy: "PRIVATE" as const },
    entries: songs.map((song, index) => ({ id: `${playlistId}-${index + 1}`, song })),
  });
  music.playlists = [
    make("A", null, [onSingle, other, onAlbum, other]),
    make("B", null, [onAlbum]),
    make("C", "Anna", [onAlbum, onAlbum]),
  ];
  const api = new YouTubeMusic(youtube);
  const store = new MemoryStore();
  let nowMs = HOUR_MS;
  const pass = (ms: number) => {
    nowMs += ms;
  };
  const playlists = new Playlists(api, store, "account", () => nowMs);
  const albums = new Albums(api, store, "account");
  const view = new DuplicatesView({ kind: "duplicates", id }, { playlists, albums });
  const { call } = youtube;
  youtube.call = async (name, sent) => {
    const { body } = (sent ?? {}) as { body?: { browseId?: unknown } };
    return isLost(body?.browseId) ? lostConnection() : call(name, sent);
  };
  await view.open();
  const compare = async () => {
    view.needAlbums();
    await youtube.settled();
  };
  const groups = () => view.groups.value.map(({ copies }) => copies.value.map(({ entry }) => entry.entryId));
  const ticked = () => view.tickedRows.value.flatMap(({ entries }) => entries.map(({ entryId }) => entryId));
  return { view, playlists, youtube, compare, groups, ticked, pass };
}

test("in one playlist, all copies but the suggested ones are ticked", async () => {
  const { compare, groups, ticked } = await setUp("A");
  await compare();
  assert.deepEqual(groups(), [
    ["A-3", "A-1"],
    ["A-2", "A-4"],
  ]);
  assert.deepEqual(ticked(), ["A-1", "A-4"]);
});

test("different versions have no tick until their releases are known", async () => {
  const { view, ticked } = await setUp("A");
  assert.deepEqual(
    view.groups.value.map(({ isCompared }) => isCompared.value),
    [false, true],
  );
  assert.deepEqual(ticked(), ["A-4"]);
});

test("across playlists, the own ones are compared and nothing is ticked", async () => {
  const { compare, groups, ticked } = await setUp(ACROSS_ALL);
  await compare();
  assert.deepEqual(groups(), [
    ["A-3", "B-1", "A-1"],
    ["A-2", "A-4"],
  ]);
  assert.deepEqual(ticked(), []);
});

test("inside each playlist, a song in two playlists is no duplicate", async () => {
  const { compare, groups } = await setUp(INSIDE_EACH);
  await compare();
  assert.deepEqual(groups(), [
    ["A-3", "A-1"],
    ["A-2", "A-4"],
  ]);
});

test("a tick the user changed stays when the playlist is read again", async () => {
  const { view, playlists, compare, ticked } = await setUp("A");
  await compare();
  const [versions] = view.groups.value;
  const [suggested] = versions?.copies.value ?? [];
  assert.ok(versions && suggested, "the versions form the first group");
  versions.toggle(suggested);
  await playlists.read("A");
  assert.deepEqual(new Set(ticked()), new Set(["A-3", "A-1", "A-4"]));
});

const lostConnection = () => Promise.reject(new Error("no connection"));

test("nothing is ticked before the playlist is read once more, nor when that fails", async () => {
  const { view, playlists, youtube, compare, ticked, pass } = await setUp("A");
  await compare();
  const { call } = youtube;
  const answer = Promise.withResolvers<void>();
  youtube.call = async (name, sent) => {
    await answer.promise;
    return call(name, sent);
  };
  pass(HOUR_MS);
  const reading = view.open();
  assert.deepEqual([ticked(), view.checking.value], [[], { done: 0, total: 1 }]);
  answer.resolve();
  await reading;
  assert.deepEqual(ticked(), ["A-1", "A-4"]);
  youtube.call = lostConnection;
  pass(HOUR_MS);
  await view.open();
  assert.equal(playlists.playlist("A").value.problem, "unreachable");
  assert.deepEqual([ticked(), view.checking.value], [[], { done: 0, total: 1 }]);
});

/** Puts another song in the place of a row, so that the number of songs stays the same. */
function replaceRow({ music }: PretendYouTube, playlistId: string, rowId: string) {
  const entries = music.playlists.find(({ id }) => id === playlistId)?.entries ?? [];
  const index = entries.findIndex(({ id }) => id === rowId);
  const song = music.songs.find(({ title }) => !["Creep", "Lucky"].includes(title));
  assert.ok(index >= 0 && song, "the row and another song are there");
  entries.splice(index, 1, { id: `${rowId}-new`, song });
}

const idsOf = (rows: OwnRows[]) => rows.flatMap(({ entries }) => entries.map(({ entryId }) => entryId));

test("ticked rows may go while a copy without a tick is there", async () => {
  const { view, compare } = await setUp("A");
  await compare();
  assert.deepEqual(idsOf(await view.confirmTicked()), ["A-1", "A-4"]);
});

test("the ticked copy of a song stays when its other copy is gone since the opening", async () => {
  const { view, youtube, compare } = await setUp("A");
  await compare();
  replaceRow(youtube, "A", "A-2");
  assert.deepEqual(idsOf(await view.confirmTicked()), ["A-1"]);
});

test("across playlists, a ticked copy stays when the copy in the other playlist is gone", async () => {
  const { view, youtube, compare } = await setUp(ACROSS_ALL);
  await compare();
  const group = view.groups.value.find(({ copies }) => copies.value.length === 3);
  assert.ok(group, "a song has three copies");
  for (const copy of group.copies.value.filter(({ playlistId }) => playlistId === "A")) group.toggle(copy);
  const current = view.groups.value.find(({ key }) => key === group.key);
  assert.equal(current?.ticked.value.size, 2);
  replaceRow(youtube, "B", "B-1");
  assert.deepEqual(await view.confirmTicked(), []);
});

test("all copies of a song go when the user ticked each of them", async () => {
  const { view, compare } = await setUp("A");
  await compare();
  const lucky = view.groups.value.find(({ copies }) => copies.value.some(({ entry }) => entry.entryId === "A-2"));
  const suggested = lucky?.copies.value[0];
  assert.ok(lucky && suggested, "the song has a copy suggested to keep");
  lucky.toggle(suggested);
  assert.deepEqual(new Set(idsOf(await view.confirmTicked())), new Set(["A-1", "A-2", "A-4"]));
});

test("no row has a tick until all playlists of a removal are read", async () => {
  const { view, playlists, youtube, compare, ticked } = await setUp(INSIDE_EACH);
  const [listB] = youtube.music.playlists.filter(({ id }) => id === "B");
  const [entry] = listB?.entries ?? [];
  assert.ok(listB && entry, "there is the playlist with a song");
  listB.entries.push({ ...entry, id: "B-2" });
  await playlists.read("B");
  await view.checkCopies();
  await compare();
  assert.deepEqual(ticked(), ["A-1", "A-4", "B-2"]);
  const { call } = youtube;
  const askedForB = Promise.withResolvers<void>();
  const answer = Promise.withResolvers<void>();
  youtube.call = async (name, sent) => {
    if ((sent as { body: { browseId?: unknown } }).body.browseId === "VLB") {
      askedForB.resolve();
      await answer.promise;
    }
    return call(name, sent);
  };
  const confirming = view.confirmTicked();
  await askedForB.promise;
  assert.deepEqual([ticked(), await view.confirmTicked(), view.isChecking.value], [[], [], true]);
  answer.resolve();
  assert.deepEqual(idsOf(await confirming), ["A-1", "A-4", "B-2"]);
  assert.deepEqual(ticked(), ["A-1", "A-4", "B-2"]);
});

test("no row may go when its playlist cannot be read before the removal", async () => {
  const { view, youtube, compare, ticked } = await setUp("A");
  await compare();
  youtube.call = lostConnection;
  assert.deepEqual(await view.confirmTicked(), []);
  assert.deepEqual([ticked(), view.checking.value, view.isChecking.value], [[], { done: 0, total: 1 }, false]);
});

test("reading again while the page opens reads the playlists after it, also those with a fresh copy", async () => {
  const { view, youtube } = await setUp("A");
  const { requests } = youtube;
  const readings = () => requests.filter(({ body }) => body.browseId === "VLA").length;
  const before = readings();
  const opening = view.open();
  await Promise.all([opening, view.readAgain(), view.readAgain()]);
  assert.equal(readings() - before, 1);
});

test("copies in a playlist that had none before can be ticked once it is read", async () => {
  const { view, playlists, youtube, compare } = await setUp(ACROSS_ALL);
  await compare();
  const { songs } = youtube.music;
  const added = songs.find(({ title }) => !["Creep", "Lucky"].includes(title));
  assert.ok(added, "there is another song");
  for (const { id, entries } of youtube.music.playlists) entries.push({ id: `${id}-added`, song: added });
  await Promise.all([playlists.read("A"), playlists.read("B")]);
  await view.checkCopies();
  const canTick = view.groups.value.map((group) => group.canTick.value);
  assert.deepEqual(canTick, [true, true, true]);
});

test("a lost connection ends the reading, and the unread playlists count as failed", async () => {
  const { view, youtube } = await setUp(INSIDE_EACH, (sent) => sent === "VLB" || sent === "VLC");
  await youtube.settled();
  assert.deepEqual([view.reading.value, view.isChecking.value], [{ done: 1, failed: 2, total: 3 }, false]);
});

test("a playlist that cannot be read counts as failed", async () => {
  const { view, youtube } = await setUp("missing");
  await youtube.settled();
  assert.deepEqual(view.reading.value, { done: 0, failed: 1, total: 1 });
});
