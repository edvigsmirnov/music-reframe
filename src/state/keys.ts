import { texts } from "../texts/texts.ts";
import type { App } from "./app.ts";

/** What the help shows. */
export const SHORTCUTS: [keys: string, meaning: string][] = [
  [texts.keyNames.togglePlaying, texts.keys.togglePlaying],
  [texts.keyNames.next, texts.keys.next],
  [texts.keyNames.previous, texts.keys.previous],
  ["S", texts.keys.shuffle],
  ["R", texts.keys.repeat],
  ["L", texts.keys.like],
  ["C", texts.keys.captions],
  ["↑ ↓", texts.keys.move],
  [texts.keyNames.extend, texts.keys.extend],
  [texts.keyNames.selectAll, texts.keys.selectAll],
  [texts.keyNames.remove, texts.keys.remove],
  [texts.keyNames.moveByDrop, texts.keys.moveByDrop],
  [texts.keyNames.play, texts.keys.play],
  [texts.keyNames.travel, texts.keys.travel],
  [texts.keyNames.backOnRight, texts.keys.backOnRight],
  [texts.keyNames.search, texts.keys.search],
  ["Q", texts.keys.queue],
  [texts.keyNames.close, texts.keys.close],
  ["?", texts.keys.showKeys],
];

const actions: Record<string, (app: App) => void> = {
  " ": ({ player }) => player.togglePlaying(),
  "Shift+ArrowRight": ({ player }) => player.next(),
  "Shift+ArrowLeft": ({ player }) => player.previous(),
  s: ({ player }) => player.toggleShuffle(),
  r: ({ player }) => player.switchRepeat(),
  l: ({ player, reactions, isSignedIn }) => {
    const song = player.song.value;
    if (song && isSignedIn) reactions.toggleLike(song, "like");
  },
  c: ({ player }) => {
    if (player.state.value.hasCaptions) player.toggleCaptions();
  },
  ArrowDown: ({ lists }) => lists.songView.value?.moveFocus(1, false),
  ArrowUp: ({ lists }) => lists.songView.value?.moveFocus(-1, false),
  "Shift+ArrowDown": ({ lists }) => lists.songView.value?.moveFocus(1, true),
  "Shift+ArrowUp": ({ lists }) => lists.songView.value?.moveFocus(-1, true),
  "Ctrl+a": ({ lists }) => lists.songView.value?.selectAll(),
  Enter: ({ lists, playView }) => {
    const view = lists.songView.value;
    if (view && view.focusedIndex() >= 0) playView(view, view.focusedIndex());
  },
  Delete: ({ editableView, removeRows }) => {
    const view = editableView.value;
    if (view) removeRows({ playlistId: view.place.id, entries: view.selectedEntries.value });
  },
  Escape: ({ lists }) => lists.songView.value?.clearSelection(),
  Backspace: ({ right }) => right.back(),
  "?": ({ dialog }) => {
    dialog.value = "keys";
  },
};

/** A letter, or a vowel sign as on Hindi keyboards, of an alphabet other than the Latin one. */
const OTHER_ALPHABET = /^(?!\p{Script=Latin})[\p{L}\p{M}]/u;

/** What the key types, or its sign on an English keyboard when it types a letter of another alphabet. */
function typedSign({ key, code, shiftKey }: KeyboardEvent): string {
  if (!OTHER_ALPHABET.test(key)) return key;
  if (code === "Slash") return shiftKey ? "?" : "/";
  return code.match(/^Key([A-Z])$/)?.[1] ?? key;
}

/** "Ctrl+a" or "Shift+ArrowUp"; Shift is left out for signs, since it is part of typing them. */
export function keyName(event: KeyboardEvent): string {
  const { ctrlKey, metaKey, altKey, shiftKey } = event;
  const key = typedSign(event);
  const isSign = key.length === 1;
  const held = [(ctrlKey || metaKey) && "Ctrl", altKey && "Alt", shiftKey && !isSign && "Shift"];
  return [...held.filter(Boolean), isSign ? key.toLowerCase() : key].join("+");
}

/** Keys that move the focus to a part of the screen. */
const goals: Record<string, (app: App, screen: ParentNode) => void> = {
  "/": focusSearch,
  "Ctrl+k": focusSearch,
  q: ({ settings, right }, screen) => {
    right.isShown.value = true;
    settings.isQueueUnfolded.value = true;
    // The rows of a folded queue take the focus only once they are drawn as unfolded.
    requestAnimationFrame(() => screen.querySelector<HTMLElement>(".queue .current")?.focus());
  },
};

function focusSearch(_: App, screen: ParentNode) {
  screen.querySelector<HTMLInputElement>(".search input")?.select();
}

/** Does what a pressed key stands for. `screen` is our screen, with the element that has the focus in it. */
export function pressKey(event: KeyboardEvent, app: App, screen: ParentNode & DocumentOrShadowRoot) {
  const focused = screen.activeElement;
  if (app.dialog.value) return;
  const name = keyName(event);
  if (app.menu.current.value) return pressKeyInMenu(event, app, focused);
  if (focused?.closest(".search") && pressKeyInSearch(name, app)) {
    event.preventDefault();
    return;
  }
  if (focused instanceof HTMLInputElement) {
    if (name === "Escape") focused.blur();
    const isCheckbox = focused.type === "checkbox";
    // A text field keeps its keys, and a slider those that move it.
    if (focused.type === "search" || (!isCheckbox && name.startsWith("Arrow"))) return;
    if (isCheckbox && name === " ") return;
  }
  const goal = goals[name];
  if (goal) {
    event.preventDefault();
    return goal(app, screen);
  }
  // The albums and artists of the library take the arrows until another part has the focus, as a list of songs does.
  const row = focused?.closest("[data-rows]") ? focused : screen.querySelector(".list [data-rows]");
  if (row instanceof HTMLElement && pressKeyOnRow(name, row)) {
    event.preventDefault();
    return;
  }
  // With the focus on a row on the right, the user does not mean the songs selected in the list.
  if (name === "Delete" && focused?.closest("[data-rows]")) return;
  const isPressingButton = focused instanceof HTMLButtonElement && (name === "Enter" || name === " ");
  const action = actions[name];
  if (!action || isPressingButton) return;
  event.preventDefault();
  // A held key repeats. That may move along songs, but not switch something on and off.
  if (event.repeat && !name.includes("Arrow")) return;
  action(app);
}

const ROW_STEPS: Record<string, 1 | -1> = { ArrowDown: 1, ArrowUp: -1 };

/** The keys for the suggestions; false for those the field keeps. */
function pressKeyInSearch(name: string, { searchField }: App): boolean {
  const step = ROW_STEPS[name];
  if (step) searchField.move(step);
  else if (name === "Escape" && searchField.isOpen.value) searchField.close();
  else return false;
  return true;
}

/** Moves along the rows of the right column or the library and acts on them; false for a key that means nothing there.
 * When `row` is the part around the rows, the first step leads to the first row. */
function pressKeyOnRow(name: string, row: HTMLElement): boolean {
  const step = ROW_STEPS[name];
  if (step !== undefined) {
    const rows = [...(row.closest("[data-rows]")?.querySelectorAll<HTMLElement>("[data-row]") ?? [])];
    // The focus can be on a button inside a row.
    rows[rows.indexOf(row.closest<HTMLElement>("[data-row]") ?? row) + step]?.focus();
    return true;
  }
  if (name !== "Enter" || !row.dataset.row) return false;
  if (row.dataset.row === "song") row.dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
  // A click on the row itself would move the focus into its checkbox.
  else if (row.dataset.row === "copy") row.querySelector("input")?.click();
  else row.click();
  return true;
}

function pressKeyInMenu(event: KeyboardEvent, { menu }: App, focused: Element | null) {
  if (event.key === "Escape") menu.close();
  if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
  event.preventDefault();
  const stops = [...(focused?.closest(".menu")?.querySelectorAll<HTMLElement>("input, button") ?? [])];
  const from = stops.indexOf(focused as HTMLElement);
  const to = from + (event.key === "ArrowDown" ? 1 : -1);
  stops[(to + stops.length) % stops.length]?.focus();
}
