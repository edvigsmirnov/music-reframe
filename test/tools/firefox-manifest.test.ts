import assert from "node:assert/strict";
import { test } from "node:test";
import { firefoxManifest } from "../../tools/firefox-manifest.ts";

test("the manifest for Firefox names Firefox's needs in place of the Chrome version and keeps the rest", () => {
  const changed = firefoxManifest({ name: "Music ReFrame", permissions: ["storage"], minimum_chrome_version: "120" });

  assert.deepEqual(changed, {
    name: "Music ReFrame",
    permissions: ["storage"],
    browser_specific_settings: {
      gecko: {
        id: "music-reframe@music-reframe",
        strict_min_version: "153.0",
        data_collection_permissions: { required: ["searchTerms"] },
      },
    },
  });
});
