import { signal } from "@preact/signals";

export type MenuEntry =
  { label: string; isChosen?: boolean; run: () => void } | { heading: string; below?: string } | "line";
export type OpenMenu = { x: number; y: number; entries: MenuEntry[] };

/** The one menu that can be open. */
export class Menu {
  readonly current = signal<OpenMenu | null>(null);

  /** Opens at the pointer, or below the button when a key pressed it. */
  open(event: MouseEvent, entries: MenuEntry[]) {
    event.preventDefault();
    event.stopPropagation();
    const byKey = event.clientX === 0 && event.clientY === 0;
    const box = (event.currentTarget as Element).getBoundingClientRect();
    this.current.value = byKey
      ? { x: box.left, y: box.bottom, entries }
      : { x: event.clientX, y: event.clientY, entries };
  }

  close() {
    this.current.value = null;
  }
}
