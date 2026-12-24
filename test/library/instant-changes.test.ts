import assert from "node:assert/strict";
import { test } from "node:test";
import { InstantChanges } from "../../src/library/instant-changes.ts";

/** Requests that end only when the test says so, in the order they were sent. */
function heldRequests() {
  const sent: { name: string; confirm: () => void; refuse: () => void }[] = [];
  const send = (name: string) => () =>
    new Promise<void>((resolve, reject) => {
      sent.push({ name, confirm: resolve, refuse: () => reject(new Error(`${name} was refused`)) });
    });
  /** Lets everything that waits for an ended request go on. */
  const settle = () => new Promise((resolve) => setImmediate(resolve));
  const request = async (index: number) => {
    await settle();
    const found = sent[index];
    assert.ok(found, `request ${index} was sent`);
    return found;
  };
  return { sent, send, request, settle };
}

test("a change shows before its request has ended", async () => {
  const changes = new InstantChanges<string>();
  const { send, request } = heldRequests();
  const made = changes.make("song", "none", "like", send("like"));
  assert.equal(changes.of("song"), "like");
  (await request(0)).confirm();
  await made;
  assert.equal(changes.of("song"), "like");
});

test("a refused change shows the state before it and throws", async () => {
  const changes = new InstantChanges<string>();
  const { send, request } = heldRequests();
  const made = changes.make("song", "none", "like", send("like"));
  const refused = assert.rejects(made, /like was refused/);
  (await request(0)).refuse();
  await refused;
  assert.equal(changes.of("song"), "none");
});

test("a second change of the same id is sent only after the first has ended", async () => {
  const changes = new InstantChanges<string>();
  const { sent, send, request, settle } = heldRequests();
  const first = changes.make("song", "none", "like", send("like"));
  const second = changes.make("song", "like", "none", send("none"));
  await settle();
  assert.deepEqual(
    sent.map(({ name }) => name),
    ["like"],
  );
  (await request(0)).confirm();
  (await request(1)).confirm();
  await Promise.all([first, second]);
  assert.equal(changes.of("song"), "none");
});

test("a refused first change leaves the later one on screen", async () => {
  const changes = new InstantChanges<string>();
  const { send, request, settle } = heldRequests();
  const first = assert.rejects(changes.make("song", "none", "like", send("like")), /like was refused/);
  const second = changes.make("song", "like", "dislike", send("dislike"));
  (await request(0)).refuse();
  await first;
  await settle();
  assert.equal(changes.of("song"), "dislike");
  (await request(1)).confirm();
  await second;
});

test("two refused changes in a row show what YouTube Music confirmed last", async () => {
  const changes = new InstantChanges<string>();
  const { send, request } = heldRequests();
  const first = assert.rejects(changes.make("song", "none", "like", send("like")), /like was refused/);
  const second = assert.rejects(changes.make("song", "like", "dislike", send("dislike")), /dislike was refused/);
  (await request(0)).refuse();
  (await request(1)).refuse();
  await Promise.all([first, second]);
  assert.equal(changes.of("song"), "none");
});

test("a third change waits for the second although the first has ended", async () => {
  const changes = new InstantChanges<string>();
  const { sent, send, request, settle } = heldRequests();
  const first = changes.make("song", "none", "like", send("like"));
  const second = changes.make("song", "like", "dislike", send("dislike"));
  (await request(0)).confirm();
  await first;
  const third = changes.make("song", "dislike", "none", send("none"));
  await settle();
  assert.deepEqual(
    sent.map(({ name }) => name),
    ["like", "dislike"],
  );
  (await request(1)).confirm();
  (await request(2)).confirm();
  await Promise.all([second, third]);
  assert.equal(changes.of("song"), "none");
});
