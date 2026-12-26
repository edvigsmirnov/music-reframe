import assert from "node:assert/strict";
import { after, before, type TestContext, test } from "node:test";
import { lead } from "../src/lead.ts";
import type { Screen } from "../src/screen.ts";
import type { App } from "../src/state/app.ts";
import type { BrowserHistory } from "../src/state/open-lists.ts";
import { openSettings } from "../src/state/settings.ts";
import { texts } from "../src/texts/texts.ts";
import { MemoryStore } from "./memory-store.ts";
import { PretendYouTube } from "./pretend/pretend-youtube.ts";

const nothing = () => {};

before(() => Object.assign(globalThis, { addEventListener: nothing, document: { addEventListener: nothing } }));
after(() => {
  for (const name of ["addEventListener", "document"]) Reflect.deleteProperty(globalThis, name);
});

/** What the user sees of the screen: ours or the normal page, with its button and its notice. */
class PretendScreen {
  isShown = false;
  notice: string | null = null;
  goBack: (() => void) | null = null;

  show(isShown: boolean) {
    this.isShown = isShown;
    if (!isShown) return;
    this.notice = null;
    this.goBack = null;
  }

  offerWayBack(_label: string, _hint: string, goBack: () => void) {
    this.goBack = goBack;
  }

  sayOnPage(notice: string) {
    this.notice = notice;
  }
}

async function setUp(t: TestContext) {
  t.mock.method(console, "error", nothing);
  const youtube = new PretendYouTube();
  youtube.isSignedIn = false;
  const screen = new PretendScreen();
  const store = new MemoryStore();
  const settings = await openSettings(store);
  const history = {
    address: "https://music.youtube.com/",
    state: null as unknown,
    push: nothing,
    replace: nothing,
    back: nothing,
    forward: nothing,
  } satisfies BrowserHistory;
  const { promise: whenDrawn, resolve: draw } = Promise.withResolvers<App>();
  const start = (connect: () => Promise<PretendYouTube>) =>
    lead({
      ...{ settings, store, history, connect, draw },
      ...{ placeVideo: nothing, saveFile: nothing, isPageWindowOpen: () => false },
      screen: screen as unknown as Screen,
    });
  return { youtube, screen, settings, start, whenDrawn };
}

test("the start shows our screen and draws it", async (t) => {
  const { youtube, screen, start, whenDrawn } = await setUp(t);
  const app = await start(async () => youtube);
  assert.equal(await whenDrawn, app);
  assert.deepEqual([screen.isShown, screen.goBack], [true, null]);
});

test("a start without a connection shows the normal page, and its button tries again", async (t) => {
  const { youtube, screen, start, whenDrawn } = await setUp(t);
  const answers = [Promise.reject(new Error("no answer")), Promise.resolve(youtube)];
  const app = await start(() => answers.shift() ?? assert.fail("connected more often than needed"));
  assert.deepEqual([app, screen.isShown, screen.notice], [null, false, texts.startFailed]);
  screen.goBack?.();
  await whenDrawn;
  assert.equal(screen.isShown, true);
});

test("a start that fails after the connection goes on with that connection at the next try", async (t) => {
  const { youtube, screen, start, whenDrawn } = await setUp(t);
  const { call } = youtube;
  youtube.call = async () => {
    youtube.call = call;
    throw new Error("the page is not ready");
  };
  let connections = 0;
  await start(async () => {
    connections++;
    return youtube;
  });
  assert.deepEqual([screen.isShown, screen.notice], [false, texts.startFailed]);
  screen.goBack?.();
  await whenDrawn;
  assert.deepEqual([screen.isShown, connections], [true, 1]);
});

test("with the normal page chosen for the start nothing connects until the user comes to our screen", async (t) => {
  const { youtube, screen, settings, start, whenDrawn } = await setUp(t);
  settings.startPage.value = "normal";
  let connections = 0;
  const app = await start(async () => {
    connections++;
    return youtube;
  });
  assert.deepEqual([app, screen.isShown, screen.notice, connections], [null, false, null, 0]);
  screen.goBack?.();
  await whenDrawn;
  assert.deepEqual([screen.isShown, connections], [true, 1]);
});
