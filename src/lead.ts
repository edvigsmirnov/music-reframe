import type { PageLink } from "./page-link.ts";
import type { Screen } from "./screen.ts";
import { type App, createApp, type Surroundings } from "./state/app.ts";
import { pressKey } from "./state/keys.ts";
import { readSettingsAgain, type Settings } from "./state/settings.ts";
import type { RecordStore } from "./storage/storage.ts";
import { texts } from "./texts/texts.ts";

type Parts = Pick<Surroundings, "history" | "placeVideo" | "saveFile"> & {
  screen: Screen;
  settings: Settings;
  store: RecordStore;
  connect: () => Promise<PageLink>;
  isPageWindowOpen: () => boolean;
  /** Draws our interface on the screen. */
  draw: (app: App) => void;
};

const RELEASES_CHECK_MS = 60 * 60_000;

/** A tab can stay open for days; each check reads only the artists that were not read within a day. */
function keepReleasesFresh({ newReleases }: App) {
  newReleases.read();
  setInterval(() => newReleases.read(), RELEASES_CHECK_MS);
}

/** Shows our screen or the normal page, as the user chose, and leads from one to the other. */
export async function lead(parts: Parts): Promise<App | null> {
  const { screen, settings, store, connect, isPageWindowOpen, draw, ...surroundings } = parts;
  let app: App | null = null;
  let link: PageLink | null = null;

  /** Our screen is made at the first visit; the normal page alone costs nothing. */
  const showOurs = async () => {
    screen.show(true);
    if (app) return app.followAddress();
    try {
      // The script in the page answers one connection alone, so a later try goes on with the one that stands.
      link ??= await connect();
      const made = await createApp({ ...surroundings, link, store, settings, showNormalPage });
      draw(made);
      app = made;
      if (app.isSignedIn) keepReleasesFresh(app);
    } catch (error) {
      // The normal page always works, whatever is wrong with ours.
      showNormalPage();
      screen.sayOnPage(texts.startFailed);
      console.error("Music ReFrame could not start:", error);
    }
  };
  const showNormalPage = () => {
    screen.show(false);
    screen.offerWayBack(texts.backToOurs, texts.backToOursHint, showOurs);
  };

  // These listeners stand before those of the page, and keep from it what belongs to our screen.
  addEventListener("popstate", (event) => {
    if (!screen.isShown) return;
    event.stopImmediatePropagation();
    app?.followHistory();
  });
  for (const name of ["keydown", "keypress", "keyup"] as const) {
    const listen = (event: KeyboardEvent) => {
      if (!screen.isShown || isPageWindowOpen()) return;
      event.stopImmediatePropagation();
      if (app && name === "keydown") pressKey(event, app, screen.shadow);
    };
    addEventListener(name, listen, true);
  }

  addEventListener("beforeunload", (event) => {
    if (app?.edits.isBusy) event.preventDefault();
  });
  // Other tabs edit too, and a tab that closed can have left an edit unfinished.
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && app?.isSignedIn) app.edits.load();
  });

  // The user can have changed settings in another tab or window; before a click here the focus comes back.
  addEventListener("focus", () => readSettingsAgain(settings, store));

  if (settings.startPage.value === "normal") showNormalPage();
  else await showOurs();
  return app;
}
