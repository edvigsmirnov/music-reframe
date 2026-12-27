import { computed, type ReadonlySignal, signal } from "@preact/signals";
import type { Recommendations } from "../library/recommendations.ts";
import { type BlockChoice, homeRowOf, lastUsed, withHomeRows, withMoved, withShown } from "../rules/blocks.ts";
import type { Shelf } from "../youtube/shelves.ts";
import type { Settings } from "./settings.ts";

/** A block of the user's list; `shelves` are its rows on the home page, none for a fixed block. */
export type Block = BlockChoice & { shelves: Shelf[] };

type Parts = {
  recommendations: Pick<Recommendations, "part" | "open" | "read">;
  settings: Pick<Settings, "recommendedBlocksIn" | "recommendedBlocks">;
  /** The language of the rows of the home page. */
  language: string;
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
    const { recommendations } = parts;
    this.blocks = computed(() => {
      const shelves = Map.groupBy(recommendations.part("home").value.content ?? [], (shelf) => homeRowOf(shelf).id);
      return this.choices.map((choice) => ({ ...choice, shelves: shelves.get(choice.id) ?? [] }));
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

  /** What the user chose for the rows of this language; empty until the home page was read in it. */
  get choices(): BlockChoice[] {
    const { settings, language } = this.#parts;
    const byLanguage = settings.recommendedBlocksIn.value;
    const withoutLanguage = Object.keys(byLanguage).length ? [] : settings.recommendedBlocks.value;
    return byLanguage[language] ?? withoutLanguage;
  }

  #takeHomeRows() {
    const { recommendations, settings } = this.#parts;
    const { content } = recommendations.part("home").value;
    if (!content) return;
    const inOtherLanguage = lastUsed(Object.values(settings.recommendedBlocksIn.value));
    this.#change((choices) => withHomeRows(choices, content.map(homeRowOf), this.#now(), inOtherLanguage));
  }

  #change(change: (choices: BlockChoice[]) => BlockChoice[]) {
    const { settings, language } = this.#parts;
    const { recommendedBlocksIn } = settings;
    recommendedBlocksIn.value = { ...recommendedBlocksIn.value, [language]: change(this.choices) };
  }
}
