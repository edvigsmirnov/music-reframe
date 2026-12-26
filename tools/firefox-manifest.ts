/** Older versions refuse the style sheet that `src/screen.ts` gives to the shadow root. */
export const MIN_FIREFOX = 153;

/** The manifest for Firefox, made from the one for Chrome. Mozilla signs only what has an id and names the data it collects. */
export function firefoxManifest<Manifest extends { minimum_chrome_version: string }>(manifest: Manifest) {
  const { minimum_chrome_version: _, ...shared } = manifest;
  return {
    ...shared,
    browser_specific_settings: {
      gecko: {
        id: "music-reframe@music-reframe",
        strict_min_version: `${MIN_FIREFOX}.0`,
        data_collection_permissions: { required: ["searchTerms"] },
      },
    },
  };
}
