import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type TestContext, test } from "node:test";
import { gzipSync } from "node:zlib";
import type { Listen, Send } from "../../tools/browser.ts";
import { guardEdits, MadePlaylists } from "../../tools/edit-guard.ts";

const API = "https://music.youtube.com/youtubei/v1/";
type Sent = { method: string; params: Record<string, unknown> };

/** The guard on a pretend browser. `request` pauses a request there and gives what the guard does with it. */
async function guarding(t: TestContext, { created = {} }: { created?: object } = {}) {
  const folder = mkdtempSync(join(tmpdir(), "music-reframe-guard-"));
  t.after(() => rmSync(folder, { recursive: true }));
  const file = join(folder, "made.json");
  const sent: Sent[] = [];
  const stopped: string[] = [];
  let hear: Parameters<Listen>[0] = () => assert.fail("the guard listens");
  const send = async (method: string, params: object = {}) => {
    sent.push({ method, params: { ...params } });
    return method === "Fetch.getResponseBody" ? { body: JSON.stringify(created), base64Encoded: false } : {};
  };
  const listen: Listen = (listener) => {
    hear = listener;
  };
  await guardEdits(send as Send, listen, new MadePlaylists(file), stopped);
  const pause = async (address: string, body: object | null, more: object = {}, pack = (bytes: Buffer) => bytes) => {
    const start = sent.length;
    const postDataEntries = body ? [{ bytes: pack(Buffer.from(JSON.stringify(body))).toString("base64") }] : undefined;
    const request = { url: address, method: "POST", postDataEntries };
    hear({ method: "Fetch.requestPaused", params: { requestId: "paused", request, ...more } });
    await new Promise(setImmediate);
    return sent.slice(start).filter(({ method }) => method !== "Fetch.getResponseBody");
  };
  return { file, sent, stopped, pause };
}

const passed = { method: "Fetch.continueRequest", params: { requestId: "paused", interceptResponse: false } };
const failed = { method: "Fetch.failRequest", params: { requestId: "paused", errorReason: "BlockedByClient" } };

test("the guard watches the requests to YouTube Music and those that count songs, also of the service worker", async (t) => {
  const { sent } = await guarding(t);
  assert.deepEqual(sent, [
    { method: "Network.setBypassServiceWorker", params: { bypass: true } },
    {
      method: "Fetch.enable",
      params: { patterns: [{ urlPattern: "*/youtubei/v1/*" }, { urlPattern: "*/api/stats/*" }] },
    },
  ]);
});

test("a request that only reads goes on", async (t) => {
  const { pause, stopped } = await guarding(t);
  assert.deepEqual(await pause(`${API}browse?prettyPrint=false`, { browseId: "VLown" }), [passed]);
  assert.deepEqual(stopped, []);
});

test("an edit of a playlist the checks did not make is held back and named", async (t) => {
  const { pause, stopped } = await guarding(t);
  const edit = { playlistId: "PLown", actions: [] };
  assert.deepEqual(await pause(`${API}browse/edit_playlist?prettyPrint=false`, edit), [failed]);
  assert.deepEqual(stopped, ["browse/edit_playlist: the playlist was not made by a check"]);
});

test("a song heard in a check is not counted", async (t) => {
  const { pause, stopped } = await guarding(t);
  assert.deepEqual(await pause("https://s.youtube.com/api/stats/watchtime?x=1", null), [failed]);
  assert.deepEqual(stopped, ["/api/stats/watchtime: it would count a song as heard"]);
});

test("a playlist a check made may be edited, also in a later run", async (t) => {
  const { file, pause } = await guarding(t, { created: { playlistId: "PLmade" } });
  const edit = { playlistId: "PLmade", actions: [] };
  assert.deepEqual(await pause(`${API}browse/edit_playlist`, edit), [failed]);
  const start = { title: "Music ReFrame test 1", privacyStatus: "PRIVATE" };
  const [asked] = await pause(`${API}playlist/create`, start, {}, gzipSync);
  assert.deepEqual(asked, { ...passed, params: { requestId: "paused", interceptResponse: true } });
  await pause(`${API}playlist/create`, null, { responseStatusCode: 200 });
  assert.deepEqual(await pause(`${API}browse/edit_playlist`, edit), [passed]);
  assert.deepEqual(new MadePlaylists(file).ids, ["PLmade"]);
});
