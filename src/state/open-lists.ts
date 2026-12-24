import { batch, computed, type ReadonlySignal, signal } from "@preact/signals";
import { addressOf, isSamePlace, type Place, placeOf } from "../rules/places.ts";
import type { DuplicatesView } from "./duplicates-view.ts";
import type { LibraryView } from "./library-view.ts";
import { ListView } from "./list-view.ts";
import type { RecommendedView } from "./recommended-view.ts";
import type { ReleasesView } from "./releases-view.ts";

/** The part of the browser the way back needs. */
export type BrowserHistory = {
  readonly address: string;
  readonly state: unknown;
  push(state: object, address: string): void;
  replace(state: unknown, address: string): void;
  back(): void;
  forward(): void;
};

type OurState = { musicReframe: number };

const positionIn = (state: unknown) => (state as Partial<OurState> | null)?.musicReframe;

/** What the middle shows: a list of songs, the albums or artists of the library, a page, or duplicates. */
export type OpenView = ListView | LibraryView | RecommendedView | ReleasesView | DuplicatesView;

/** The open list and the lists before and after it. The browser's back button moves along the same way. */
export class OpenLists {
  readonly view: ReadonlySignal<OpenView | null>;
  /** The open list when it is a list of songs. */
  readonly songView: ReadonlySignal<ListView | null>;
  readonly canGoBack: ReadonlySignal<boolean>;
  readonly canGoForward: ReadonlySignal<boolean>;
  #view = signal<OpenView | null>(null);
  #position = signal(0);
  #lastPosition = signal(0);
  #views = new Map<number, OpenView>();
  #history: BrowserHistory;
  #makeView: (place: Place) => OpenView;

  constructor(history: BrowserHistory, makeView: (place: Place) => OpenView) {
    this.#history = history;
    this.#makeView = makeView;
    this.view = this.#view;
    this.songView = computed(() => (this.#view.value instanceof ListView ? this.#view.value : null));
    this.canGoBack = computed(() => this.#position.value > 0);
    this.canGoForward = computed(() => this.#position.value < this.#lastPosition.value);
  }

  /**
   * Opens the place of the address, or `usual` when the address leads to none of our lists. After a visit to the
   * normal page the list that was open stays as it was, unless the page went to another one.
   */
  start(usual: Place | null) {
    const before = this.#view.value;
    const place = placeOf(this.#history.address) ?? before?.place ?? usual;
    const position = positionIn(this.#history.state) ?? 0;
    this.#views.clear();
    if (before) this.#views.set(position, before);
    batch(() => {
      this.#lastPosition.value = position;
      this.#goTo(position, place);
    });
    if (place) this.#history.replace({ musicReframe: position } satisfies OurState, addressOf(place));
  }

  /** Whether the middle shows this place. What the right column shows has the same form. */
  isOpen({ kind, id }: { kind: string; id: string }): boolean {
    const place = this.#view.value?.place;
    return place?.kind === kind && place.id === id;
  }

  open(place: Place) {
    const current = this.#view.value;
    if (current && isSamePlace(current.place, place)) return;
    if (!current) return this.start(place);
    const position = this.#position.value + 1;
    for (const later of [...this.#views.keys()].filter((each) => each >= position)) this.#views.delete(later);
    batch(() => {
      this.#lastPosition.value = position;
      this.#goTo(position, place);
    });
    this.#history.push({ musicReframe: position } satisfies OurState, addressOf(place));
  }

  /** Shows another place instead of the open one, so the way back leads past both. */
  replace(place: Place) {
    const position = this.#position.value;
    this.#goTo(position, place);
    this.#history.replace({ musicReframe: position } satisfies OurState, addressOf(place));
  }

  /** Goes back when the place is the one before the open one, where it is as it was left; else opens it. */
  returnTo(place: Place) {
    const before = this.#views.get(this.#position.value - 1);
    if (before && isSamePlace(before.place, place)) this.back();
    else this.open(place);
  }

  back() {
    if (this.canGoBack.value) this.#history.back();
  }

  forward() {
    if (this.canGoForward.value) this.#history.forward();
  }

  /** The browser moved to another entry of its history, by its own buttons or by ours. */
  followHistory() {
    const place = placeOf(this.#history.address);
    if (place) this.#goTo(positionIn(this.#history.state) ?? 0, place);
  }

  #goTo(position: number, place: Place | null) {
    let view = this.#views.get(position) ?? null;
    if (place && !(view && isSamePlace(view.place, place))) {
      view = this.#makeView(place);
      this.#views.set(position, view);
    }
    batch(() => {
      this.#position.value = position;
      this.#view.value = view;
    });
  }
}
