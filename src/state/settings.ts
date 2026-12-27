import { batch, effect, type Signal, signal } from "@preact/signals";
import type { SongPart } from "../library/song-details.ts";
import type { BlockChoice } from "../rules/blocks.ts";
import { LIKED_MUSIC } from "../rules/places.ts";
import type { PlaylistOrder } from "../rules/playlist-order.ts";
import type { ShuffleKind } from "../rules/shuffle.ts";
import { RecordShelf, type RecordStore } from "../storage/storage.ts";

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
  /**
   * By the language of YouTube Music, whose rows have no other name than their title: the blocks of the recommendation
   * page in the user's order.
   */
  recommendedBlocksIn: Record<string, BlockChoice[]>;
  /** Blocks stored without a language. They stand in until `recommendedBlocksIn` has a list; nothing writes them. */
  recommendedBlocks: BlockChoice[];
  playlistOrder: PlaylistOrder;
  pinnedPlaylists: string[];
  /** By the key of each account: when its playlists were last opened, in milliseconds. */
  playlistOpenedAt: Record<string, Record<string, number>>;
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
  recommendedBlocksIn: {},
  recommendedBlocks: [],
  playlistOrder: "youtube",
  pinnedPlaylists: [LIKED_MUSIC],
  playlistOpenedAt: {},
};

export type Settings = { readonly [Name in keyof SettingValues]: Signal<SettingValues[Name]> };

const settingsIn = (store: RecordStore) => new RecordShelf<unknown>(store, "setting/", 1);

/** Loads the settings; each change of a signal is stored. */
export async function openSettings(store: RecordStore): Promise<Settings> {
  const shelf = settingsIn(store);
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

/**
 * Takes over what other tabs stored meanwhile. A tab stores a list as a whole, so without this its next change would
 * undo theirs. A setting changed here while the stored ones are read stays.
 */
export async function readSettingsAgain(settings: Settings, store: RecordStore): Promise<void> {
  const before = Object.entries(settings).map(([name, setting]) => {
    return { name, setting: setting as Signal<unknown>, value: setting.peek() as unknown };
  });
  const stored = await settingsIn(store).readMany(before.map(({ name }) => name));
  batch(() => {
    for (const { name, setting, value } of before) {
      if (!stored.has(name) || setting.peek() !== value) continue;
      const storedValue = stored.get(name);
      if (JSON.stringify(storedValue) !== JSON.stringify(value)) setting.value = storedValue;
    }
  });
}

export function toggled<Item>(items: readonly Item[], item: Item): Item[] {
  return items.includes(item) ? items.filter((each) => each !== item) : [...items, item];
}
