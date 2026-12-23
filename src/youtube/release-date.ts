import { findPart, need, text } from "./answer.ts";

/** The day YouTube published a song, such as "2026-12-17"; null when it does not say. */
export function readPublishDay(answer: unknown): string | null {
  const facts = need(findPart(answer, "microformatDataRenderer"), "the date of a song");
  return text(facts, "publishDate")?.match(/^\d{4}-\d\d-\d\d/)?.[0] ?? null;
}
