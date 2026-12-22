import type { PageLink } from "../../src/page-link.ts";
import type { CallName, Calls, PageEvent, RequestPath } from "../../src/shared/messages.ts";
import {
  accountAnswer,
  albumAnswer,
  morePlaylistsAnswer,
  moreSongsAnswer,
  playlistAnswer,
  playlistListAnswer,
} from "./answers.ts";
import { type DemoMusic, makeMusic } from "./music.ts";
import { PretendPlayer } from "./pretend-player.ts";

/** What happens to one request: refused with an error, or carried out while its answer never arrives. */
export type Fault = "refuse" | "lose answer";
type RequestBody = Record<string, unknown>;

export const SONGS_PER_ANSWER = 100;
export const PLAYLISTS_PER_ANSWER = 24;

/** Stands in for YouTube Music behind the link: answers its calls from a made-up library, late or not at all on demand. */
export class PretendYouTube implements PageLink {
  readonly music: DemoMusic;
  readonly player: PretendPlayer;
  /** Every request so far, in order. */
  readonly requests: { path: RequestPath; body: RequestBody }[] = [];
  delayMs = 0;
  isSignedIn = true;
  #faults: { path: RequestPath; fault: Fault }[] = [];

  constructor(music: DemoMusic = makeMusic()) {
    this.music = music;
    this.player = new PretendPlayer(music);
  }

  /** The next request to this address fails in the given way. */
  failNext(path: RequestPath, fault: Fault) {
    this.#faults.push({ path, fault });
  }

  listen(listener: (event: PageEvent) => void) {
    this.player.tell = listener;
  }

  call: PageLink["call"] = async (name, send) => {
    const answers: { [Name in CallName]: (send: Calls[Name]["send"]) => Promise<Calls[Name]["answer"]> } = {
      request: (asked) => this.#request(asked),
      accountKey: async () => (this.isSignedIn ? "demo-account" : null),
      startSongs: async (songs) => this.player.startSongs(songs),
      setUpcoming: async (songs) => this.player.setUpcoming(songs),
      pageQueue: async () => this.player.pageQueue(),
      showPageBar: async () => null,
      openInPage: async () => null,
      openPageSettings: async () => null,
      setPlaying: async (isPlaying) => this.player.change({ isPlaying }),
      seek: async ({ seconds }) => this.player.change({ seconds }),
      setVolume: async ({ percent }) => this.player.change({ volumePercent: percent }),
      setMuted: async (isMuted) => this.player.change({ isMuted }),
    };
    return answers[name](send);
  };

  async #request({ path, body }: Calls["request"]["send"]): Promise<string> {
    this.requests.push({ path, body });
    const faultIndex = this.#faults.findIndex((each) => each.path === path);
    const fault = faultIndex < 0 ? undefined : this.#faults.splice(faultIndex, 1)[0]?.fault;
    if (this.delayMs > 0) await new Promise((resolve) => setTimeout(resolve, this.delayMs));
    if (fault === "refuse") throw new Error(`the pretend YouTube Music refused ${path}`);
    // Text, as from the real link, so nobody holds a part of the pretend library itself.
    const answer = JSON.stringify(this.#answer(path, body));
    if (fault === "lose answer") throw new Error(`no answer to "request" in time`);
    return answer;
  }

  #answer(path: RequestPath, body: RequestBody): object {
    if (path === "/account/account_menu") return accountAnswer(this.isSignedIn);
    if (path === "/browse") return this.#browse(body);
    throw new Error(`the pretend YouTube Music has no answer for ${path}`);
  }

  #browse({ browseId, continuation }: RequestBody): object {
    if (typeof continuation === "string") return this.#continue(continuation);
    if (browseId === "FEmusic_liked_playlists") {
      const playlists = this.music.playlists.slice(0, PLAYLISTS_PER_ANSWER);
      return playlistListAnswer(playlists, this.#nextPlaylists(PLAYLISTS_PER_ANSWER));
    }
    if (typeof browseId === "string" && browseId.startsWith("VL")) {
      const playlist = this.#playlist(browseId.slice("VL".length));
      return playlistAnswer(playlist, SONGS_PER_ANSWER, this.#nextSongs(playlist.id, SONGS_PER_ANSWER));
    }
    const album = this.music.albums.find(({ id }) => id === browseId);
    if (album) return albumAnswer(album);
    throw new Error(`the pretend YouTube Music has no page ${browseId}`);
  }

  /** A token is "<list> <position>": the list is a playlist's id, or "playlists" for the library. */
  #continue(token: string): object {
    const [list = "", position] = token.split(" ");
    const from = Number(position);
    if (list === "playlists") {
      const end = from + PLAYLISTS_PER_ANSWER;
      return morePlaylistsAnswer(this.music.playlists.slice(from, end), this.#nextPlaylists(end));
    }
    return moreSongsAnswer(
      this.#playlist(list),
      from,
      SONGS_PER_ANSWER,
      this.#nextSongs(list, from + SONGS_PER_ANSWER),
    );
  }

  #nextPlaylists(end: number): string | null {
    return end < this.music.playlists.length ? `playlists ${end}` : null;
  }

  #nextSongs(playlistId: string, end: number): string | null {
    return end < this.#playlist(playlistId).entries.length ? `${playlistId} ${end}` : null;
  }

  #playlist(id: string) {
    const found = this.music.playlists.find((playlist) => playlist.id === id);
    if (!found) throw new Error(`the pretend YouTube Music has no playlist ${id}`);
    return found;
  }
}
