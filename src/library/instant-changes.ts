import { signal } from "@preact/signals";

type Running<Value> = { confirmed: Value; count: number; last: Promise<void> };

/** Changes that show at once and are taken back when YouTube Music refuses them. */
export class InstantChanges<Value> {
  #shown = signal<ReadonlyMap<string, Value>>(new Map());
  #running = new Map<string, Running<Value>>();

  /** What the last change of this id shows; undefined when it was never changed. */
  of(id: string): Value | undefined {
    return this.#shown.value.get(id);
  }

  /**
   * Shows `after` and sends it. Changes of one id are sent one after another, so the last one also counts for YouTube
   * Music. Throws when `send` does; then what YouTube Music confirmed last shows again, unless a later change is under way.
   */
  async make(id: string, before: Value, after: Value, send: () => Promise<void>): Promise<void> {
    const running = this.#running.get(id) ?? { confirmed: before, count: 0, last: Promise.resolve() };
    this.#running.set(id, running);
    const turn = ++running.count;
    this.#show(id, after);
    const sent = running.last.then(send);
    running.last = sent.catch(() => {});
    try {
      await sent;
      running.confirmed = after;
    } catch (error) {
      if (turn === running.count) this.#show(id, running.confirmed);
      throw error;
    } finally {
      if (turn === running.count) this.#running.delete(id);
    }
  }

  #show(id: string, value: Value) {
    this.#shown.value = new Map(this.#shown.value).set(id, value);
  }
}
