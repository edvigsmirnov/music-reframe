import { batch, computed, type ReadonlySignal, signal } from "@preact/signals";
import { addressOf, isSamePlace, type Place, placeOf } from "../rules/places.ts";
import type { ListView } from "./list-view.ts";

/** The part of the browser the way back needs. */
export type BrowserHistory = {
  readonly address: string;
  readonly state: unknown;
  push(state: object, address: string): void;
  replace(state: object, address: string): void;
  back(): void;
  forward(): void;
};

type OurState = { musicReframe: number };

const positionIn = (state: unknown) => (state as Partial<OurState> | null)?.musicReframe;

/** The open list and the lists before and after it. The browser's back button moves along the same way. */
export class OpenLists {
  readonly view: ReadonlySignal<ListView | null>;
  readonly canGoBack: ReadonlySignal<boolean>;
  readonly canGoForward: ReadonlySignal<boolean>;
  #view = signal<ListView | null>(null);
  #position = signal(0);
  #lastPosition = signal(0);
  #views = new Map<number, ListView>();
  #history: BrowserHistory;
  #makeView: (place: Place) => ListView;

  constructor(history: BrowserHistory, makeView: (place: Place) => ListView) {
    this.#history = history;
    this.#makeView = makeView;
    this.view = this.#view;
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
