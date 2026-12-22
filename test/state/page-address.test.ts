import assert from "node:assert/strict";
import { test } from "node:test";
import { YouTubeMusic } from "../../src/library/youtube-music.ts";
import type { BrowserHistory } from "../../src/state/open-lists.ts";
import { translateAddress } from "../../src/state/page-address.ts";
import { PretendYouTube } from "../pretend/pretend-youtube.ts";

const SITE = "https://music.youtube.com";

function setUp(address: string) {
  const youtube = new PretendYouTube();
  const history = {
    address: SITE + address,
    state: { page: "its own" } as unknown,
    push: () => assert.fail("the translation makes no entry"),
    replace(state: unknown, to: string) {
      history.state = state;
      history.address = SITE + to;
    },
    back: () => assert.fail("the translation does not move"),
    forward: () => assert.fail("the translation does not move"),
  } satisfies BrowserHistory;
  return { youtube, history, translate: () => translateAddress(history, new YouTubeMusic(youtube)) };
}

const addresses: [written: string, translated: string][] = [
  ["/@OddHarbour", "/channel/UCdemo2"],
  ["/playlist?list=OLAK5uy_MPREb_demo3", "/browse/MPREb_demo3"],
  ["/playlist?list=OLAK5uy_UCdemo2", "/playlist?list=OLAK5uy_UCdemo2"],
];
for (const [written, translated] of addresses) {
  test(`the page's ${written} becomes ${translated}, with the page's state kept`, async () => {
    const { history, translate } = setUp(written);
    await translate();
    assert.deepEqual([history.address, history.state], [SITE + translated, { page: "its own" }]);
  });
}

test("an address with an id needs no request", async () => {
  const { youtube, translate } = setUp("/playlist?list=PLdemo0");
  await translate();
  assert.deepEqual(youtube.requests, []);
});

test("an address YouTube Music does not answer for stays as it is", async (context) => {
  const { youtube, history, translate } = setUp("/@OddHarbour");
  const reported = context.mock.method(console, "error", () => {});
  youtube.failNext("/navigation/resolve_url", "refuse");
  await translate();
  assert.equal(history.address, `${SITE}/@OddHarbour`);
  assert.equal(reported.mock.callCount(), 1);
});

test("an answer that comes after the browser moved on changes nothing", async () => {
  const { history, translate } = setUp("/@OddHarbour");
  const translation = translate();
  history.address = `${SITE}/playlist?list=PLdemo0`;
  await translation;
  assert.equal(history.address, `${SITE}/playlist?list=PLdemo0`);
});
