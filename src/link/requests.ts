import { REQUEST_PATHS, type RequestPath } from "../shared/messages.ts";
import { embeddedAnswer } from "./embedded-answers.ts";
import { whenReady } from "./when-ready.ts";

type NetworkManager = { fetch(path: string, body: object): Promise<unknown> };
type AppElement = Element & { networkManager?: NetworkManager };

/** An answer that came with the page counts as fresh for this long after the page's start. */
const PAGE_ANSWER_FRESH_MS = 60_000;
const takenFromPage = new Set<string>();

const networkManager = () => document.querySelector<AppElement>("ytmusic-app")?.networkManager;

/**
 * Sends a request the way the page does, so it carries the sign-in and the language. When YouTube Music answers with an
 * error, the page throws that answer; here it is an answer like any other.
 */
async function send(path: RequestPath, body: object): Promise<unknown> {
  const manager = await whenReady(networkManager);
  return manager.fetch(path, body).catch((thrown: unknown) => {
    if (typeof (thrown as { error?: { code?: unknown } } | null)?.error?.code === "number") return thrown;
    throw thrown;
  });
}

/** The answer the page brought along for its own start, given once, so a later request gets a fresh one. */
function answerInPage(browseId: string) {
  if (takenFromPage.has(browseId) || performance.now() > PAGE_ANSWER_FRESH_MS) return null;
  for (const { textContent } of document.scripts) {
    const answer = textContent && embeddedAnswer(textContent, browseId);
    if (!answer) continue;
    takenFromPage.add(browseId);
    return { answer };
  }
  return null;
}

export async function request({ path, body }: { path: RequestPath; body: Record<string, unknown> }): Promise<string> {
  if (!REQUEST_PATHS.includes(path)) throw new Error(`address not allowed: ${path}`);
  const { browseId } = body;
  if (path === "/browse" && typeof browseId === "string") {
    // The answer in the page arrives before the app that sends requests.
    const early = await whenReady(() => answerInPage(browseId) ?? (networkManager() && { answer: null }));
    if (early.answer) return early.answer;
  }
  return JSON.stringify(await send(path, body));
}

/** The items the page's queue is made of; null when YouTube Music does not have one of the songs, whichever it is. */
export async function requestQueueItems(videoIds: string[]): Promise<Record<string, unknown>[] | null> {
  const { queueDatas, error } = (await send("/music/get_queue", { videoIds })) as {
    queueDatas?: { content: Record<string, unknown> }[];
    error?: { code: number };
  };
  if (error?.code === 404) return null;
  if (!queueDatas) throw new Error(`YouTube Music gave no songs for the queue (error ${error?.code ?? "unknown"})`);
  return queueDatas.map(({ content }) => content);
}
