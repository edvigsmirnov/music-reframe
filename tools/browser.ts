// Opens Chromium with the built extension on the real page and hands over the mouse, keys and screenshots.
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

const EXTENSION = join(import.meta.dirname, "../dist");
// The Chromium snap may write only below its own folder.
const PROFILES = join(homedir(), "snap/chromium/common");
const OPEN_LIMIT_MS = 20_000;

type Reply = Record<string, unknown> & { id?: number; method?: string; params?: Record<string, unknown> };
export type Send = (method: string, params?: object) => Promise<Reply>;

async function openTools(address: string) {
  const socket = new WebSocket(address);
  await new Promise((resolve, reject) => {
    socket.onopen = resolve;
    socket.onerror = reject;
  });
  const waiting = new Map<number, (reply: Reply) => void>();
  const listeners: ((message: Reply) => void)[] = [];
  let lastId = 0;
  socket.onmessage = (event) => {
    const message = JSON.parse(event.data) as Reply;
    if (message.id) waiting.get(message.id)?.((message.result ?? message) as Reply);
    else for (const listen of listeners) listen(message);
  };
  const send: Send = (method, params = {}) =>
    new Promise((resolve) => {
      waiting.set(++lastId, resolve);
      socket.send(JSON.stringify({ id: lastId, method, params }));
    });
  return { send, listen: (listener: (message: Reply) => void) => listeners.push(listener) };
}

async function waitFor<Value>(look: () => Promise<Value | undefined>): Promise<Value> {
  const end = Date.now() + OPEN_LIMIT_MS;
  while (Date.now() < end) {
    const found = await look().catch(() => undefined);
    if (found) return found;
    await sleep(100);
  }
  throw new Error("Chromium did not open in time");
}

/** `extension: null` opens the normal page without ours. */
export async function openBrowser({ port, extension = EXTENSION }: { port: number; extension?: string | null }) {
  const profile = mkdtempSync(join(PROFILES, "music-reframe-check-"));
  const own = extension
    ? [`--load-extension=${extension}`, "--disable-features=DisableLoadExtensionCommandLineSwitch"]
    : [];
  const flags = ["--headless=new", "--mute-audio", "--window-size=1440,900", "--lang=en-US", "--no-first-run"];
  const playing = "--autoplay-policy=no-user-gesture-required";
  const debug = [`--user-data-dir=${profile}`, `--remote-debugging-port=${port}`];
  spawn("/snap/bin/chromium", [...flags, playing, ...debug, ...own, "about:blank"], { stdio: "ignore" });

  type Tab = { type: string; webSocketDebuggerUrl: string };
  const ask = async (path: string) => (await fetch(`http://127.0.0.1:${port}${path}`)).json();
  const tab = await waitFor(async () => ((await ask("/json")) as Tab[]).find(({ type }) => type === "page"));
  const { send, listen } = await openTools(tab.webSocketDebuggerUrl);
  const version = (await ask("/json/version")) as Record<string, string>;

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
  // A headless browser gets a page without the app, and a fresh profile gets the consent page.
  await send("Network.setUserAgentOverride", {
    userAgent: version["User-Agent"]?.replace("HeadlessChrome", "Chrome"),
  });
  const consent = { name: "SOCS", value: "CAI", domain: ".youtube.com", path: "/", secure: true };
  await send("Network.setCookie", consent);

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
    /** Presses a key named as in `KeyboardEvent.key`, with its number of old for keys that type nothing. */
    async key(key: string, { keyCode = 0, modifiers = 0 } = {}) {
      const text = key.length === 1 && modifiers === 0 ? key : undefined;
      const event = { key, text, modifiers, windowsVirtualKeyCode: keyCode };
      await send("Input.dispatchKeyEvent", { type: "keyDown", ...event });
      await send("Input.dispatchKeyEvent", { type: "keyUp", ...event });
    },
    async picture(file: string) {
      const { data } = await send("Page.captureScreenshot");
      writeFileSync(file, Buffer.from(data as string, "base64"));
    },
    async close() {
      const browser = await openTools(version.webSocketDebuggerUrl as string);
      browser.send("Browser.close");
      await sleep(1500);
      rmSync(profile, { recursive: true, force: true });
    },
  };
}
