import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { openInPage, openPageSettings } from "../../src/link/navigation.ts";

const opened: unknown[] = [];
const app = new EventTarget();
app.addEventListener("yt-navigate", (event) => opened.push((event as CustomEvent).detail));
before(() =>
  Object.assign(globalThis, { document: { querySelector: (name: string) => (name === "ytmusic-app" ? app : null) } }),
);
after(() => Reflect.deleteProperty(globalThis, "document"));

test("a place and the settings open the way a link of the page does", async () => {
  await openInPage({ browseId: "VLone" });
  await openPageSettings();
  assert.deepEqual(opened, [
    { endpoint: { browseEndpoint: { browseId: "VLone" } } },
    { endpoint: { applicationSettingsEndpoint: { hack: true } } },
  ]);
});
