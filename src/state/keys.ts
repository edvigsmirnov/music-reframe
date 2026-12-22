import { texts } from "../texts/en.ts";
import type { App } from "./app.ts";

/** What the help shows. */
export const SHORTCUTS: [keys: string, meaning: string][] = [
  ["Space", texts.keys.togglePlaying],
  ["Shift + →", texts.keys.next],
  ["Shift + ←", texts.keys.previous],
  ["↑ ↓", texts.keys.move],
  ["Shift + ↑ ↓", texts.keys.extend],
  ["Ctrl + A", texts.keys.selectAll],
  ["Enter", texts.keys.play],
  ["Alt + ← →", texts.keys.travel],
  ["Esc", texts.keys.close],
  ["?", texts.keys.showKeys],
];

const actions: Record<string, (app: App) => void> = {
  " ": ({ player }) => player.togglePlaying(),
  "Shift+ArrowRight": ({ player }) => player.next(),
  "Shift+ArrowLeft": ({ player }) => player.previous(),
  ArrowDown: ({ lists }) => lists.view.value?.moveFocus(1, false),
  ArrowUp: ({ lists }) => lists.view.value?.moveFocus(-1, false),
  "Shift+ArrowDown": ({ lists }) => lists.view.value?.moveFocus(1, true),
  "Shift+ArrowUp": ({ lists }) => lists.view.value?.moveFocus(-1, true),
  "Ctrl+a": ({ lists }) => lists.view.value?.selectAll(),
  Enter: ({ lists, playView }) => {
    const view = lists.view.value;
    if (view && view.focusedIndex() >= 0) playView(view, view.focusedIndex());
  },
  Escape: ({ lists }) => lists.view.value?.clearSelection(),
  "?": ({ dialog }) => {
    dialog.value = "keys";
  },
};

/** "Ctrl+a" or "Shift+ArrowUp"; Shift is left out for signs, since it is part of typing them. */
export function keyName({ key, ctrlKey, metaKey, altKey, shiftKey }: KeyboardEvent): string {
  const isSign = key.length === 1;
  const held = [(ctrlKey || metaKey) && "Ctrl", altKey && "Alt", shiftKey && !isSign && "Shift"];
  return [...held.filter(Boolean), isSign ? key.toLowerCase() : key].join("+");
}

/** Does what a pressed key stands for. `focused` is the element with the focus inside our screen. */
export function pressKey(event: KeyboardEvent, app: App, focused: Element | null) {
  if (app.dialog.value) return;
  const name = keyName(event);
  if (app.menu.current.value) return pressKeyInMenu(event, app, focused);
  if (focused instanceof HTMLInputElement) {
    if (name === "Escape") focused.blur();
    // A text field keeps its keys, and a slider those that move it.
    if (focused.type === "search" || name.startsWith("Arrow")) return;
  }
  const isPressingButton = focused instanceof HTMLButtonElement && (name === "Enter" || name === " ");
  const action = actions[name];
  if (!action || isPressingButton) return;
  event.preventDefault();
  action(app);
}

function pressKeyInMenu(event: KeyboardEvent, { menu }: App, focused: Element | null) {
  if (event.key === "Escape") menu.close();
  if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
  event.preventDefault();
  const buttons = [...(focused?.closest(".menu")?.querySelectorAll("button") ?? [])];
  const from = buttons.indexOf(focused as HTMLButtonElement);
  const to = from + (event.key === "ArrowDown" ? 1 : -1);
  buttons[(to + buttons.length) % buttons.length]?.focus();
}
