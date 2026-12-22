import { connectToPage } from "./page-link.ts";
import { run } from "./run.tsx";
import { openScreen } from "./screen.ts";
import { openSettings } from "./state/settings.ts";

const store = chrome.storage.local;

async function start() {
  const screen = openScreen();
  const settings = await openSettings(store);
  await run({ screen, settings, store, connect: connectToPage });
}

start();
