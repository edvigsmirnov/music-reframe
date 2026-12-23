// Runs in the page's world. The only part of the extension that touches YouTube's page.
import { type CallMessage, type CallName, type Calls, type FromPage, PORT_MESSAGE } from "../shared/messages.ts";
import { accountKey } from "./account.ts";
import { openInPage, openPageSettings } from "./navigation.ts";
import { seek, setCaptions, setMuted, setPlaying, setVolume, watchPlayer } from "./player.ts";
import { pageQueue, setRepeatOne, setUpcoming, showPageBar, startSongs, watchSongs } from "./queue.ts";
import { request } from "./requests.ts";

const answers: { [Name in CallName]: (send: Calls[Name]["send"]) => Promise<Calls[Name]["answer"]> } = {
  request,
  accountKey,
  startSongs,
  setUpcoming,
  pageQueue,
  showPageBar,
  openInPage,
  openPageSettings,
  setPlaying,
  seek,
  setVolume,
  setMuted,
  setRepeatOne,
  setCaptions,
};

function serve(port: MessagePort) {
  const say = (message: FromPage) => port.postMessage(message);
  port.onmessage = async ({ data }: MessageEvent<CallMessage>) => {
    try {
      // Name and content of a message belong together, which the type of a single variable cannot say.
      const answer = answers[data.name] as (send: unknown) => Promise<unknown>;
      say({ id: data.id, answer: await answer(data.send) });
    } catch (error) {
      say({ id: data.id, error: error instanceof Error ? error.message : String(error) });
    }
  };
  say({ event: "connected" });
  watchPlayer(
    (state) => say({ event: "player", state }),
    (videoId) => say({ event: "songFailed", videoId }),
  );
  watchSongs((videoId) => say({ event: "song", videoId }));
}

let isServing = false;

// Added before the page's own scripts run, and stops the event, so the page never sees the port.
addEventListener("message", (event) => {
  const [port] = event.ports;
  if (event.source !== window || event.data !== PORT_MESSAGE || !port) return;
  event.stopImmediatePropagation();
  // Our side offers a port again until it hears from one; only the first one is taken.
  if (isServing) return;
  isServing = true;
  serve(port);
});
