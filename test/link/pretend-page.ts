/** The page's own player: what the calls set on it, and its events. */
export class PretendMoviePlayer {
  video = { paused: true };
  isAd = false;
  position = 0;
  volume = 50;
  isSilent = false;
  hasSubtitles = false;
  videoId: string | undefined = "playing";
  readonly #listeners = new Map<string, () => void>();

  querySelector = () => this.video;
  classList = { contains: (name: string) => name === "ad-showing" && this.isAd };
  playVideo = () => this.#play(true);
  pauseVideo = () => this.#play(false);
  seekTo = (seconds: number) => {
    this.position = seconds;
  };
  getCurrentTime = () => this.position;
  getDuration = () => 200;
  getVolume = () => this.volume;
  setVolume = (percent: number) => {
    this.volume = percent;
    this.fire("onVolumeChange");
  };
  isMuted = () => this.isSilent;
  mute = () => this.#silence(true);
  unMute = () => this.#silence(false);
  getVideoData = () => ({ video_id: this.videoId });
  isSubtitlesOn = () => this.hasSubtitles;
  toggleSubtitles = () => {
    this.hasSubtitles = !this.hasSubtitles;
  };
  addEventListener = (name: string, listener: () => void) => {
    this.#listeners.set(name, listener);
  };

  fire(name: string) {
    this.#listeners.get(name)?.();
  }

  #play(isPlaying: boolean) {
    this.video.paused = !isPlaying;
    this.fire("onStateChange");
  }

  #silence(isSilent: boolean) {
    this.isSilent = isSilent;
    this.fire("onVolumeChange");
  }
}

/** The page's store: its queue, which the page moves on by itself, and whether the playing song has captions. */
export class PretendStore {
  captionsAvailable = false;
  #queue = { items: [] as object[], selectedItemIndex: -1, nextQueueItemId: 1 };
  readonly #listeners: (() => void)[] = [];

  getState = () => ({ queue: this.#queue, player: { captionsAvailable: this.captionsAvailable } });
  dispatch = () => {};
  subscribe = (listener: () => void) => {
    this.#listeners.push(listener);
  };

  goTo(videoId: string) {
    const items = [...this.#queue.items, { playlistPanelVideoRenderer: { videoId } }];
    this.#queue = { ...this.#queue, items, selectedItemIndex: items.length - 1 };
    for (const listener of this.#listeners) listener();
  }
}

/** A document with the page's player and its store. */
export function documentWith(player: PretendMoviePlayer, store: PretendStore) {
  const parts: Record<string, unknown> = {
    "#movie_player": player,
    "ytmusic-player-queue": { queue: { store: { store } } },
  };
  return { querySelector: (selector: string) => parts[selector] ?? null };
}
