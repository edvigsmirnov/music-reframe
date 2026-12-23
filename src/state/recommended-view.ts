import { computed, type ReadonlySignal, signal } from "@preact/signals";
import type { Recommendations } from "../library/recommendations.ts";
import { type BlockChoice, homeRowOf, withHomeRows, withMoved, withShown } from "../rules/blocks.ts";
import type { Shelf } from "../youtube/shelves.ts";
import type { Settings } from "./settings.ts";

/** A block of the user's list; `shelves` are its rows on the home page, none for a fixed block. */
export type Block = BlockChoice & { shelves: Shelf[] };

type Parts = {
  recommendations: Pick<Recommendations, "part" | "open" | "read">;
  settings: Pick<Settings, "recommendedBlocks">;
};

/** The opened page of recommendations with what the user set in it, kept for the way back. */
export class RecommendedView {
  readonly place = { kind: "page", id: "recommended" } as const;
  /** All blocks in the user's order, hidden ones and rows the home page lacks today included. */
  readonly blocks: ReadonlySignal<Block[]>;
  /** The blocks the page shows. */
  readonly shown: ReadonlySignal<Block[]>;
  /** Whether the list of blocks shows instead of the blocks. */
  readonly isChoosing = signal(false);
  /** Shelves that show all they have, not the first few. */
  readonly unfolded = signal<readonly string[]>([]);
  scrollTop = 0;
  #parts: Parts;
  #now: () => number;

  constructor(parts: Parts, now: () => number = Date.now) {
    this.#parts = parts;
    this.#now = now;
    const { recommendations, settings } = parts;
    this.blocks = computed(() => {
      const shelves = Map.groupBy(recommendations.part("home").value.content ?? [], (shelf) => homeRowOf(shelf).id);
      return settings.recommendedBlocks.value.map((choice) => ({ ...choice, shelves: shelves.get(choice.id) ?? [] }));
    });
    this.shown = computed(() => this.blocks.value.filter(({ isShown }) => isShown));
  }

  async open(): Promise<void> {
    await this.#parts.recommendations.open("home");
    this.#takeHomeRows();
  }

  /** Reads the home page again, and the other parts the page shows. */
  async read(): Promise<void> {
    const { recommendations } = this.#parts;
    const isShown = (id: string) => this.shown.value.some((block) => block.id === id);
    const others = (["charts", "moods"] as const).filter(isShown);
    await Promise.all((["home", ...others] as const).map((part) => recommendations.read(part)));
    this.#takeHomeRows();
  }

  setShown(id: string, isShown: boolean) {
    this.#change((choices) => withShown(choices, id, isShown));
  }

  move(id: string, offset: -1 | 1) {
    this.#change((choices) => withMoved(choices, id, offset));
  }

  /** Puts all blocks back as they were, for the way back from a change. */
  restore(choices: BlockChoice[]) {
    this.#change(() => choices);
  }

  get choices(): BlockChoice[] {
    return this.#parts.settings.recommendedBlocks.value;
  }

  #takeHomeRows() {
    const { content } = this.#parts.recommendations.part("home").value;
    if (content) this.#change((choices) => withHomeRows(choices, content.map(homeRowOf), this.#now()));
  }

  #change(change: (choices: BlockChoice[]) => BlockChoice[]) {
    const { recommendedBlocks } = this.#parts.settings;
    recommendedBlocks.value = change(recommendedBlocks.value);
  }
}
