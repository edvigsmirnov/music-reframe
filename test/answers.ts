import { readFileSync } from "node:fs";
import { join } from "node:path";

/** A recorded answer of YouTube Music; tools/record-answers.js replaced its names, titles and ids. */
export function recordedAnswer(name: string): unknown {
  return JSON.parse(readFileSync(join(import.meta.dirname, "answers", `${name}.json`), "utf8"));
}

/** A copy of the answer without the parts of the given name. */
export function without(answer: unknown, key: string): unknown {
  return JSON.parse(JSON.stringify(answer, (name, value) => (name === key ? undefined : value)));
}
