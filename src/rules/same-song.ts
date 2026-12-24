import type { Song } from "../youtube/types.ts";
import { plain } from "./matching.ts";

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
/** The last part of a title such as "Name - Part - Remastered 2011". */
const AFTER_LAST_DASH = /\s+[-–—]\s+((?:(?!\s[-–—]\s).)*)$/;
/** What else stands in a note about the release: years, "50th", and words that say little alone. */
const BESIDE_RELEASE_WORDS =
  /^(\d+(st|nd|rd|th)?|a|the|in|and|music|lyrics?|version|edition|mix|edit|master|single|album|radio|digital(ly)?|original|new|us|uk|deluxe|anniversary)$/;
/** The film or show a song comes from, as in 'From "Frozen"'; without quotes it can be a title. */
const NAMES_SOURCE = /^from (["“„«'‘]|.*\b(soundtrack|motion picture|film|movie|series)\b)/;
const TOPIC_CHANNEL = /\s*-\s*topic$/;

/** The words without the signs between them; a name of signs alone, such as "!!!", stays as it is. */
const wordsOf = (text: string) => text.replace(/[^\p{L}\p{N}_]+/gu, " ").trim() || text.trim();

const namesSameRecording = (note: string) => SAME_RECORDING.test(note) && !OTHER_RECORDING.test(note);

/** Behind a dash can also stand a part of the title, so each word of a note has to be one of a release. */
function isNoteAfterDash(note: string): boolean {
  if (!namesSameRecording(note)) return false;
  const words = wordsOf(note).split(" ");
  return NAMES_SOURCE.test(note) || words.every((word) => BESIDE_RELEASE_WORDS.test(word) || SAME_RECORDING.test(word));
}

function withoutNotes(title: string): string {
  const ending = title.match(AFTER_LAST_DASH);
  return ending && isNoteAfterDash(ending[1] ?? "") ? withoutNotes(title.slice(0, ending.index)) : title;
}

function plainTitle(title: string): string {
  const withoutBrackets = plain(title).replace(IN_BRACKETS, (_, inner: string) => {
    const words = inner.trim();
    return namesSameRecording(words) || GUEST_IN_BRACKETS.test(words) ? "" : ` ${words} `;
  });
  return wordsOf(withoutNotes(withoutBrackets.trimEnd()).replace(GUEST_AT_END, ""));
}

/** The same for all versions of one recording: remasters, videos and guest credits do not count. */
export function songKey({ title, artists }: Pick<Song, "title" | "artists">): string {
  const artist = plain(artists[0]?.name ?? "").replace(TOPIC_CHANNEL, "");
  return `${wordsOf(artist)}|${plainTitle(title)}`;
}

/** Whether a list has the song itself, only another version of it, or neither. */
export type Presence = "here" | "other version" | null;

export function presenceIn(songs: Song[]): (song: Song) => Presence {
  const videoIds = new Set(songs.map(({ videoId }) => videoId));
  const keys = new Set(songs.map(songKey));
  return (song) => (videoIds.has(song.videoId) ? "here" : keys.has(songKey(song)) ? "other version" : null);
}
