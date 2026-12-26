import type { Albums } from "../library/albums.ts";
import type { Artists } from "../library/artists.ts";
import { Radio, radioOfPlaylist, radioOfSong } from "../library/radio.ts";
import type { SongLists } from "../library/song-lists.ts";
import { waitFor } from "../library/wait-for.ts";
import type { YouTubeMusic } from "../library/youtube-music.ts";
import type { Player } from "../player/player.ts";
import type { MusicPlace } from "../rules/places.ts";
import { texts } from "../texts/texts.ts";
import type { RadioStart, Song } from "../youtube/types.ts";
import type { ScreenMessages } from "./screen-messages.ts";

type Parts = {
  player: Player;
  youtube: YouTubeMusic;
  songLists: SongLists;
  albums: Albums;
  artists: Artists;
  messages: ScreenMessages;
};

/** What the user does to the queue from anywhere on screen, each with a message, since the queue can be folded. */
export class QueueActions {
  #parts: Parts;

  constructor(parts: Parts) {
    this.#parts = parts;
  }

  async add(songs: Song[], where: "next" | "end"): Promise<void> {
    const { player, messages } = this.#parts;
    const count = songs.filter(({ isAvailable }) => isAvailable).length;
    if (!count) return messages.say(texts.nothingToPlay);
    const isEmpty = player.queue.value === null;
    await player.add(songs, where);
    if (!isEmpty) messages.say(where === "next" ? texts.playingNext(count) : texts.addedToQueue(count));
  }

  /** Adds all songs of a list, which are read first when they are not known yet. */
  async addPlace(place: MusicPlace, where: "next" | "end"): Promise<void> {
    const { songLists, messages } = this.#parts;
    const list = songLists.of(place);
    await messages.holdDuring(texts.readingSongs, list.open());
    const { playlist, isComplete } = list.content.value;
    if (!playlist || !isComplete) return messages.say(texts.songsUnread);
    await this.add(
      playlist.entries.map(({ song }) => song),
      where,
    );
  }

  async clear(): Promise<void> {
    const { player, messages } = this.#parts;
    const { count, undo } = await player.clearUpcoming();
    messages.say(texts.clearedQueue(count), { label: texts.undo, run: undo });
  }

  /** A song that plays already plays on. */
  async startRadioOfSong({ videoId, title }: Song): Promise<void> {
    await this.#startRadio(title, async () => radioOfSong(videoId), videoId);
  }

  async startRadio(place: MusicPlace, title: string): Promise<void> {
    await this.#startRadio(title, () => this.#radioStart(place));
  }

  async #radioStart({ kind, id }: MusicPlace): Promise<RadioStart | null> {
    const { albums, artists } = this.#parts;
    if (kind === "playlist") return radioOfPlaylist(id);
    if (kind === "album") {
      await albums.open(id);
      const playlistId = albums.album(id).value.album?.playlistId;
      return playlistId ? radioOfPlaylist(playlistId) : null;
    }
    const artist = artists.artist(id);
    await waitFor(artist, (state) => state.artist !== null, artists.open(id));
    return artist.value.artist?.radio ?? null;
  }

  async #startRadio(title: string, findStart: () => Promise<RadioStart | null>, fromVideoId?: string) {
    const { player, youtube, messages } = this.#parts;
    const isStillWanted = player.claimStart();
    try {
      const start = await findStart();
      if (!isStillWanted()) return;
      if (!start) return messages.say(texts.noRadio(title));
      await player.playRadio(new Radio(youtube, start), { title: texts.radioOf(title), place: null }, fromVideoId);
      if (fromVideoId && player.song.value?.videoId === fromVideoId) messages.say(texts.radioFollows(title));
    } catch (error) {
      console.error("Music ReFrame could not start a radio:", error);
      messages.say(texts.noRadio(title));
    }
  }
}
