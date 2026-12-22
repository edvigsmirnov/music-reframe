import { type App, AppProvider, useApp } from "../state/app.ts";
import { DialogView } from "./dialogs.tsx";
import { ListPane } from "./list/list-pane.tsx";
import { MenuView } from "./menu.tsx";
import { PlayerBar } from "./player-bar.tsx";
import { RightColumn } from "./right-column.tsx";
import { Sidebar } from "./sidebar.tsx";
import { Toast } from "./toast.tsx";
import { TopBar } from "./top-bar.tsx";

export function AppView({ app }: { app: App }) {
  return (
    <AppProvider value={app}>
      <Frame />
    </AppProvider>
  );
}

const inPixels = (width: number | null) => (width === null ? undefined : `${width}px`);

/** A click on a button or a link gives it no focus and ends typing, so Space goes on to play and pause. */
function keepFocus(event: MouseEvent) {
  const target = event.target as Element;
  if (!target.closest("button, a")) return;
  event.preventDefault();
  const focused = (target.getRootNode() as ShadowRoot).activeElement;
  if (focused instanceof HTMLInputElement) focused.blur();
}

function Frame() {
  const { settings, right } = useApp();
  const style = {
    "--scale": settings.textScale.value,
    "--sidebar-width": inPixels(settings.sidebarWidthPx.value),
    "--right-width": inPixels(settings.rightWidthPx.value),
    "--queue-height": inPixels(settings.queueHeightPx.value),
  };
  return (
    <div class={`frame ${settings.hasCovers.value ? "" : "no-covers"}`} style={style} onMouseDown={keepFocus}>
      <TopBar />
      <div class={`layout ${right.isShown.value ? "right-shown" : ""}`}>
        <Sidebar />
        <ListPane />
        <RightColumn />
      </div>
      <PlayerBar />
      <DialogView />
      <MenuView />
      <Toast />
    </div>
  );
}
