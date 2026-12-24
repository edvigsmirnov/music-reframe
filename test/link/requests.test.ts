import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { request } from "../../src/link/requests.ts";
import type { RequestPath } from "../../src/shared/messages.ts";

type Fetch = (path: string, body: object) => Promise<unknown>;

/** What the page does with a request; each test sets it. */
let fetch: Fetch = () => Promise.reject(new Error("no test set an answer"));
const app = { networkManager: { fetch: (path: string, body: object) => fetch(path, body) } };
const page = { querySelector: () => app, scripts: [] as { textContent: string }[] };
before(() => Object.assign(globalThis, { document: page }));
after(() => Reflect.deleteProperty(globalThis, "document"));

test("an answer arrives as text", async () => {
  fetch = async (path, body) => ({ path, body });
  const answer = await request({ path: "/playlist/create", body: { title: "Rain" } });
  assert.deepEqual(JSON.parse(answer), { path: "/playlist/create", body: { title: "Rain" } });
});

test("a refusal, which the page throws, arrives as an answer", async () => {
  const refusal = { error: { code: 400, message: "Sorry, something went wrong." } };
  fetch = () => Promise.reject(refusal);
  const answer = await request({ path: "/browse/edit_playlist", body: {} });
  assert.deepEqual(JSON.parse(answer), refusal);
});

test("a lost connection is no answer", async () => {
  fetch = () => Promise.reject(new TypeError("Failed to fetch"));
  await assert.rejects(request({ path: "/browse/edit_playlist", body: {} }), /Failed to fetch/);
});

test("an address that is not on the list is never asked for", async () => {
  const asked: string[] = [];
  fetch = async (path) => asked.push(path);
  await assert.rejects(request({ path: "/account/delete" as RequestPath, body: {} }), /address not allowed/);
  assert.deepEqual(asked, []);
});

/** Puts an answer for a place into the page, the way YouTube Music brings the one for its own start. */
function bringAnswer(browseId: string, answer: object) {
  const escaped = (value: object) => JSON.stringify(value).replaceAll('"', "\\x22");
  const params = `JSON.parse('${escaped({ browseId })}')`;
  page.scripts = [
    { textContent: `initialData.push({path: '\\/browse', params: ${params}, data: '${escaped(answer)}'});` },
  ];
}

test("the answer that came with the page is used once, then the place is asked for", async () => {
  bringAnswer("VLstart", { from: "page" });
  fetch = async () => ({ from: "request" });
  const ask = async () => JSON.parse(await request({ path: "/browse", body: { browseId: "VLstart" } }));
  assert.deepEqual([await ask(), await ask()], [{ from: "page" }, { from: "request" }]);
});

test("the answer that came with the page is not used for another address", async () => {
  bringAnswer("VLother", { from: "page" });
  fetch = async () => ({ from: "request" });
  const answer = await request({ path: "/next", body: { browseId: "VLother" } });
  assert.deepEqual(JSON.parse(answer), { from: "request" });
});

test("the answer that came with the page is too old after a minute", async (t) => {
  bringAnswer("VLold", { from: "page" });
  fetch = async () => ({ from: "request" });
  t.mock.method(performance, "now", () => 60_001);
  const answer = await request({ path: "/browse", body: { browseId: "VLold" } });
  assert.deepEqual(JSON.parse(answer), { from: "request" });
});
