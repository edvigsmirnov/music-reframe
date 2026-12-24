// Keeps a check on a signed-in account away from everything but the playlists the checks made themselves.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import type { Listen, Send } from "./browser.ts";

const TEST_TITLE = /^Music ReFrame test /;
/** Requests that only read. Every other request to YouTube Music's own interface is stopped, also one nobody thought of. */
const READING = new Set([
  "account/account_menu",
  "account/accounts_list",
  "att/get",
  "browse",
  "config",
  "guide",
  "music/get_queue",
  "music/get_search_suggestions",
  "navigation/resolve_url",
  "next",
  "player",
  "search",
]);

type Header = { name: string; value: string };
type Paused = {
  requestId: string;
  request: { url: string; method: string; hasPostData?: boolean; postDataEntries?: { bytes?: string }[] };
  responseStatusCode?: number;
  responseHeaders?: Header[];
};
type Body = {
  playlistId?: unknown;
  title?: unknown;
  privacyStatus?: unknown;
  actions?: { playlistPrivacy?: unknown }[];
};

/** The ids of the playlists the checks made, kept in a file so that a later run can delete what a broken one left. */
export class MadePlaylists {
  #file: string;
  #ids: Set<string>;

  constructor(file: string) {
    this.#file = file;
    this.#ids = new Set(existsSync(file) ? (JSON.parse(readFileSync(file, "utf8")) as string[]) : []);
  }

  has(id: unknown): boolean {
    return typeof id === "string" && this.#ids.has(id);
  }

  get ids(): string[] {
    return [...this.#ids];
  }

  add(id: string) {
    this.#ids.add(id);
    this.#write();
  }

  delete(id: string) {
    this.#ids.delete(id);
    this.#write();
  }

  #write() {
    writeFileSync(this.#file, JSON.stringify(this.ids));
  }
}

function readBody({ postDataEntries = [] }: Paused["request"]): Body | null {
  const bytes = Buffer.concat(postDataEntries.map((entry) => Buffer.from(entry.bytes ?? "", "base64")));
  const isZipped = bytes[0] === 0x1f && bytes[1] === 0x8b;
  try {
    return JSON.parse((isZipped ? gunzipSync(bytes) : bytes).toString("utf8")) as Body;
  } catch {
    return null;
  }
}

/** Why a request may not leave the browser; null for one that may. */
export function reasonToStop(path: string, body: Body | null, made: Pick<MadePlaylists, "has">): string | null {
  if (READING.has(path)) return null;
  if (!body) return "its content cannot be read";
  if (path === "playlist/create") {
    if (typeof body.title !== "string" || !TEST_TITLE.test(body.title))
      return "the title is not one of a test playlist";
    return body.privacyStatus === "PRIVATE" ? null : "a test playlist starts private";
  }
  if (path === "browse/edit_playlist" || path === "playlist/delete") {
    if (!made.has(body.playlistId)) return "the playlist was not made by a check";
    const isPublished = body.actions?.some(({ playlistPrivacy }) => playlistPrivacy === "PUBLIC");
    return isPublished ? "a test playlist never becomes public" : null;
  }
  return "it is not known as a request that only reads";
}

/** Must be on before the tab opens a page. `stopped` receives a line for each request that was held back. */
export async function guardEdits(send: Send, listen: Listen, made: MadePlaylists, stopped: string[]) {
  const answer = async (paused: Paused) => {
    const { requestId, request } = paused;
    const path = new URL(request.url).pathname.replace(/^\/youtubei\/v1\//, "");
    if (paused.responseStatusCode !== undefined) {
      const { body, base64Encoded } = await send("Fetch.getResponseBody", { requestId });
      const text = Buffer.from(String(body), base64Encoded ? "base64" : "utf8").toString("utf8");
      const { playlistId } = JSON.parse(text || "{}") as { playlistId?: string };
      if (playlistId) made.add(playlistId);
      return send("Fetch.continueRequest", { requestId });
    }
    if (request.method === "OPTIONS") return send("Fetch.continueRequest", { requestId });
    // Songs heard in a check stay out of the account's history.
    const reason = request.url.includes("/youtubei/v1/")
      ? reasonToStop(path, readBody(request), made)
      : "it would count a song as heard";
    if (reason) {
      stopped.push(`${path}: ${reason}`);
      return send("Fetch.failRequest", { requestId, errorReason: "BlockedByClient" });
    }
    return send("Fetch.continueRequest", { requestId, interceptResponse: path === "playlist/create" });
  };
  listen(({ method, params }) => {
    if (method === "Fetch.requestPaused") answer(params as Paused).catch((error) => stopped.push(`fault: ${error}`));
  });
  // The page's own service worker would send requests past this guard.
  await send("Network.setBypassServiceWorker", { bypass: true });
  const patterns = ["*/youtubei/v1/*", "*/api/stats/*"].map((urlPattern) => ({ urlPattern }));
  const reply = await send("Fetch.enable", { patterns });
  if (reply.error) throw new Error(`the guard is not on: ${JSON.stringify(reply.error)}`);
}
