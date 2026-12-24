import assert from "node:assert/strict";
import { after, before, mock, type TestContext, test } from "node:test";
import { receiveMessageOnPort, type MessagePort as WorkerPort } from "node:worker_threads";
import { connectToPage, type PageLink } from "../../src/page-link.ts";
import { type CallName, type PageEvent, PORT_MESSAGE } from "../../src/shared/messages.ts";
import { documentWith, PretendMoviePlayer, PretendStore } from "./pretend-page.ts";

type Listener = (event: object) => void;

/** The window both ends share, with the page's player in it. */
const listeners: Listener[] = [];
const player = new PretendMoviePlayer();
const store = new PretendStore();
const pageWindow = {};

/** Sends a message to the window and gives whether the page's own scripts would see it too. */
function send(data: unknown, ports: unknown[], source: object = pageWindow) {
  let isStopped = false;
  const stopImmediatePropagation = () => {
    isStopped = true;
  };
  for (const listener of listeners) listener({ data, ports, source, stopImmediatePropagation });
  return { isSeenByPage: !isStopped };
}

let link: PageLink;
const heard: PageEvent[] = [];
const offered: MessagePort[] = [];
before(async () => {
  // The look at the player every quarter of a second would keep the test process running.
  mock.timers.enable({ apis: ["setInterval"] });
  Object.assign(globalThis, {
    window: pageWindow,
    document: documentWith(player, store),
    location: { origin: "https://music.youtube.com" },
    addEventListener: (_name: string, listener: Listener) => listeners.push(listener),
    postMessage: (message: unknown, _origin: string, ports: MessagePort[]) => {
      offered.push(...ports);
      send(message, ports);
    },
  });
  await import("../../src/link/link.ts");
  link = await connectToPage();
  link.listen((event) => heard.push(event));
});
after(() => {
  for (const port of offered) port.close();
  mock.timers.reset();
  for (const name of ["window", "document", "location", "addEventListener", "postMessage"])
    Reflect.deleteProperty(globalThis, name);
});

test("a call of our side reaches the page's player and is answered", async () => {
  assert.equal(await link.call("setVolume", { percent: 20 }), null);
  assert.equal(player.volume, 20);
});

test("a change of the player reaches our side before the answer of a later call", async () => {
  await link.call("seek", { seconds: 7 });
  await link.call("setPlaying", true);
  await link.call("pageQueue", null);
  const last = heard.at(-1);
  assert.ok(last?.event === "player", "the state of the player was told");
  assert.deepEqual([last.state.isPlaying, last.state.seconds], [true, 7]);
});

test("a song the page goes to by itself is told to our side", async () => {
  store.goTo("next");
  await link.call("pageQueue", null);
  assert.deepEqual(heard.at(-1), { event: "song", videoId: "next" });
});

test("a song the player cannot play is told to our side", async () => {
  player.videoId = "broken";
  player.fire("onError");
  await link.call("pageQueue", null);
  assert.deepEqual(heard.at(-1), { event: "songFailed", videoId: "broken" });
});

test("a call that fails in the page fails on our side with its reason", async () => {
  const path = "/account/delete" as "/browse";
  await assert.rejects(link.call("request", { path, body: {} }), { message: "address not allowed: /account/delete" });
});

test("a call the page does not know fails instead of waiting", async () => {
  await assert.rejects(link.call("unknown" as CallName, null), /not a function/);
});

/** Two connected ports that close with the test, since an open one keeps the test process running. */
function openChannel(t: TestContext) {
  const channel = new MessageChannel();
  t.after(() => channel.port1.close());
  return channel;
}

test("a port offered after the first is kept from the page and not served", (t) => {
  const { port1, port2 } = openChannel(t);
  assert.deepEqual(send(PORT_MESSAGE, [port2]), { isSeenByPage: false });
  assert.equal(receiveMessageOnPort(port1 as unknown as WorkerPort), undefined);
});

for (const [what, data, source] of [
  ["a message of the page itself", "something else", pageWindow],
  ["our message from another window", PORT_MESSAGE, {}],
] as const) {
  test(`${what} is left to the page`, (t) => {
    const { port2 } = openChannel(t);
    assert.deepEqual(send(data, [port2], source), { isSeenByPage: true });
  });
}
