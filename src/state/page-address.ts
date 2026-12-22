import type { YouTubeMusic } from "../library/youtube-music.ts";
import { addressOf, hasPublicName, placeOfBrowseId } from "../rules/places.ts";
import type { BrowserHistory } from "./open-lists.ts";

/**
 * Puts the browser's address into the form our lists read, when the page wrote it with the public name of an artist or
 * album. It stays as it is when YouTube Music cannot say which place it means.
 */
export async function translateAddress(history: BrowserHistory, youtube: Pick<YouTubeMusic, "browseIdAt">) {
  const { address } = history;
  if (!hasPublicName(address)) return;
  try {
    const browseId = await youtube.browseIdAt(address);
    const place = browseId && placeOfBrowseId(browseId);
    // The browser may have moved on while the answer was on its way.
    if (place && history.address === address) history.replace(history.state, addressOf(place));
  } catch (error) {
    console.error("Music ReFrame could not find the place of an address:", error);
  }
}
