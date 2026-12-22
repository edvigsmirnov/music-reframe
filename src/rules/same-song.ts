import type { Song } from "../youtube/types.ts";

/** Words that name a release of the same recording. */
const SAME_RECORDING =
  /(?<![\p{L}\p{N}_])(official|video|audio|lyrics?|visuali[sz]er|remaster(ed)?|hd|hq|4k|explicit|clean|mv|from|stereo|mono|(single|album) version|radio edit)(?![\p{L}\p{N}_])/u;
/** Words that name another recording, also beside those above, as in "Live Video". */
const OTHER_RECORDING =
  /(?<![\p{L}\p{N}_])(live|acoustic|unplugged|remix(ed)?|demo|instrumental|karaoke|cover|sessions?)(?![\p{L}\p{N}_])/u;
const IN_BRACKETS = /[([{]([^)\]}]*)[)\]}]/g;
/** "with" names a guest only inside brackets; elsewhere it is part of titles such as "Stay With Me". */
const GUEST_IN_BRACKETS = /^(feat|ft|with )/;
const GUEST_AT_END = /\s+(feat\.?|ft\.?|featuring)\s+.*$/;
const AFTER_DASH = /\s+[-–—]\s+(.*)$/;
const TOPIC_CHANNEL = /\s*-\s*topic$/;

/** Lower case without accents. */
const fold = (text: string) => text.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();
/** The words without the signs between them; a name of signs alone, such as "!!!", stays as it is. */
const wordsOf = (text: string) => text.replace(/[^\p{L}\p{N}_]+/gu, " ").trim() || text.trim();

const namesSameRecording = (note: string) => SAME_RECORDING.test(note) && !OTHER_RECORDING.test(note);

function plainTitle(title: string): string {
  const withoutBrackets = fold(title)
    .trim()
    .replace(IN_BRACKETS, (_, inner: string) => {
      const words = inner.trim();
      return namesSameRecording(words) || GUEST_IN_BRACKETS.test(words) ? "" : ` ${words} `;
    });
  const ending = withoutBrackets.match(AFTER_DASH);
  const isNote = ending !== null && namesSameRecording(ending[1] ?? "");
  const withoutNote = isNote ? withoutBrackets.slice(0, ending.index) : withoutBrackets;
  return wordsOf(withoutNote.replace(GUEST_AT_END, ""));
}

/** The same for all versions of one recording: remasters, videos and guest credits do not count. */
export function songKey({ title, artists }: Pick<Song, "title" | "artists">): string {
  const artist = fold(artists[0]?.name ?? "").replace(TOPIC_CHANNEL, "");
  return `${wordsOf(artist)}|${plainTitle(title)}`;
}

/** Whether a list has the song itself, only another version of it, or neither. */
export type Presence = "here" | "other version" | null;

export function presenceIn(songs: Song[]): (song: Song) => Presence {
  const videoIds = new Set(songs.map(({ videoId }) => videoId));
  const keys = new Set(songs.map(songKey));
  return (song) => (videoIds.has(song.videoId) ? "here" : keys.has(songKey(song)) ? "other version" : null);
}
