import assert from "node:assert/strict";
import { afterEach, beforeEach, mock, test } from "node:test";
import { connectToPage } from "../src/page-link.ts";
import { type CallMessage, type FromPage, PORT_MESSAGE } from "../src/shared/messages.ts";

type Offer = { message: unknown; origin: string; port: MessagePort };

/** The ports our side offered to the page; the tests answer in the page's place. */
let offers: Offer[] = [];
beforeEach(() => {
  // Time passes only when a test says so; a real timer left behind would keep the test process running.
  mock.timers.enable({ apis: ["setTimeout", "setInterval"] });
  offers = [];
  const postMessage = (message: unknown, origin: string, [port]: MessagePort[]) => {
    assert.ok(port, "a port comes with the message");
    offers.push({ message, origin, port });
  };
  Object.assign(globalThis, { postMessage, location: { origin: "https://music.youtube.com" } });
});
afterEach(() => {
  mock.timers.reset();
  for (const { port } of offers) port.close();
  for (const name of ["postMessage", "location"]) Reflect.deleteProperty(globalThis, name);
});

const say = ({ port }: Offer, message: FromPage) => port.postMessage(message);

function offerAt(index: number): Offer {
  const offer = offers[index];
  assert.ok(offer, `offer ${index + 1} was made`);
  return offer;
}

/** The next calls that arrive at the page. */
function callsAt({ port }: Offer, count: number): Promise<CallMessage[]> {
  const calls: CallMessage[] = [];
  return new Promise((resolve) => {
    port.onmessage = ({ data }: MessageEvent<CallMessage>) => {
      calls.push(data);
      if (calls.length === count) resolve(calls);
    };
  });
}

async function connected() {
  const connecting = connectToPage();
  const page = offerAt(0);
  say(page, { event: "connected" });
  return { page, link: await connecting };
}

/** How a promise has ended by now. */
const outcomeOf = (promise: Promise<unknown>) =>
  Promise.race([
    promise.then(
      () => "answered",
      (error: Error) => error.message,
    ),
    new Promise((resolve) => setImmediate(() => resolve("still waiting"))),
  ]);

test("the port is offered to the page's own address only", async () => {
  const { page } = await connected();
  assert.deepEqual([page.message, page.origin], [PORT_MESSAGE, "https://music.youtube.com"]);
});

test("each call gets its own answer although the later one is answered first", async () => {
  const { page, link } = await connected();
  const arrived = callsAt(page, 2);
  const answers: Record<string, unknown> = {};
  link.call("accountKey", null).then((answer) => {
    answers.accountKey = answer;
  });
  link.call("setUpcoming", { playing: "a", videoIds: [] }).then((answer) => {
    answers.setUpcoming = answer;
  });
  const [first, second] = await arrived;
  assert.ok(first && second, "both calls arrived");
  assert.deepEqual([first.name, first.send], ["accountKey", null]);
  assert.deepEqual([second.name, second.send], ["setUpcoming", { playing: "a", videoIds: [] }]);
  say(page, { id: second.id, answer: true });
  say(page, { id: first.id, answer: "account" });
  // Messages arrive in order, so both answers are here when the event is.
  say(page, { event: "song", videoId: "last" });
  await new Promise<unknown>((resolve) => link.listen(resolve));
  assert.deepEqual(answers, { accountKey: "account", setUpcoming: true });
});

test("a call that fails in the page fails here with the same words", async () => {
  const { page, link } = await connected();
  const arrived = callsAt(page, 1);
  const failed = assert.rejects(link.call("setPlaying", true), { message: "the player is gone" });
  const [call] = await arrived;
  assert.ok(call, "the call arrived");
  say(page, { id: call.id, error: "the player is gone" });
  await failed;
});

test("events from before the listener are handed over first", async () => {
  const { page, link } = await connected();
  const arrived = callsAt(page, 1);
  const answered = link.call("setPlaying", true);
  const [call] = await arrived;
  assert.ok(call, "the call arrived");
  say(page, { event: "song", videoId: "early" });
  say(page, { id: call.id, answer: null });
  await answered;
  const heard: unknown[] = [];
  const isLateHeard = new Promise<void>((resolve) => {
    link.listen((event) => {
      heard.push(event);
      if (event.event === "songFailed") resolve();
    });
  });
  say(page, { event: "songFailed", videoId: "late" });
  await isLateHeard;
  assert.deepEqual(heard, [
    { event: "song", videoId: "early" },
    { event: "songFailed", videoId: "late" },
  ]);
});

test("a port is offered again until the page answers, and no more after that", async () => {
  const connecting = connectToPage();
  mock.timers.tick(100);
  assert.equal(offers.length, 2);
  say(offerAt(1), { event: "connected" });
  await connecting;
  mock.timers.tick(1000);
  assert.equal(offers.length, 2);
});

test("a page that never answers ends the start after ten seconds", async () => {
  const connecting = connectToPage();
  mock.timers.tick(10_000);
  assert.equal(await outcomeOf(connecting), "no answer from the script in the page");
});

test("a call without an answer fails after ten seconds", async () => {
  const { link } = await connected();
  const answer = link.call("seek", { seconds: 5 });
  mock.timers.tick(10_000);
  assert.equal(await outcomeOf(answer), 'no answer to "seek" in time');
});
