import { effect, type Signal, signal } from "@preact/signals";
import type { SongPart } from "../library/song-details.ts";
import type { BlockChoice } from "../rules/blocks.ts";
import { LIKED_MUSIC } from "../rules/places.ts";
import type { PlaylistOrder } from "../rules/playlist-order.ts";
import type { ShuffleKind } from "../rules/shuffle.ts";
import { type RecordStore, Shelf } from "../storage/storage.ts";

export const TEXT_SCALES = [0.8, 0.9, 1, 1.1, 1.2, 1.35];

type SettingValues = {
  textScale: number;
  hasCovers: boolean;
  /** Which page shows when YouTube Music opens. */
  startPage: "reframe" | "normal";
  shuffleKind: ShuffleKind;
  /** Whether similar songs join when the last song of the queue plays. */
  isAutoplayOn: boolean;
  /** What the details of a song show. */
  songPart: SongPart;
  /** Kinds of lists shown with large rows. */
  largeRowLists: string[];
  /** Widths in pixels; null is the usual one, which follows the window and the text size. */
  sidebarWidthPx: number | null;
  rightWidthPx: number | null;
  /** Height in pixels of the unfolded queue below the details; null is the usual one. */
  queueHeightPx: number | null;
  /** Whether the queue stays unfolded when details stand above it. */
  isQueueUnfolded: boolean;
  /** Whether the releases of an artist show their songs. */
  areReleasesUnfolded: boolean;
  areNewestReleasesFirst: boolean;
  /** The blocks of the recommendation page in the user's order; empty until its first reading. */
  recommendedBlocks: BlockChoice[];
  playlistOrder: PlaylistOrder;
  pinnedPlaylists: string[];
  /** When each playlist was last opened, in milliseconds. */
  playlistOpenedAt: Record<string, number>;
};

const DEFAULTS: SettingValues = {
  textScale: 1,
  hasCovers: true,
  startPage: "reframe",
  shuffleKind: "spread",
  isAutoplayOn: false,
  songPart: "lyrics",
  largeRowLists: [],
  sidebarWidthPx: null,
  rightWidthPx: null,
  queueHeightPx: null,
  isQueueUnfolded: false,
  areReleasesUnfolded: false,
  areNewestReleasesFirst: true,
  recommendedBlocks: [],
  playlistOrder: "youtube",
  pinnedPlaylists: [LIKED_MUSIC],
  playlistOpenedAt: {},
};

export type Settings = { readonly [Name in keyof SettingValues]: Signal<SettingValues[Name]> };

/** Loads the settings; each change of a signal is stored. */
export async function openSettings(store: RecordStore): Promise<Settings> {
  const shelf = new Shelf<unknown>(store, "setting/", 1);
  const stored = await shelf.readMany(Object.keys(DEFAULTS));
  const settings = Object.entries(DEFAULTS).map(([name, usual]) => {
    const setting = signal(stored.has(name) ? stored.get(name) : usual);
    let loaded: unknown = setting.peek();
    effect(() => {
      if (setting.value === loaded) return;
      loaded = setting.value;
      shelf.write(name, setting.value).catch((error) => console.error(`Music ReFrame could not store ${name}:`, error));
    });
    return [name, setting];
  });
  return Object.fromEntries(settings) as Settings;
}

export function toggled<Item>(items: readonly Item[], item: Item): Item[] {
  return items.includes(item) ? items.filter((each) => each !== item) : [...items, item];
}
