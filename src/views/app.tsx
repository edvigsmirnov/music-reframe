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
  const control = target.closest("button, a");
  // A link inside a row must let the row be dragged.
  if (!control || (control.matches("a") && control.closest("[draggable=true]"))) return;
  event.preventDefault();
  const focused = (target.getRootNode() as ShadowRoot).activeElement;
  if (focused instanceof HTMLInputElement) focused.blur();
}

/**
 * A checkbox takes the focus with its click. One ticked with the mouse gives it back, so Space plays and pauses; in a
 * row the arrow keys then go on from there.
 */
function leaveCheckbox({ target, detail }: MouseEvent) {
  // A click made with the keyboard counts no presses of the mouse.
  if (detail === 0 || !(target instanceof HTMLInputElement) || target.type !== "checkbox") return;
  const row = target.closest<HTMLElement>("[data-row]");
  if (row) row.focus();
  else target.blur();
}

function Frame() {
  const { settings, right, dragging } = useApp();
  const style = {
    "--scale": settings.textScale.value,
    "--sidebar-width": inPixels(settings.sidebarWidthPx.value),
    "--right-width": inPixels(settings.rightWidthPx.value),
    "--queue-height": inPixels(settings.queueHeightPx.value),
  };
  return (
    <div
      class={`frame ${settings.hasCovers.value ? "" : "no-covers"} ${dragging.songs.value ? "dragging" : ""}`}
      style={style}
      onMouseDown={keepFocus}
      onClick={leaveCheckbox}
    >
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
