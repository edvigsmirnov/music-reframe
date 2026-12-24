import assert from "node:assert/strict";
import { test } from "node:test";
import type { ListView } from "../../src/state/list-view.ts";
import { type BrowserHistory, OpenLists } from "../../src/state/open-lists.ts";

const SITE = "https://music.youtube.com";

/** The browser's history without a page: `back` and `forward` tell the lists, as the event of the page does. */
function setUp(address: string) {
  const entries: { state: unknown; address: string }[] = [{ state: null, address: SITE + address }];
  let index = 0;
  const go = (offset: number) => {
    index += offset;
    lists.followHistory();
  };
  const history: BrowserHistory = {
    get address() {
      return entries[index]?.address ?? "";
    },
    get state() {
      return entries[index]?.state;
    },
    push: (state, to) => {
      entries.splice(++index, Number.POSITIVE_INFINITY, { state, address: SITE + to });
    },
    replace: (state, to) => {
      entries[index] = { state, address: SITE + to };
    },
    back: () => go(-1),
    forward: () => go(1),
  };
  const lists = new OpenLists(history, (place) => ({ place }) as ListView);
  const shown = () => lists.view.value?.place.id ?? null;
  return { lists, history, shown };
}

const playlist = (id: string) => ({ kind: "playlist", id }) as const;

test("the start opens the list of the address, not the usual one", () => {
  const { lists, shown } = setUp("/playlist?list=one");
  lists.start(playlist("usual"));
  assert.equal(shown(), "one");
});

test("the start opens the usual list at an address without a list", () => {
  const { lists, history, shown } = setUp("/");
  lists.start(playlist("usual"));
  assert.equal(shown(), "usual");
  assert.equal(history.address, `${SITE}/playlist?list=usual`);
});

test("back shows the same view as before, with what was set in it", () => {
  const { lists } = setUp("/playlist?list=one");
  lists.start(null);
  const first = lists.view.value;
  lists.open(playlist("two"));
  lists.back();
  assert.equal(lists.view.value, first);
  assert.deepEqual([lists.canGoBack.value, lists.canGoForward.value], [false, true]);
});

test("opening the open list again adds no step to the way back", () => {
  const { lists, shown } = setUp("/playlist?list=one");
  lists.start(null);
  lists.open(playlist("two"));
  lists.open(playlist("two"));
  lists.back();
  assert.equal(shown(), "one");
});

test("back from a place that replaced another leads past both", () => {
  const { lists, history, shown } = setUp("/playlist?list=one");
  lists.start(null);
  lists.open(playlist("two"));
  lists.replace(playlist("three"));
  assert.deepEqual([shown(), history.address], ["three", `${SITE}/playlist?list=three`]);
  lists.back();
  assert.equal(shown(), "one");
});

test("returning to the list before the open one goes back to it as it was left", () => {
  const { lists } = setUp("/playlist?list=one");
  lists.start(null);
  const first = lists.view.value;
  lists.open(playlist("two"));
  lists.returnTo(playlist("one"));
  assert.equal(lists.view.value, first);
  assert.equal(lists.canGoBack.value, false);
});

test("returning to a list that does not stand before the open one opens it", () => {
  const { lists, shown } = setUp("/playlist?list=one");
  lists.start(null);
  lists.open(playlist("two"));
  lists.returnTo(playlist("three"));
  assert.equal(shown(), "three");
  lists.back();
  assert.equal(shown(), "two");
});

test("opening a list after going back ends the way forward", () => {
  const { lists, shown } = setUp("/playlist?list=one");
  lists.start(null);
  lists.open(playlist("two"));
  lists.back();
  lists.open(playlist("three"));
  assert.equal(shown(), "three");
  assert.deepEqual([lists.canGoBack.value, lists.canGoForward.value], [true, false]);
});

test("a list opened again after going back starts as a fresh view", () => {
  const { lists, shown } = setUp("/playlist?list=one");
  lists.start(null);
  lists.open(playlist("two"));
  const before = lists.view.value;
  lists.back();
  lists.open(playlist("two"));
  assert.equal(shown(), "two");
  assert.notEqual(lists.view.value, before);
});
