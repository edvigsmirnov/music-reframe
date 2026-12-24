import { returningId } from "../rules/edit-steps.ts";

/**
 * What rows and playlists are called now. A row that is added gets its id from YouTube Music, and one that returns after
 * a removal gets another one than before; edits made earlier still name them by the old ids.
 *
 * YouTube Music counts the rows of each playlist anew, so a playlist that was deleted and made again has the ids of the
 * old one for other rows. An id therefore means something only together with its playlist.
 */
export class CurrentIds {
  /** The next id of each row within one playlist. A row that returned twice leads there in two steps. */
  #rows = new Map<string, Map<string, string>>();
  #playlists = new Map<string, string>();

  addRow(playlistId: string, id: string, newId: string) {
    const present = this.playlist(playlistId);
    const rows = this.#rows.get(present) ?? new Map<string, string>();
    this.#rows.set(present, rows);
    lead(rows, present === playlistId ? id : carried(playlistId, id), newId);
  }

  addPlaylist(id: string, newId: string) {
    lead(this.#playlists, id, newId);
  }

  playlist(id: string): string {
    return follow(this.#playlists, id);
  }

  row(playlistId: string, id: string): string {
    let playlist = playlistId;
    let row = follow(this.#rows.get(playlist), id);
    for (let next = this.#playlists.get(playlist); next !== undefined; next = this.#playlists.get(next)) {
      row = follow(this.#rows.get(next), carried(playlist, row));
      playlist = next;
    }
    return row;
  }
}

/** The id of a row in the playlist that took the place of its own; a planned playlist only gets its real id. */
const carried = (playlistId: string, id: string) => (playlistId.startsWith("planned") ? id : returningId(id));

function lead(ids: Map<string, string>, id: string, newId: string) {
  // The new id is the present one, whatever it stood for before.
  ids.delete(newId);
  if (id !== newId) ids.set(id, newId);
}

function follow(ids: Map<string, string> | undefined, id: string): string {
  let current = id;
  for (let next = ids?.get(id); next !== undefined; next = ids?.get(next)) current = next;
  return current;
}
