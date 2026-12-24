import type { RecordStore } from "../src/storage/storage.ts";

/** Keeps records as text, as the browser's storage does, so nobody holds a part of a stored record. */
export class MemoryStore implements RecordStore {
  readonly #records = new Map<string, string>();

  async get(keys: string[]): Promise<Record<string, unknown>> {
    const found = keys.filter((key) => this.#records.has(key));
    return Object.fromEntries(found.map((key) => [key, JSON.parse(this.#records.get(key) as string)]));
  }

  async set(records: Record<string, unknown>): Promise<void> {
    for (const [key, record] of Object.entries(records)) this.#records.set(key, JSON.stringify(record));
  }

  async remove(keys: string[]): Promise<void> {
    for (const key of keys) this.#records.delete(key);
  }
}
