import { render } from "preact";
import { browserHistory } from "./browser-history.ts";
import { lead } from "./lead.ts";
import type { PageLink } from "./page-link.ts";
import { saveFile } from "./save-file.ts";
import { isPageWindowOpen, placeVideo, type Screen } from "./screen.ts";
import type { App } from "./state/app.ts";
import type { Settings } from "./state/settings.ts";
import type { RecordStore } from "./storage/storage.ts";
import { AppView } from "./views/app.tsx";

type Parts = { screen: Screen; settings: Settings; store: RecordStore; connect: () => Promise<PageLink> };

/** Runs our interface in the browser, for the extension and any page that stands in for YouTube Music. */
export function run(parts: Parts): Promise<App | null> {
  const draw = (app: App) => render(<AppView app={app} />, parts.screen.root);
  return lead({ ...parts, history: browserHistory, placeVideo, saveFile, isPageWindowOpen, draw });
}
