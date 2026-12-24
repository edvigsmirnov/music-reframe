import assert from "node:assert/strict";
import { test } from "node:test";
import { reasonToStop } from "../../tools/edit-guard.ts";

const made = { has: (id: unknown) => id === "PLmade" };

const allowed: [path: string, body: object | null][] = [
  ["browse", { browseId: "VLPLown" }],
  ["search", null],
  ["playlist/create", { title: "Music ReFrame test 1", privacyStatus: "PRIVATE" }],
  ["browse/edit_playlist", { playlistId: "PLmade", actions: [{ playlistPrivacy: "UNLISTED" }] }],
  ["playlist/delete", { playlistId: "PLmade" }],
];
for (const [path, body] of allowed) {
  test(`the guard lets ${path} with ${JSON.stringify(body)} through`, () => {
    assert.equal(reasonToStop(path, body, made), null);
  });
}

const stopped: [path: string, body: object | null, reason: string][] = [
  ["browse/edit_playlist", { playlistId: "PLown", actions: [] }, "the playlist was not made by a check"],
  ["browse/edit_playlist", { actions: [] }, "the playlist was not made by a check"],
  ["browse/edit_playlist", null, "its content cannot be read"],
  ["playlist/delete", { playlistId: "PLown" }, "the playlist was not made by a check"],
  [
    "browse/edit_playlist",
    { playlistId: "PLmade", actions: [{ playlistPrivacy: "PUBLIC" }] },
    "a test playlist never becomes public",
  ],
  ["playlist/create", { title: "Holidays", privacyStatus: "PRIVATE" }, "the title is not one of a test playlist"],
  ["playlist/create", { title: "Music ReFrame test 1" }, "a test playlist starts private"],
  ["like/like", { target: { videoId: "a" } }, "it is not known as a request that only reads"],
  ["subscription/subscribe", { channelIds: ["a"] }, "it is not known as a request that only reads"],
];
for (const [path, body, reason] of stopped) {
  test(`the guard stops ${path} with ${JSON.stringify(body)}`, () => {
    assert.equal(reasonToStop(path, body, made), reason);
  });
}
