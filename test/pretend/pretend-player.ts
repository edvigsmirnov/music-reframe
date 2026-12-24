import type { Calls, PageEvent, PageQueue, PlayerState } from "../../src/shared/messages.ts";
import { queueItem } from "./answers.ts";
import type { DemoMusic, DemoSong } from "./music.ts";

/** Stands in for the page's player: silent, with a clock that `pass` moves. */
export class PretendPlayer {
  /** What the page's queue holds and which song plays; empty until something was started. */
  songs: DemoSong[] = [];
  index = -1;
  repeatMode: PageQueue["repeatMode"] = "NONE";
  tell: (event: PageEvent) => void = () => {};
  #music: DemoMusic;
  #state: PlayerState = {
    isPlaying: false,
    isAd: false,
    seconds: 0,
    durationSeconds: 0,
    volumePercent: 70,
    isMuted: false,
    hasCaptions: false,
    areCaptionsOn: false,
  };

  constructor(music: DemoMusic) {
    this.#music = music;
  }

  startSongs({ videoIds }: Calls["startSongs"]["send"]): null {
    this.songs = [...this.songs.slice(0, this.index + 1), ...this.#find(videoIds)];
    this.index++;
    this.#begin();
    return null;
  }

  setUpcoming({ playing, videoIds }: Calls["setUpcoming"]["send"]): boolean {
    if (this.songs[this.index]?.id !== playing) return false;
    this.songs = [...this.songs.slice(0, this.index + 1), ...this.#find(videoIds)];
    return true;
  }

  pageQueue(): Calls["pageQueue"]["answer"] {
    return { items: JSON.stringify(this.songs.map(queueItem)), index: this.index, repeatMode: this.repeatMode };
  }

  change(state: Partial<PlayerState>): null {
    this.#state = { ...this.#state, ...state };
    this.tell({ event: "player", state: this.#state });
    return null;
  }

  setRepeatOne(isOn: boolean): null {
    this.repeatMode = isOn ? "ONE" : "NONE";
    return null;
  }

  /** Lets the playing song go on, and the next one start at its end. */
  pass(seconds: number) {
    if (!this.#state.isPlaying || this.#state.isAd) return;
    const now = this.#state.seconds + seconds;
    if (now < this.#state.durationSeconds) this.change({ seconds: now });
    else if (this.repeatMode === "ONE") this.change({ seconds: 0 });
    else if (this.songs[this.index + 1]) this.goTo(this.index + 1);
    else this.change({ isPlaying: false, seconds: this.#state.durationSeconds });
  }

  /** The page goes to another song by itself, as at the end of one or by a media key. */
  goTo(index: number) {
    this.index = index;
    const song = this.songs[index];
    if (!song) throw new Error(`the pretend player has no song at ${index}`);
    this.tell({ event: "song", videoId: song.id });
    this.#begin();
  }

  #begin() {
    const song = this.songs[this.index];
    const hasCaptions = song?.id.endsWith("-video") ?? false;
    this.change({ isPlaying: true, seconds: 0, durationSeconds: song?.seconds ?? 0, hasCaptions });
  }

  #find(videoIds: string[]): DemoSong[] {
    return videoIds.map((id) => {
      const song = [...this.#music.songs, ...this.#music.videos].find((each) => each.id === id);
      if (!song) throw new Error(`the pretend YouTube Music has no song ${id}`);
      return song;
    });
  }
}
