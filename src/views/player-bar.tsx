import { useSignal } from "@preact/signals";
import { clock } from "../rules/clock.ts";
import { useApp } from "../state/app.ts";
import { texts } from "../texts/texts.ts";
import type { Song } from "../youtube/types.ts";
import { Cover, Cut, IconButton } from "./common.tsx";
import { Icon } from "./icon.tsx";
import { AlbumLink, ArtistLinks, CutLinks, namesOf } from "./links.tsx";
import { HeartButton } from "./reaction-buttons.tsx";

export function PlayerBar() {
  const { player } = useApp();
  const song = player.song.value;
  return (
    <footer class="player">
      <div class="song">{song && <PlayingSong song={song} />}</div>
      <Controls song={song} />
      <div class="extras">
        {song && <LyricsButton song={song} />}
        <CaptionsButton />
        <QueueModes />
        <Volume />
      </div>
    </footer>
  );
}

function PlayingSong({ song }: { song: Song }) {
  const { player, openSong, isSignedIn, menu } = useApp();
  const facts = [namesOf(song.artists), song.album?.name].filter(Boolean).join(" · ");
  const { isAd } = player.state.value;
  return (
    <>
      <Cover address={song.cover} />
      <div class="names">
        {isAd ? (
          <Cut text={texts.ad} />
        ) : (
          <span class="cut" title={song.title}>
            <button type="button" class="link" onClick={() => openSong(song)}>
              {song.title}
            </button>
          </span>
        )}
        {player.hasFailed.value || isAd ? (
          <Cut text={isAd ? texts.afterAd(song.title) : texts.songNotStarted} look="artist" />
        ) : (
          <CutLinks title={facts} look="artist">
            <ArtistLinks artists={song.artists} />
            {song.album && " · "}
            {song.album && <AlbumLink album={song.album} />}
          </CutLinks>
        )}
      </div>
      {!isAd && <HeartButton key={song.videoId} song={song} />}
      {!isAd && isSignedIn && (
        <IconButton
          icon="addTo"
          label={texts.addToPlaylist}
          onClick={(event) => menu.pickPlaylist([song], { event })}
        />
      )}
    </>
  );
}

function Controls({ song }: { song: Song | null }) {
  const { player } = useApp();
  const { isPlaying } = player.state.value;
  return (
    <div class="controls">
      <IconButton icon="previous" label={texts.previous} isDisabled={!song} onClick={() => player.previous()} />
      <button
        type="button"
        class="icon toggle-play"
        title={isPlaying ? texts.pauseKey : texts.playKey}
        aria-label={isPlaying ? texts.pauseKey : texts.playKey}
        disabled={!song}
        onClick={() => player.togglePlaying()}
      >
        <Icon name={isPlaying ? "pause" : "play"} />
      </button>
      <IconButton icon="next" label={texts.next} isDisabled={!player.hasNext.value} onClick={() => player.next()} />
      <Position />
    </div>
  );
}

const filled = (share: number) => ({ "--filled": `${Math.min(100, 100 * share)}%` });

function Position() {
  const { player } = useApp();
  /** Where the user holds the handle; the song goes there when they let go. */
  const held = useSignal<number | null>(null);
  const { seconds, durationSeconds, isAd } = player.state.value;
  const shown = held.value ?? seconds;
  return (
    <>
      <span class="time elapsed">{clock(shown)}</span>
      <input
        type="range"
        class="seek"
        aria-label={texts.position}
        aria-valuetext={clock(shown)}
        min={0}
        max={durationSeconds || 1}
        step="any"
        value={shown}
        disabled={isAd || !durationSeconds}
        style={filled(durationSeconds ? shown / durationSeconds : 0)}
        onInput={(event) => {
          held.value = Number(event.currentTarget.value);
        }}
        onChange={(event) => {
          held.value = null;
          player.seek(Number(event.currentTarget.value));
        }}
      />
      <span class="time">{clock(durationSeconds)}</span>
    </>
  );
}

/** Opens the lyrics of the playing song, or closes them again. */
function LyricsButton({ song }: { song: Song }) {
  const { right, settings, openSong } = useApp();
  const isOpen = right.isOpen({ kind: "song", id: song.videoId }) && settings.songPart.value === "lyrics";
  return (
    <IconButton
      icon="lyrics"
      look="lyrics-button"
      label={texts.lyrics}
      isOn={isOpen}
      onClick={() => (isOpen ? right.back() : openSong(song, "lyrics"))}
    />
  );
}

/** Captions show in the video, so a song without any has no button. */
function CaptionsButton() {
  const { player } = useApp();
  const { hasCaptions, areCaptionsOn } = player.state.value;
  if (!hasCaptions) return null;
  return (
    <IconButton
      icon="captions"
      label={texts.captionsKey}
      isOn={areCaptionsOn}
      onClick={() => player.toggleCaptions()}
    />
  );
}

/** Shuffle and repeat. */
function QueueModes() {
  const { player } = useApp();
  const repeat = player.repeat.value;
  return (
    <>
      <IconButton
        icon="shuffle"
        label={texts.shuffleKey}
        isOn={player.isShuffled.value}
        onClick={() => player.toggleShuffle()}
      />
      <IconButton
        icon="repeat"
        look={repeat === "one" ? "repeat-one" : ""}
        label={texts.repeat[repeat]}
        isOn={repeat !== "off"}
        onClick={() => player.switchRepeat()}
      />
    </>
  );
}

function Volume() {
  const { player } = useApp();
  const { volumePercent, isMuted } = player.state.value;
  return (
    <>
      <IconButton
        icon={isMuted ? "muted" : "sound"}
        label={isMuted ? texts.unmute : texts.mute}
        onClick={() => player.toggleMuted()}
      />
      <input
        type="range"
        class="volume"
        aria-label={texts.volume}
        min={0}
        max={100}
        value={volumePercent}
        style={filled(isMuted ? 0 : volumePercent / 100)}
        onInput={(event) => player.setVolume(Number(event.currentTarget.value))}
      />
    </>
  );
}
