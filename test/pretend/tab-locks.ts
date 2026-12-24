type Holder = { name: string; tab: object; letGo(): void };

/** The Web Locks of a browser in which a test can close tabs: that releases all a tab holds, as in Chrome. */
export class BrowserLocks {
  #held: Holder[] = [];
  #waiting: { name: string; tab: object; begin(): void }[] = [];

  /** The locks as one tab sees them; `close` is what closing the tab does. */
  openTab(): { locks: LockManager; close: () => void } {
    const tab = {};
    const request = (name: string, run: () => Promise<unknown>) =>
      new Promise((resolve, reject) => {
        const begin = () => {
          const holder = { name, tab, letGo: () => this.#release(holder) };
          this.#held.push(holder);
          run().then(resolve, reject).finally(holder.letGo);
        };
        this.#waiting.push({ name, tab, begin });
        this.#beginNext();
      });
    const query = async () => ({ held: this.#held.map(({ name }) => ({ name })), pending: [] });
    const close = () => {
      this.#waiting = this.#waiting.filter((each) => each.tab !== tab);
      for (const holder of this.#held.filter((each) => each.tab === tab)) holder.letGo();
    };
    return { locks: { request, query } as unknown as LockManager, close };
  }

  #release(holder: Holder) {
    this.#held = this.#held.filter((each) => each !== holder);
    this.#beginNext();
  }

  #beginNext() {
    const index = this.#waiting.findIndex(({ name }) => !this.#held.some((each) => each.name === name));
    const [next] = index < 0 ? [] : this.#waiting.splice(index, 1);
    next?.begin();
  }
}
