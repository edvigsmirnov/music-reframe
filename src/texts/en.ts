import type { PlaylistOrder } from "../rules/playlist-order.ts";
import type { SortColumn } from "../rules/sorting.ts";

const plurals = new Intl.PluralRules("en");
const songs = (count: number) => `${count.toLocaleString("en")} ${plurals.select(count) === "one" ? "song" : "songs"}`;

function duration(seconds: number): string {
  const minutes = Math.round(seconds / 60);
  return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
}

const playlistOrders: Record<PlaylistOrder, string> = {
  youtube: "YouTube Music's order",
  name: "Name",
  count: "Most songs first",
  opened: "Last opened first",
};

const columns: Record<SortColumn, string> = {
  title: "Title",
  artist: "Artist",
  album: "Album",
  year: "Year",
  time: "Time",
};

export const texts = {
  startFailed: "Music ReFrame could not start, so this is YouTube Music's own page.",
  brand: "Music ReFrame",
  smallerText: "Smaller text",
  largerText: "Larger text",
  textSize: (percent: number) => `Text size ${percent}%`,
  queue: "Queue",
  queueFacts: (count: number, seconds: number, from: string | null) =>
    [` · ${count.toLocaleString("en")} next, ${duration(seconds)}`, from && `from ${from}`].filter(Boolean).join(" · "),
  queueEmpty: "Nothing plays yet. Double-click a song to play it.",
  queueEnd: "Nothing comes next.",
  queueMore: (count: number) => `and ${songs(count)} more`,

  play: "Play",
  playFromHere: "Play from here",
  playing: "Playing",
  pauseKey: "Pause (Space)",
  playKey: "Play (Space)",
  previous: "Previous (Shift+Left)",
  next: "Next (Shift+Right)",
  position: "Position",
  volume: "Volume",
  mute: "Mute",
  unmute: "Turn the sound on",
  ad: "Ad",
  afterAd: (title: string) => `Then: ${title}`,
  songNotStarted: "This song could not be started.",

  normalPage: "Normal page",
  normalPageHint: "Show YouTube Music's own page; the music keeps playing",
  backToOurs: "Music ReFrame",
  backToOursHint: "Show Music ReFrame; the music keeps playing",
  settings: "Settings of Music ReFrame",
  more: "More",
  done: "Done",
  keyboardShortcuts: "Keyboard shortcuts",
  covers: "Covers in lists",
  show: "Show",
  hide: "Hide",
  startPage: "When YouTube Music opens",
  startWithOurs: "Show Music ReFrame",
  startWithNormal: "Show the normal page",

  accountOf: (name: string) => `Account: ${name}`,
  signIn: "Sign in",
  signInHint: "Sign in on YouTube Music",
  switchAccount: "Switch account…",
  pageSettings: "YouTube Music settings",
  googleAccount: "Google account",
  signOut: "Sign out",

  library: "Library",
  filter: "Filter",
  filterPlaylists: "Filter playlists",
  filterSongs: "Filter this list",
  playlistOrder: "Order of the playlists",
  playlistOrderHeading: "Order of the playlists; pinned ones stay on top",
  playlistOrders,
  open: "Open",
  pin: "Pin to the top",
  unpin: "Unpin",
  readAgain: "Read again from YouTube Music",
  resize: "Drag to resize, double-click for the usual size",

  back: "Previous list (Alt+Left)",
  forward: "Next list (Alt+Right)",
  playlistMenu: "Playlist menu",
  songs,
  songsRead: (count: number) => `${songs(count)} read so far`,
  duration,
  likedNote: "Songs enter and leave through likes",
  readOnly: "Read-only",
  yearProgress: (known: number, total: number) => `Reading years: ${known} of ${total} albums`,
  denseRows: "Dense rows: switch to large rows",
  largeRows: "Large rows: switch to dense rows",
  columns,
  sortBy: (column: SortColumn) => `Sort by ${columns[column].toLowerCase()}`,
  ownOrder: "The list's own order",
  songList: "Songs",
  liked: "Liked",
  notAvailable: "Not available on YouTube Music",
  selected: (count: number) => `${count.toLocaleString("en")} selected`,
  clearSelection: "Clear selection (Esc)",

  keys: {
    togglePlaying: "Play or pause",
    next: "Next song",
    previous: "Previous song",
    move: "Move in the list",
    extend: "Select several songs",
    selectAll: "Select all songs",
    play: "Play from the marked song",
    travel: "Previous and next list",
    close: "Leave a text field, or clear the selection",
    showKeys: "Show these keys",
  },

  loading: "Loading",
  noMatch: (typed: string) => `Nothing here matches “${typed}”.`,
  emptyPlaylist: "This playlist is empty.",
  chooseList: "Choose a playlist on the left.",
  listChanged: "YouTube Music changed something and this list cannot be read. Playback goes on.",
  listUnreachable: "This list cannot be read from YouTube Music at the moment.",
  partlyRead: "No answer from YouTube Music. The rest of this list is missing.",
  storedCopy: "No answer from YouTube Music. You see the stored copy.",
  playlistsUnreadable: "Your playlists cannot be read at the moment.",
  tryAgain: "Try again",
  signInHeading: "Sign in to see your music",
  signInText: "Music ReFrame uses the account you are signed in to on YouTube Music.",
};
