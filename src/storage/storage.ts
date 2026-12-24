/** Where records are kept: `chrome.storage.local`, or a stand-in with the same calls. */
export type RecordStore = {
  get(keys: string[]): Promise<Record<string, unknown>>;
  set(records: Record<string, unknown>): Promise<void>;
  remove(keys: string[]): Promise<void>;
};

type Versioned<Value> = { version: number; value: Value };

/** Records of one kind. A record written by another version of its form counts as missing. */
export class RecordShelf<Value> {
  #store: RecordStore;
  #prefix: string;
  #version: number;

  constructor(store: RecordStore, prefix: string, version: number) {
    this.#store = store;
    this.#prefix = prefix;
    this.#version = version;
  }

  async read(id: string): Promise<Value | null> {
    return (await this.readMany([id])).get(id) ?? null;
  }

  /** The records that exist, by their id. */
  async readMany(ids: string[]): Promise<Map<string, Value>> {
    const records = await this.#store.get(ids.map((id) => this.#prefix + id));
    const found = new Map<string, Value>();
    for (const id of ids) {
      const record = records[this.#prefix + id] as Versioned<Value> | undefined;
      if (record?.version === this.#version) found.set(id, record.value);
    }
    return found;
  }

  async write(id: string, value: Value): Promise<void> {
    const record: Versioned<Value> = { version: this.#version, value };
    await this.#store.set({ [this.#prefix + id]: record });
  }

  /** Writes a copy of what YouTube Music holds. When that fails, it is read from there again next time. */
  async writeCopy(id: string, value: Value): Promise<void> {
    await this.write(id, value).catch((error) => console.error(`Music ReFrame could not store ${id}:`, error));
  }

  /** Removes a copy of what YouTube Music held. When that fails, it only takes up space. */
  async removeCopy(id: string): Promise<void> {
    await this.#store
      .remove([this.#prefix + id])
      .catch((error) => console.error(`Music ReFrame could not remove the copy of ${id}:`, error));
  }
}
