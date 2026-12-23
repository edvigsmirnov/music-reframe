import { computed, type ReadonlySignal, signal } from "@preact/signals";
import type { NewReleases, Release } from "../library/new-releases.ts";

type ReleasesSource = Pick<NewReleases, "releases" | "unseen" | "markSeen">;

/** The opened page of new releases with what the user set in it, kept for the way back. */
export class ReleasesView {
  readonly place = { kind: "page", id: "releases" } as const;
  readonly chosenKind = signal<string | null>(null);
  readonly kinds: ReadonlySignal<string[]>;
  /** The kind of release that shows, in YouTube's own word; null shows all, also when nothing of the chosen kind is left. */
  readonly shownKind: ReadonlySignal<string | null>;
  readonly shown: ReadonlySignal<Release[]>;
  /** The releases that were new when this page showed them first. */
  readonly newIds: ReadonlySignal<ReadonlySet<string>>;
  scrollTop = 0;
  #newIds = signal<ReadonlySet<string>>(new Set());
  #newReleases: ReleasesSource;

  constructor(newReleases: ReleasesSource) {
    this.#newReleases = newReleases;
    this.newIds = this.#newIds;
    this.kinds = computed(() => [
      ...new Set(newReleases.releases.value.flatMap(({ album }) => (album.kind ? [album.kind] : []))),
    ]);
    this.shownKind = computed(() => this.kinds.value.find((kind) => kind === this.chosenKind.value) ?? null);
    this.shown = computed(() => {
      const kind = this.shownKind.value;
      return newReleases.releases.value.filter(({ album }) => kind === null || album.kind === kind);
    });
  }

  /** The new ones keep their mark on this page and count as seen from now on. */
  takeUnseen() {
    const unseen = this.#newReleases.unseen.value.map(({ album }) => album.id);
    if (!unseen.length) return;
    this.#newIds.value = new Set([...this.#newIds.peek(), ...unseen]);
    this.#newReleases.markSeen();
  }
}
