import { signal } from "@preact/signals";

const SHOWN_MS = 2500;
const SHOWN_WITH_BUTTON_MS = 6000;

export type MessageButton = { label: string; run: () => void };
export type Message = { text: string; buttons: MessageButton[] };

/** One short message at the bottom of the screen; the next one takes its place. */
export class ScreenMessages {
  readonly current = signal<Message | null>(null);
  #timer: ReturnType<typeof setTimeout> | undefined;

  say(text: string, ...buttons: MessageButton[]) {
    this.hold(text, ...buttons);
    this.#timer = setTimeout(() => this.close(), buttons.length ? SHOWN_WITH_BUTTON_MS : SHOWN_MS);
  }

  /** Shows a message about something that goes on; it stays until the next message. */
  hold(text: string, ...buttons: MessageButton[]) {
    clearTimeout(this.#timer);
    this.current.value = { text, buttons };
  }

  /** Shows a message until `going` ends, unless another message takes its place before. */
  async holdDuring<Result>(text: string, going: Promise<Result>): Promise<Result> {
    this.hold(text);
    const shown = this.current.value;
    try {
      return await going;
    } finally {
      if (this.current.value === shown) this.close();
    }
  }

  close() {
    this.current.value = null;
  }
}
