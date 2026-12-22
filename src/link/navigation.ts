import { whenReady } from "./when-ready.ts";

/** Goes somewhere the way a link of the page does. */
async function navigate(endpoint: object): Promise<null> {
  const app = await whenReady(() => document.querySelector("ytmusic-app"));
  app.dispatchEvent(new CustomEvent("yt-navigate", { bubbles: true, composed: true, detail: { endpoint } }));
  return null;
}

export const openInPage = ({ playlistId }: { playlistId: string }) =>
  navigate({ browseEndpoint: { browseId: `VL${playlistId}` } });

export const openPageSettings = () => navigate({ applicationSettingsEndpoint: { hack: true } });
