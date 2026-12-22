import { need, part, text } from "./answer.ts";

/** What an address of YouTube Music opens, by the name its page uses; null for a search or a song. */
export function readBrowseId(answer: unknown): string | null {
  return text(need(part(answer, "endpoint"), "what an address opens"), "browseEndpoint", "browseId");
}
