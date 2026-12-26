// Opens Chromium with the built extension on the real page and hands over the mouse, keys and screenshots.
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { once } from "node:events";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { guardEdits, MadePlaylists } from "./edit-guard.ts";

const EXTENSION = join(import.meta.dirname, "../dist");
// The Chromium snap may write only below its own folder.
const PROFILES = join(homedir(), "snap/chromium/common");
/** Chrome writes here where it listens while "Allow remote debugging" is on at chrome://inspect/#remote-debugging. */
const CHROME_ADDRESS_FILE = join(homedir(), ".config/google-chrome/DevToolsActivePort");
const CHECK_FOLDER = join(homedir(), ".cache/music-reframe");
const OPEN_LIMIT_MS = 20_000;

type Reply = Record<string, unknown> & {
  id?: number;
  method?: string;
  params?: Record<string, unknown>;
  sessionId?: string;
};
export type Send = (method: string, params?: object) => Promise<Reply>;
export type Listen = (listener: (message: Reply) => void) => void;

async function openTools(address: string) {
  const socket = new WebSocket(address);
  await new Promise((resolve, reject) => {
    socket.onopen = resolve;
    socket.onerror = () => reject(new Error(`no connection to ${address}`));
  });
  const waiting = new Map<number, (reply: Reply) => void>();
  const listeners: ((message: Reply) => void)[] = [];
  let lastId = 0;
  socket.onmessage = (event) => {
    const message = JSON.parse(event.data) as Reply;
    if (message.id) waiting.get(message.id)?.((message.result ?? message) as Reply);
    else for (const listen of listeners) listen(message);
  };
  /** The calls and events of one tab when the socket belongs to the whole browser. */
  const talkTo = (sessionId?: string) => {
    const send: Send = (method, params = {}) =>
      new Promise((resolve) => {
        waiting.set(++lastId, resolve);
        socket.send(JSON.stringify({ id: lastId, method, params, sessionId }));
      });
    const listen: Listen = (listener) => {
      listeners.push((message) => {
        if (message.sessionId === sessionId) listener(message);
      });
    };
    return { send, listen };
  };
  return { ...talkTo(), talkTo, end: () => socket.close() };
}
type Tools = { send: Send; listen: Listen };

async function waitFor<Value>(look: () => Promise<Value | undefined>): Promise<Value> {
  const end = Date.now() + OPEN_LIMIT_MS;
  while (Date.now() < end) {
    const found = await look().catch(() => undefined);
    if (found) return found;
    await sleep(100);
  }
  throw new Error("the browser did not open in time");
}

/** The mouse, keys and screenshots of one tab, before it opens a page. */
async function control({ send, listen }: Tools) {
  const errors: string[] = [];
  let ours: number | undefined;
  listen(({ method, params = {} }) => {
    if (method === "Runtime.executionContextCreated") {
      const context = params.context as { id: number; name: string };
      if (context.name === "Music ReFrame") ours = context.id;
    }
    if (method === "Runtime.exceptionThrown") errors.push(JSON.stringify(params.exceptionDetails).slice(0, 500));
    // YouTube Music asks before it is left while songs play, and nothing goes on until that is answered.
    if (method === "Page.javascriptDialogOpening") send("Page.handleJavaScriptDialog", { accept: true });
  });
  for (const domain of ["Page", "Runtime", "Network"]) await send(`${domain}.enable`);

  const run = async (code: string, contextId?: number) => {
    const reply = await send("Runtime.evaluate", {
      expression: code,
      awaitPromise: true,
      returnByValue: true,
      contextId,
    });
    if (reply.exceptionDetails) throw new Error(JSON.stringify(reply.exceptionDetails).slice(0, 600));
    return (reply.result as { value?: unknown })?.value;
  };

  return {
    send,
    listen,
    errors,
    open: (address: string) => send("Page.navigate", { url: address }),
    /** Runs code in the page's world. */
    inPage: (code: string) => run(code),
    /** Runs code in the world of the extension. */
    inOurs: (code: string) => run(code, ours),
    size: (width: number, height: number) =>
      send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false }),
    /** Clicks at a point of the window. `modifiers` adds 1 for Alt, 2 for Ctrl, 4 for Meta and 8 for Shift. */
    async click(x: number, y: number, { count = 1, button = "left", modifiers = 0 } = {}) {
      await send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y });
      for (let clickCount = 1; clickCount <= count; clickCount++)
        for (const type of ["mousePressed", "mouseReleased"])
          await send("Input.dispatchMouseEvent", { type, x, y, button, clickCount, modifiers });
    },
    /** Presses a key named as in `KeyboardEvent.key`. A key such as Enter or an arrow needs its `keyCode` too. */
    async key(key: string, { keyCode = 0, modifiers = 0 } = {}) {
      // Chromium sends a form on the sign that Enter types.
      const typed = key === "Enter" ? "\r" : key;
      const text = typed.length === 1 && modifiers === 0 ? typed : undefined;
      const event = { key, text, modifiers, windowsVirtualKeyCode: keyCode };
      await send("Input.dispatchKeyEvent", { type: "keyDown", ...event });
      await send("Input.dispatchKeyEvent", { type: "keyUp", ...event });
    },
    async picture(file: string) {
      const { data } = await send("Page.captureScreenshot");
      writeFileSync(file, Buffer.from(data as string, "base64"));
    },
  };
}

/** Opens a Chromium of its own, signed out. `extension: null` opens the normal page without ours. */
export async function openBrowser({ extension = EXTENSION }: { extension?: string | null } = {}) {
  const profile = mkdtempSync(join(PROFILES, "music-reframe-check-"));
  const own = extension
    ? [`--load-extension=${extension}`, "--disable-features=DisableLoadExtensionCommandLineSwitch"]
    : [];
  const flags = ["--headless=new", "--mute-audio", "--window-size=1440,900", "--lang=en-US", "--no-first-run"];
  const playing = "--autoplay-policy=no-user-gesture-required";
  // With port 0 Chromium takes a free one and writes it into its profile.
  const debug = [`--user-data-dir=${profile}`, "--remote-debugging-port=0"];
  const chromium = spawn("/snap/bin/chromium", [...flags, playing, ...debug, ...own, "about:blank"], {
    stdio: "ignore",
  });
  const ended = once(chromium, "exit");
  const removeProfile = () => rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  // A check that ends by an error does not close its browser.
  const stop = () => {
    chromium.kill("SIGKILL");
    removeProfile();
  };
  process.once("exit", stop);

  const port = await waitFor(async () => readFileSync(join(profile, "DevToolsActivePort"), "utf8").split("\n")[0]);
  type Tab = { type: string; webSocketDebuggerUrl: string };
  const ask = async (path: string) => (await fetch(`http://127.0.0.1:${port}${path}`)).json();
  const tab = await waitFor(async () => ((await ask("/json")) as Tab[]).find(({ type }) => type === "page"));
  const version = (await ask("/json/version")) as Record<string, string>;

  const prepare = async (address: string) => {
    const tools = await openTools(address);
    const controls = await control(tools);
    // A headless browser gets a page without the app, and a fresh profile gets the consent page.
    await tools.send("Network.setUserAgentOverride", {
      userAgent: version["User-Agent"]?.replace("HeadlessChrome", "Chrome"),
    });
    const consent = { name: "SOCS", value: "CAI", domain: ".youtube.com", path: "/", secure: true };
    await tools.send("Network.setCookie", consent);
    return controls;
  };

  return {
    ...(await prepare(tab.webSocketDebuggerUrl)),
    async close() {
      const browser = await openTools(version.webSocketDebuggerUrl as string);
      browser.send("Browser.close");
      await ended;
      process.off("exit", stop);
      removeProfile();
    },
  };
}

async function runIn({ send }: Tools, code: string) {
  const { exceptionDetails } = await send("Runtime.evaluate", { expression: code, awaitPromise: true });
  if (exceptionDetails) throw new Error(JSON.stringify(exceptionDetails).slice(0, 600));
}

/**
 * Opens a page of the installed extension in a window of its own. Only an extension can open a split view, and any page
 * of it may.
 */
async function openHelper(chrome: Awaited<ReturnType<typeof openTools>>) {
  // Chrome derives the id of an unpacked extension from its folder: the hash of the path, with the letters a to p as digits.
  const hash = createHash("sha256").update(EXTENSION).digest("hex").slice(0, 32);
  const id = hash.replace(/./g, (digit) => String.fromCharCode(97 + Number.parseInt(digit, 16)));
  const url = `chrome-extension://${id}/manifest.json`;
  const { targetId } = await chrome.send("Target.createTarget", { url, newWindow: true, background: true });
  const { sessionId } = await chrome.send("Target.attachToTarget", { targetId, flatten: true });
  const tools = chrome.talkTo(sessionId as string);
  await waitFor(async () => {
    const { result } = await tools.send("Runtime.evaluate", { expression: "typeof chrome.tabs?.createSplit" });
    return (result as { value?: string }).value === "function" || undefined;
  }).catch(async () => {
    await chrome.send("Target.closeTarget", { targetId });
    throw new Error("the extension is not installed from dist/, or Chrome is older than 155");
  });
  return { ...tools, targetId: targetId as string };
}

/** Opens a tab in the window of the helper, in a split view with the tab of the check that is there already. */
const openBesideCode = (url: string) => `(async () => {
  const helper = await chrome.tabs.getCurrent();
  const { windowId } = helper;
  const [other] = (await chrome.tabs.query({ windowId })).filter(({ id }) => id !== helper.id);
  const tab = await chrome.tabs.create({ windowId, url: ${JSON.stringify(url)}, active: !other });
  if (!other) return;
  await chrome.tabs.createSplit([other.id, tab.id]);
  await chrome.tabs.update(other.id, { active: true });
})()`;

/**
 * Opens tabs in a window of its own in the Chrome the user is signed in with, and touches no other tab. A second tab stands
 * beside the first in a split view, since a tab behind another one draws no frames and answers to the mouse late or never.
 * The window must be visible, at least in part, while a check runs. There only the playlists the checks made can be changed. The extension is the one the
 * user installed. The user switches the access on at chrome://inspect/#remote-debugging and allows each connection.
 */
export async function openUserChrome(addressFile = CHROME_ADDRESS_FILE) {
  const [port, path] = readFileSync(addressFile, "utf8").trim().split("\n");
  const chrome = await openTools(`ws://127.0.0.1:${port}${path}`);
  mkdirSync(CHECK_FOLDER, { recursive: true });
  const made = new MadePlaylists(join(CHECK_FOLDER, "made-playlists.json"));
  const stopped: string[] = [];
  const tabs: string[] = [];
  let helper: (Tools & { targetId: string }) | undefined;

  const openTab = async () => {
    helper ??= await openHelper(chrome);
    const url = `about:blank#${crypto.randomUUID()}`;
    await runIn(helper, openBesideCode(url));
    const { targetInfos } = await chrome.send("Target.getTargets");
    const target = (targetInfos as { targetId: string; url: string }[]).find((each) => each.url === url);
    if (!target) throw new Error("Chrome did not open the tab of the check");
    const { targetId } = target;
    tabs.push(targetId);
    const { sessionId } = await chrome.send("Target.attachToTarget", { targetId, flatten: true });
    const tools = chrome.talkTo(sessionId as string);
    const controls = await control(tools);
    await guardEdits(tools.send, tools.listen, made, stopped);
    return controls;
  };

  return {
    openTab,
    /** The ids of the playlists the checks made and did not delete yet. */
    made,
    /** The requests the guard held back. */
    stopped,
    /** Closes the tabs of the check; Chrome stays open. */
    async close() {
      for (const targetId of [...tabs, ...(helper ? [helper.targetId] : [])])
        await chrome.send("Target.closeTarget", { targetId });
      chrome.end();
    },
  };
}
