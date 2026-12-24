import type { Playlist } from "./playlists.ts";

const stateOf = ({ title, privacy, entries }: Playlist) =>
  JSON.stringify([title, privacy, ...entries.map(({ entryId }) => entryId)]);

/**
 * Recognises a playlist that reads as it was before an edit although it showed the edit already: YouTube Music answers
 * from several copies, and they do not all change at once.
 */
export class OutdatedReadings {
  #lagMs: number;
  /** The state each playlist was accepted in last. */
  #accepted = new Map<string, string>();
  /** When another state took the place of a state, by playlist and state. */
  #replacedAt = new Map<string, Map<string, number>>();

  /** `lagMs`: for this long a copy can stay behind. */
  constructor(lagMs: number) {
    this.#lagMs = lagMs;
  }

  accept(playlist: Playlist, now: number) {
    const state = stateOf(playlist);
    const before = this.#accepted.get(playlist.id);
    if (before === state) return;
    this.#accepted.set(playlist.id, state);
    const replaced = [...(this.#replacedAt.get(playlist.id) ?? [])].filter(([, at]) => now - at < this.#lagMs);
    if (before !== undefined) replaced.push([before, now]);
    this.#replacedAt.set(playlist.id, new Map(replaced));
  }

  includes(playlist: Playlist, now: number): boolean {
    const state = stateOf(playlist);
    if (state === this.#accepted.get(playlist.id)) return false;
    const replacedAt = this.#replacedAt.get(playlist.id)?.get(state);
    return replacedAt !== undefined && now - replacedAt < this.#lagMs;
  }
}
