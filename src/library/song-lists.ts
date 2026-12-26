import { computed, type ReadonlySignal } from "@preact/signals";
import { browseIdOf, type SongPlace } from "../rules/places.ts";
import type { Song } from "../youtube/types.ts";
import type { Albums } from "./albums.ts";
import type { Artists } from "./artists.ts";
import type { Playlist, PlaylistState, Playlists } from "./playlists.ts";
import { waitFor } from "./wait-for.ts";

/** The songs of a place, whatever kind it is, in the form of a playlist. */
export type SongList = {
  readonly content: ReadonlySignal<PlaylistState>;
  /** Shows what is known and reads the rest. */
  open(): Promise<void>;
  /** Opens it and waits only until its first songs are there, or until it could not be read. */
  openStart(): Promise<void>;
  /** Reads it again from YouTube Music. */
  read(): Promise<void>;
};

const NOTHING_YET: PlaylistState = { playlist: null, isComplete: false, problem: null };

type Head = Pick<Playlist, "id" | "title" | "cover">;

/** A list that is no playlist: nobody edits it, and its rows are named by song and position. */
function asPlaylist({ id, title, cover }: Head, songs: Song[]): Playlist {
  const entries = songs.map((song, index) => ({ entryId: `${song.videoId}#${index}`, song }));
  return {
    id,
    title,
    cover,
    isOwn: false,
    privacy: null,
    description: "",
    collaborators: null,
    songCount: songs.length,
    entries,
  };
}

export class SongLists {
  #playlists: Playlists;
  #albums: Albums;
  #artists: Artists;

  constructor(playlists: Playlists, albums: Albums, artists: Artists) {
    this.#playlists = playlists;
    this.#albums = albums;
    this.#artists = artists;
  }

  of(place: SongPlace): SongList {
    if (place.kind === "library") return this.#playlist(browseIdOf(place));
    return { playlist: this.#playlist, album: this.#album, artist: this.#artist }[place.kind](place.id);
  }

  /** All songs of a place, read first when they are not known yet; none when a part of them cannot be read. */
  async songsOf(place: SongPlace): Promise<Song[]> {
    const { content, open } = this.of(place);
    await open();
    const { playlist, isComplete } = content.value;
    return playlist && isComplete ? playlist.entries.map(({ song }) => song) : [];
  }

  #playlist = (id: string): SongList => ({
    content: this.#playlists.playlist(id),
    open: () => this.#playlists.open(id),
    openStart: () => this.#playlists.openStart(id),
    read: () => this.#playlists.read(id),
  });

  #album = (id: string): SongList => {
    const content = computed((): PlaylistState => {
      const { album, problem } = this.#albums.album(id).value;
      return { playlist: album && asPlaylist(album, album.songs), isComplete: album !== null, problem };
    });
    const open = () => this.#albums.open(id);
    const openStart = () => waitFor(this.#albums.album(id), ({ album }) => album !== null, open());
    return { content, open, openStart, read: () => this.#albums.read(id) };
  };

  /** All songs of an artist are a playlist YouTube Music keeps; an artist with few songs has only the top ones. */
  #artist = (id: string): SongList => {
    const allSongsId = () => this.#artists.artist(id).value.artist?.allSongsId;
    const content = computed((): PlaylistState => {
      const { artist, problem } = this.#artists.artist(id).value;
      if (!artist) return { ...NOTHING_YET, problem };
      if (!artist.allSongsId) {
        return {
          playlist: asPlaylist({ id, title: artist.name, cover: artist.cover }, artist.topSongs),
          isComplete: true,
          problem,
        };
      }
      const state = this.#playlists.playlist(artist.allSongsId).value;
      return { ...state, playlist: state.playlist && { ...state.playlist, title: artist.name } };
    });
    // The first answer names the playlist; the full lists of releases, which arrive after it, are not needed here.
    const untilNamed = (reading: Promise<void>) =>
      waitFor(this.#artists.artist(id), ({ artist }) => artist !== null, reading);
    const withSongs = async (readingArtist: Promise<void>, go: (allSongsId: string) => Promise<void>) => {
      await untilNamed(readingArtist);
      const named = allSongsId();
      await Promise.all([readingArtist, named && go(named)]);
      // A stored artist can be older than the playlist.
      const renamed = allSongsId();
      if (renamed && renamed !== named) await go(renamed);
    };
    return {
      content,
      open: () => withSongs(this.#artists.open(id), (songs) => this.#playlists.open(songs)),
      openStart: async () => {
        await untilNamed(this.#artists.open(id));
        const songs = allSongsId();
        if (songs) await this.#playlists.openStart(songs);
      },
      read: () => withSongs(this.#artists.read(id), (songs) => this.#playlists.read(songs)),
    };
  };
}
