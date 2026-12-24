import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { accountKey } from "../../src/link/account.ts";

/** Gives the page these settings, with the part that shows they have all arrived. */
function setPage(settings: Record<string, unknown>) {
  const all: Record<string, unknown> = { INNERTUBE_CONTEXT: {}, ...settings };
  Object.assign(globalThis, { window: { ytcfg: { get: (name: string) => all[name] } } });
}
afterEach(() => Reflect.deleteProperty(globalThis, "window"));

test("a signed-in account is named by the page's id for its data", async () => {
  setPage({ LOGGED_IN: true, DATASYNC_ID: "account||" });
  assert.equal(await accountKey(), "account||");
});

test("nobody signed in has no key, whatever id the page names", async () => {
  setPage({ LOGGED_IN: false, DATASYNC_ID: "visitor||" });
  assert.equal(await accountKey(), null);
});

for (const id of [undefined, ""]) {
  test(`a signed-in account with the id ${JSON.stringify(id)} is an error, not a visitor`, async () => {
    setPage({ LOGGED_IN: true, DATASYNC_ID: id });
    await assert.rejects(accountKey(), /does not name the signed-in account/);
  });
}

test("the account is read only once the page has its settings", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  Object.assign(globalThis, { window: { ytcfg: { get: () => undefined } } });
  const key = accountKey();
  setPage({ LOGGED_IN: true, DATASYNC_ID: "account||" });
  t.mock.timers.tick(30);
  assert.equal(await key, "account||");
});
