// What the two worlds say to each other: our side calls, the page's side answers and reports events.

export const PORT_MESSAGE = "music-reframe-port";

/** Addresses of YouTube Music the page's side may ask for. */
export const REQUEST_PATHS = [
  "/account/account_menu",
  "/browse",
  "/browse/edit_playlist",
  "/like/dislike",
  "/like/like",
  "/like/removelike",
  "/music/get_queue",
  "/music/get_search_suggestions",
  "/navigation/resolve_url",
  "/next",
  "/player",
  "/playlist/create",
  "/playlist/delete",
  "/search",
  "/subscription/subscribe",
  "/subscription/unsubscribe",
] as const;
export type RequestPath = (typeof REQUEST_PATHS)[number];

export type PageQueue = { items: string; index: number; repeatMode: "NONE" | "ONE" | "ALL" };

/** The calls: what our side sends and what comes back. */
export type Calls = {
  /** The answer of YouTube Music as text, also when it is an error; our side parses it. */
  request: { send: { path: RequestPath; body: Record<string, unknown> }; answer: string };
  /** A key that names the signed-in account and never changes, or null when nobody is signed in. */
  accountKey: { send: null; answer: string | null };
  /** Plays the first of these songs; the others are what comes next. */
  startSongs: { send: { videoIds: string[] }; answer: null };
  /** Replaces what comes next. The answer is false, and nothing changed, when `playing` is no longer the playing song. */
  setUpcoming: { send: { playing: string; videoIds: string[] }; answer: boolean };
  /** The page's own queue as text, with the place of its playing song and what the page repeats. */
  pageQueue: { send: null; answer: PageQueue };
  /** Shows the page's own player bar when songs play, for the way to the normal page. */
  showPageBar: { send: null; answer: null };
  /** Opens a place in the page itself, for the way to the normal page. */
  openInPage: { send: { browseId: string }; answer: null };
  /** Opens YouTube Music's own settings, which have no address. */
  openPageSettings: { send: null; answer: null };
  setPlaying: { send: boolean; answer: null };
  seek: { send: { seconds: number }; answer: null };
  setVolume: { send: { percent: number }; answer: null };
  setMuted: { send: boolean; answer: null };
  /** The page repeats the playing song by itself; a jump to another song still works. */
  setRepeatOne: { send: boolean; answer: null };
  /** Captions show in the video. */
  setCaptions: { send: boolean; answer: null };
};
export type CallName = keyof Calls;

export type CallMessage = { [Name in CallName]: { id: number; name: Name; send: Calls[Name]["send"] } }[CallName];
export type AnswerMessage = { id: number; answer: unknown } | { id: number; error: string };

export type PlayerState = {
  isPlaying: boolean;
  isAd: boolean;
  seconds: number;
  /** 0 until the length is known. */
  durationSeconds: number;
  volumePercent: number;
  isMuted: boolean;
  /** Whether the playing song has captions. */
  hasCaptions: boolean;
  areCaptionsOn: boolean;
};

export type PageEvent =
  | { event: "connected" }
  | { event: "player"; state: PlayerState }
  /** The page itself went to another song: at the end of one, by a media key or by its own buttons. */
  | { event: "song"; videoId: string }
  /** The playing song cannot be played. */
  | { event: "songFailed"; videoId: string };
export type FromPage = AnswerMessage | PageEvent;
