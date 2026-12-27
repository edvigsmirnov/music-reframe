import type { Playlist, Playlists } from "../library/playlists.ts";
import { dayAt } from "../rules/days.ts";
import { playlistTable } from "../rules/playlist-table.ts";
import { texts } from "../texts/texts.ts";
import { isDeletedVideo } from "../youtube/song.ts";
import type { ScreenMessages } from "./screen-messages.ts";

export type SaveFile = (name: string, table: string) => void;

type Parts = {
  playlists: Pick<Playlists, "list" | "playlist" | "open" | "refreshList">;
  messages: ScreenMessages;
  saveFile: SaveFile;
};

/** Copies of playlists as files for spreadsheets and other services. */
export class PlaylistFiles {
  #parts: Parts;

  constructor(parts: Parts) {
    this.#parts = parts;
  }

  /** Saves one playlist with the changes under way. */
  async save(playlistId: string): Promise<void> {
    const { messages, saveFile } = this.#parts;
    const playlist = await messages.holdDuring(texts.readingSongs, this.#read(playlistId));
    if (!playlist) return messages.say(texts.playlistNotSaved);
    saveFile(`${playlist.title}.csv`, playlistTable([playlist], isDeletedVideo));
    messages.say(texts.savedToFile(playlist.title));
  }

  /** Saves all playlists of the sidebar in one file, and says how many of them could not be read. */
  async saveAll(): Promise<void> {
    const { playlists, messages, saveFile } = this.#parts;
    messages.hold(texts.readingAllPlaylists);
    await playlists.refreshList();
    const ids = playlists.list.value?.map(({ id }) => id) ?? [];
    const whole: Playlist[] = [];
    for (const id of ids) {
      const playlist = await this.#read(id);
      if (playlist) whole.push(playlist);
    }
    if (!whole.length) return messages.say(texts.playlistNotSaved);
    saveFile(texts.allPlaylistsFile(dayAt(Date.now())), playlistTable(whole, isDeletedVideo));
    // An empty playlist has no row in the file.
    const filledCount = whole.filter(({ entries }) => entries.length).length;
    messages.say(texts.savedAllToFile(filledCount, ids.length - whole.length));
  }

  /** Null when it cannot be read: its stored copy could be out of date. */
  async #read(id: string): Promise<Playlist | null> {
    const { playlists } = this.#parts;
    await playlists.open(id);
    const { playlist, isComplete, problem } = playlists.playlist(id).value;
    return isComplete && !problem ? playlist : null;
  }
}
