import { batch, computed, type ReadonlySignal, signal } from "@preact/signals";
import type { Suggestions } from "../youtube/search.ts";
import type { Found, PlaylistInfo } from "../youtube/types.ts";

/** A pause in typing before YouTube Music is asked, so not every letter is a request. */
const TYPING_PAUSE_MS = 120;
const OWN_PLAYLISTS = 3;

export type Suggestion =
  | { kind: "own playlist"; playlist: PlaylistInfo }
  | { kind: "phrase"; phrase: string }
  | { kind: "result"; found: Found };

type Parts = {
  suggest(typed: string): Promise<Suggestions>;
  ownPlaylists(typed: string): PlaylistInfo[];
  search(typed: string): void;
  choose(suggestion: Exclude<Suggestion, { kind: "phrase" }>): void;
};

/** The search field with the suggestions below it. */
export class SearchField {
  readonly typed = signal("");
  readonly isOpen = signal(false);
  /** The suggestion the arrow keys are at; -1 while it is the field itself. */
  readonly marked = signal(-1);
  readonly suggestions: ReadonlySignal<Suggestion[]>;
  #answer = signal<Suggestions>({ phrases: [], results: [] });
  #timer: ReturnType<typeof setTimeout> | undefined;
  #parts: Parts;

  constructor(parts: Parts) {
    this.#parts = parts;
    this.suggestions = computed(() => {
      const typed = this.typed.value.trim();
      if (!typed) return [];
      const { phrases, results } = this.#answer.value;
      return [
        ...parts
          .ownPlaylists(typed)
          .slice(0, OWN_PLAYLISTS)
          .map((playlist) => ({ kind: "own playlist", playlist }) as const),
        ...phrases.map((phrase) => ({ kind: "phrase", phrase }) as const),
        ...results.map((found) => ({ kind: "result", found }) as const),
      ];
    });
  }

  type(text: string) {
    batch(() => {
      this.typed.value = text;
      this.isOpen.value = true;
      this.marked.value = -1;
    });
    clearTimeout(this.#timer);
    this.#timer = setTimeout(() => this.#suggest(text.trim()), TYPING_PAUSE_MS);
  }

  /** Moves along the suggestions; before the first and after the last one stands the field itself. */
  move(step: 1 | -1) {
    const places = this.suggestions.value.length + 1;
    this.isOpen.value = true;
    this.marked.value = ((this.marked.value + 1 + step + places) % places) - 1;
  }

  /** Runs the marked suggestion, or searches for what was typed. False when there is nothing to search for. */
  confirm(): boolean {
    const marked = this.suggestions.value[this.marked.value];
    if (marked) this.choose(marked);
    else if (this.typed.value.trim()) this.#search(this.typed.value.trim());
    else return false;
    return true;
  }

  choose(suggestion: Suggestion) {
    if (suggestion.kind === "phrase") return this.#search(suggestion.phrase);
    this.close();
    this.#parts.choose(suggestion);
  }

  close() {
    clearTimeout(this.#timer);
    batch(() => {
      this.isOpen.value = false;
      this.marked.value = -1;
    });
  }

  #search(typed: string) {
    this.typed.value = typed;
    this.close();
    this.#parts.search(typed);
  }

  async #suggest(typed: string) {
    const none = { phrases: [], results: [] };
    // Suggestions only help; without them the search itself still says what is wrong.
    const answer = typed ? await this.#parts.suggest(typed).catch(() => none) : none;
    if (typed !== this.typed.value.trim()) return;
    // The own playlists stand first and stay where they are; what follows them is replaced.
    const isStaying = this.suggestions.value[this.marked.value]?.kind === "own playlist";
    batch(() => {
      this.#answer.value = answer;
      if (!isStaying) this.marked.value = -1;
    });
  }
}
