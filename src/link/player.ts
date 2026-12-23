import type { PlayerState } from "../shared/messages.ts";
import { captionsWatch } from "./queue.ts";
import { whenReady } from "./when-ready.ts";

type MoviePlayer = HTMLElement & {
  playVideo(): void;
  pauseVideo(): void;
  seekTo(seconds: number, allowSeekAhead: boolean): void;
  getCurrentTime(): number;
  getDuration(): number;
  getVolume(): number;
  setVolume(percent: number): void;
  isMuted(): boolean;
  mute(): void;
  unMute(): void;
  getVideoData(): { video_id?: string };
  isSubtitlesOn(): boolean;
  toggleSubtitles(): void;
  addEventListener(name: string, listener: (value: unknown) => void): void;
};

/** How often the position is told while a song plays. */
const REPORT_MS = 250;

const moviePlayer = () =>
  whenReady(() => {
    const player = document.querySelector<MoviePlayer>("#movie_player");
    return player && typeof player.getVideoData === "function" ? player : null;
  });

export async function setPlaying(isPlaying: boolean): Promise<null> {
  const player = await moviePlayer();
  if (isPlaying) player.playVideo();
  else player.pauseVideo();
  return null;
}

export async function seek({ seconds }: { seconds: number }): Promise<null> {
  (await moviePlayer()).seekTo(seconds, true);
  return null;
}

export async function setVolume({ percent }: { percent: number }): Promise<null> {
  (await moviePlayer()).setVolume(percent);
  return null;
}

export async function setMuted(isMuted: boolean): Promise<null> {
  const player = await moviePlayer();
  if (isMuted) player.mute();
  else player.unMute();
  return null;
}

export async function setCaptions(isOn: boolean): Promise<null> {
  const player = await moviePlayer();
  if (player.isSubtitlesOn() !== isOn) player.toggleSubtitles();
  return null;
}

/** Tells the state of the player at each change, and which song failed. */
export async function watchPlayer(tellState: (state: PlayerState) => void, tellFailure: (videoId: string) => void) {
  const player = await moviePlayer();
  const hasCaptions = await captionsWatch();
  let last = "";
  const report = () => {
    const state: PlayerState = {
      // The state number of the player stands for the song only; the video element also plays the ads.
      isPlaying: player.querySelector("video")?.paused === false,
      isAd: player.classList.contains("ad-showing"),
      seconds: player.getCurrentTime() || 0,
      durationSeconds: player.getDuration() || 0,
      volumePercent: player.getVolume(),
      isMuted: player.isMuted(),
      hasCaptions: hasCaptions(),
      areCaptionsOn: player.isSubtitlesOn(),
    };
    const text = JSON.stringify(state);
    if (text === last) return;
    last = text;
    tellState(state);
  };
  for (const name of ["onStateChange", "onAdStateChange", "onVolumeChange"]) player.addEventListener(name, report);
  player.addEventListener("onError", () => {
    const videoId = player.getVideoData().video_id;
    if (videoId) tellFailure(videoId);
  });
  setInterval(report, REPORT_MS);
  report();
}
