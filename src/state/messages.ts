import { signal } from "@preact/signals";

const SHOWN_MS = 2500;
const SHOWN_WITH_BUTTON_MS = 6000;

export type Message = { text: string; button?: { label: string; run: () => void } };

/** One short message at the bottom of the screen; the next one takes its place. */
export class Messages {
  readonly current = signal<Message | null>(null);
  #timer: ReturnType<typeof setTimeout> | undefined;

  say(text: string, button?: Message["button"]) {
    this.current.value = { text, button };
    clearTimeout(this.#timer);
    this.#timer = setTimeout(() => this.close(), button ? SHOWN_WITH_BUTTON_MS : SHOWN_MS);
  }

  close() {
    this.current.value = null;
  }
}
