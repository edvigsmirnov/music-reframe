import { computed, type ReadonlySignal, signal } from "@preact/signals";
import type { LibraryState } from "../library/library-places.ts";
import { matches } from "../rules/matching.ts";
import type { GroupSection } from "../rules/places.ts";
import type { FoundPlace } from "../youtube/types.ts";

/** The opened albums or artists of the library with what the user set in them, kept for the way back. */
export class LibraryView {
  readonly place: { kind: "library"; id: GroupSection };
  readonly content: ReadonlySignal<LibraryState>;
  /** Reads the list again from YouTube Music. */
  readonly read: () => Promise<void>;
  readonly filter = signal("");
  /** The filtered places. */
  readonly shown: ReadonlySignal<FoundPlace[]>;
  scrollTop = 0;

  constructor(place: LibraryView["place"], content: ReadonlySignal<LibraryState>, read: () => Promise<void>) {
    this.place = place;
    this.content = content;
    this.read = read;
    this.shown = computed(() => {
      const places = content.value.places ?? [];
      const typed = this.filter.value;
      return typed.trim() ? places.filter((each) => matches(typed, placeText(each))) : places;
    });
  }
}

/** What the filter looks through: an album by its title and artists, an artist by the name. */
const placeText = (found: FoundPlace) =>
  found.kind === "album"
    ? [found.album.title, ...found.album.artists.map(({ name }) => name)].join(" ")
    : found.item.name;
