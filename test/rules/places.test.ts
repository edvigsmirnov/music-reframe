import assert from "node:assert/strict";
import { test } from "node:test";
import { addressOf, placeOf } from "../../src/rules/places.ts";

const addresses: [address: string, id: string | null][] = [
  ["https://music.youtube.com/playlist?list=PLone", "PLone"],
  ["https://music.youtube.com/browse/VLPLone", "PLone"],
  ["https://music.youtube.com/browse/MPREone", null],
  ["https://music.youtube.com/playlist", null],
  ["https://music.youtube.com/", null],
];
for (const [address, id] of addresses) {
  test(`${address} leads to ${id ?? "no list of ours"}`, () => {
    assert.deepEqual(placeOf(address), id && { kind: "playlist", id });
  });
}

test("the address made for a place leads back to it", () => {
  const place = { kind: "playlist", id: "PL a&b" } as const;
  assert.deepEqual(placeOf(`https://music.youtube.com${addressOf(place)}`), place);
});
