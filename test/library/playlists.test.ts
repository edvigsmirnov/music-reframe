import assert from "node:assert/strict";
import { test } from "node:test";
import { effect } from "@preact/signals";
import { Playlists } from "../../src/library/playlists.ts";
import { YouTubeMusic } from "../../src/library/youtube-music.ts";
import { MemoryStore } from "../memory-store.ts";
import { type DemoPlaylist, LARGE_PLAYLIST } from "../pretend/music.ts";
import { PretendYouTube } from "../pretend/pretend-youtube.ts";

const SECOND_MS = 1000;
const MINUTE_MS = 60 * SECOND_MS;

/** One browser with its storage and clock; each start of the interface knows only what is stored. */
class Browser {
  readonly youtube = new PretendYouTube();
  readonly store = new MemoryStore();
  time = Date.UTC(2026, 11, 22);

  start(accountKey = "account"): Playlists {
    return new Playlists(new YouTubeMusic(this.youtube), this.store, accountKey, () => this.time);
  }

  made(title: string): DemoPlaylist {
    const found = this.youtube.music.playlists.find((playlist) => playlist.title === title);
    assert.ok(found, `the library has "${title}"`);
    return found;
  }

  /** The number of requests sent while `action` ran. */
  async requestsOf(action: () => Promise<void>): Promise<number> {
    const before = this.youtube.requests.length;
    await action();
    return this.youtube.requests.length - before;
  }
}

const shownIds = (playlists: Playlists, id: string) =>
  playlists.playlist(id).value.playlist?.entries.map(({ song }) => song.videoId);

test("a second start shows the stored list of playlists although YouTube Music does not answer", async () => {
  const browser = new Browser();
  await browser.start().openList();
  browser.youtube.failNext("/browse", "refuse");
  const second = browser.start();
  await second.openList();
  assert.deepEqual(
    second.list.value?.map(({ title }) => title),
    browser.youtube.music.playlists.map(({ title }) => title),
  );
  assert.equal(second.listProblem.value, "unreachable");
});

const listAges: [minutes: number, requests: number][] = [
  [4, 0],
  [5, 2],
];
for (const [minutes, requests] of listAges) {
  test(`a list of playlists ${minutes} minutes old takes ${requests} requests to refresh`, async () => {
    const browser = new Browser();
    const playlists = browser.start();
    await playlists.openList();
    browser.time += minutes * MINUTE_MS;
    assert.equal(await browser.requestsOf(() => playlists.refreshList()), requests);
  });
}

test("a playlist put into an old list is not lost to a reading that does not name it yet", async () => {
  const browser = new Browser();
  const playlists = browser.start();
  await playlists.openList();
  browser.time += 10 * MINUTE_MS;
  await playlists.addToList({ id: "PLmade", title: "Made just now", cover: null, songCount: 0 });
  await playlists.refreshList();
  assert.equal(playlists.list.value?.[0]?.id, "PLmade");
});

/** Changes the list of playlists while it is read again, and gives what it shows after the answer. */
async function changedDuringReading(change: (playlists: Playlists, browser: Browser) => Promise<void>) {
  const browser = new Browser();
  const playlists = browser.start();
  await playlists.openList();
  const { call } = browser.youtube;
  const { answer } = browser.youtube.holdAnswers();
  const reading = playlists.readList();
  await new Promise(setImmediate);
  browser.youtube.call = call;
  await change(playlists, browser);
  answer();
  await reading;
  return playlists.list.value ?? [];
}

test("a playlist put into the list while it is read stays there after an answer without it", async () => {
  const made = { id: "PLmade", title: "Made just now", cover: null, songCount: 0 };
  const list = await changedDuringReading((playlists) => playlists.addToList(made));
  assert.deepEqual(list[0], made);
});

test("a playlist removed from the list while it is read stays away after an answer that still has it", async () => {
  const [first, second] = new Browser().youtube.music.playlists;
  assert.ok(first && second);
  const list = await changedDuringReading((playlists) => playlists.removeFromList(first.id));
  assert.equal(list[0]?.id, second.id);
});

test("a playlist renamed while the list is read keeps its new name after an answer with the old one", async () => {
  const list = await changedDuringReading(async (playlists, { youtube }) => {
    const playlist = youtube.music.playlists[0] ?? assert.fail("the library has a playlist");
    const { title } = playlist;
    playlist.title = "Renamed just now";
    await playlists.open(playlist.id);
    playlist.title = title;
  });
  assert.equal(list[0]?.title, "Renamed just now");
});

test("a deleted playlist leaves no copy of its songs behind", async () => {
  const browser = new Browser();
  const playlists = browser.start();
  const id = browser.youtube.music.playlists[3]?.id ?? assert.fail("the library has four playlists");
  const key = `account/playlist/${id}`;
  await playlists.openList();
  await playlists.open(id);
  assert.deepEqual(Object.keys(await browser.store.get([key])), [key]);
  await playlists.removeFromList(id);
  assert.deepEqual(await browser.store.get([key]), {});
});

test("a new playlist does not stand for the whole list when that was never read", async () => {
  const playlists = new Browser().start();
  await playlists.addToList({ id: "PLmade", title: "Made just now", cover: null, songCount: 0 });
  assert.equal(playlists.list.value, null);
});

test("a playlist opened again within a minute, also after a second start, shows its songs without a request", async () => {
  const browser = new Browser();
  const made = browser.made("Night drive");
  await browser.start().open(made.id);
  browser.time += 59 * SECOND_MS;
  const second = browser.start();
  assert.equal(await browser.requestsOf(() => second.open(made.id)), 0);
  assert.deepEqual(
    shownIds(second, made.id),
    made.entries.map(({ song }) => song.id),
  );
});

test("a playlist opened again after a minute shows what changed since", async () => {
  const browser = new Browser();
  const made = browser.made("Night drive");
  const playlists = browser.start();
  await playlists.open(made.id);
  made.entries.splice(150, 1);
  browser.time += MINUTE_MS;
  assert.equal(await browser.requestsOf(() => playlists.open(made.id)), 3);
  assert.deepEqual(
    shownIds(playlists, made.id),
    made.entries.map(({ song }) => song.id),
  );
});

for (const [what, path, place] of [
  ["a song above them lost its like", "/like/removelike", 1],
  ["another song got a like", "/like/like", null],
] as const) {
  test(`the rows of Liked Music keep their ids after ${what} on the normal page`, async () => {
    const browser = new Browser();
    const { music } = browser.youtube;
    const made = browser.made("Liked Music");
    const changed = place === null ? music.songs.find(({ like }) => like !== "LIKE") : made.entries[place]?.song;
    assert.ok(changed, "the library has a song to change");
    const rowsOfOthers = (playlists: Playlists) =>
      playlists
        .playlist(made.id)
        .value.playlist?.entries.filter(({ song }) => song.videoId !== changed.id)
        .map(({ entryId, song }) => [song.videoId, entryId]);
    const playlists = browser.start();
    await playlists.open(made.id);
    const before = rowsOfOthers(playlists);
    await browser.youtube.call("request", { path, body: { target: { videoId: changed.id } } });
    await playlists.read(made.id);
    assert.equal(shownIds(playlists, made.id)?.includes(changed.id), path === "/like/like");
    assert.deepEqual(rowsOfOthers(playlists), before);
  });
}

test("a song that stands twice in a playlist of someone else has two row ids", async () => {
  const browser = new Browser();
  const made = browser.made("Winter mix");
  const [first] = made.entries;
  assert.ok(first, "the playlist has a song");
  made.entries.push({ id: "TWICE", song: first.song });
  const playlists = browser.start();
  await playlists.open(made.id);
  const entries = playlists.playlist(made.id).value.playlist?.entries ?? [];
  assert.equal(entries.length, made.entries.length);
  assert.equal(new Set(entries.map(({ entryId }) => entryId)).size, made.entries.length);
});

test("without a stored copy the songs show as they arrive, with one they change once", async () => {
  const browser = new Browser();
  const made = browser.made("Night drive");
  const countsShown = async (playlists: Playlists) => {
    const counts: number[] = [];
    const stop = effect(() => {
      const { playlist } = playlists.playlist(made.id).value;
      if (playlist) counts.push(playlist.entries.length);
    });
    await playlists.open(made.id);
    stop();
    return counts;
  };
  assert.deepEqual(await countsShown(browser.start()), [100, 200, 240]);
  made.entries.pop();
  browser.time += MINUTE_MS;
  assert.deepEqual(await countsShown(browser.start()), [240, 239]);
});

const largeChanges: [what: string, change: (made: DemoPlaylist) => void, minutes: number, requests: number][] = [
  ["nothing changed", () => {}, 59, 1],
  ["an hour passed", () => {}, 60, 50],
  ["a song left its middle", (made) => made.entries.splice(2500, 1), 1, 50],
  ["its first two songs changed places", (made) => made.entries.unshift(...made.entries.splice(1, 1)), 1, 50],
];
for (const [what, change, minutes, requests] of largeChanges) {
  test(`a playlist of 5,000 songs takes ${requests} requests when ${what}`, async () => {
    const browser = new Browser();
    const made = browser.made(LARGE_PLAYLIST);
    const playlists = browser.start();
    await playlists.open(made.id);
    change(made);
    browser.time += minutes * MINUTE_MS;
    assert.equal(await browser.requestsOf(() => playlists.open(made.id)), requests);
    assert.equal(shownIds(playlists, made.id)?.length, made.entries.length);
  });
}

test("a refused request keeps the stored songs and says so until the next reading works", async () => {
  const browser = new Browser();
  const { id } = browser.made("Rain");
  const playlists = browser.start();
  await playlists.open(id);
  browser.time += MINUTE_MS;
  browser.youtube.failNext("/browse", "refuse");
  await playlists.open(id);
  const { playlist, problem } = playlists.playlist(id).value;
  assert.deepEqual([playlist?.entries.length, problem], [63, "unreachable"]);
  await playlists.open(id);
  assert.equal(playlists.playlist(id).value.problem, null);
});

test("two openings at the same time share one reading", async () => {
  const browser = new Browser();
  const { id } = browser.made("Rain");
  const playlists = browser.start();
  const openTwice = async () => {
    await Promise.all([playlists.open(id), playlists.open(id)]);
  };
  assert.equal(await browser.requestsOf(openTwice), 1);
});

test("a playlist opened while an edit reads it in vain says so", async () => {
  const browser = new Browser();
  const playlists = browser.start();
  const { id } = browser.made(LARGE_PLAYLIST);
  browser.youtube.failNext("/browse", "refuse");
  const reading = assert.rejects(playlists.readNow(id));
  await Promise.all([reading, playlists.open(id)]);
  assert.equal(playlists.playlist(id).value.problem, "unreachable");
});

test("the background reads only playlists that are not stored or have another number of songs", async () => {
  const browser = new Browser();
  const first = browser.start();
  await first.openList();
  await first.readMissing();
  browser.made("Sunday").entries.pop();
  const second = browser.start();
  await second.openList();
  assert.equal(await browser.requestsOf(() => second.readMissing()), 1);
  assert.equal(shownIds(second, browser.made("Sunday").id)?.length, 44);
  assert.equal(shownIds(second, browser.made("Running").id)?.length, 50);
});

test("another account sees nothing of the first one", async () => {
  const browser = new Browser();
  const { id } = browser.made("Rain");
  await browser.start("first").open(id);
  browser.youtube.failNext("/browse", "refuse");
  const other = browser.start("second");
  await other.open(id);
  assert.equal(other.playlist(id).value.playlist, null);
});

test("the background does not read a playlist again whose number of songs counts hidden ones", async () => {
  const browser = new Browser();
  const { call } = browser.youtube;
  const sayMore = (answer: unknown) =>
    typeof answer === "string" ? answer.replaceAll("240 songs", "248 songs") : answer;
  browser.youtube.call = (async (name, send) => sayMore(await call(name, send))) as typeof call;
  const first = browser.start();
  await first.openList();
  await first.readMissing();
  const second = browser.start();
  await second.openList();
  assert.equal(second.list.value?.find(({ title }) => title === "Night drive")?.songCount, 248);
  assert.equal(await browser.requestsOf(() => second.readMissing()), 0);
});

test("the first songs of a long playlist are there before the rest is read", async () => {
  const browser = new Browser();
  const { id } = browser.made(LARGE_PLAYLIST);
  const playlists = browser.start();
  await playlists.openStart(id);
  const { playlist, isComplete } = playlists.playlist(id).value;
  assert.equal(playlist?.entries.length, 100);
  assert.equal(isComplete, false);
});
