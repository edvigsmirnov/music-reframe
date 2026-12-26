import type { Signal } from "@preact/signals";
import { type Problem, reportProblem } from "./youtube-music.ts";

type Readable<State> = { state: Signal<State>; reading?: Promise<void> };

/**
 * Puts what `read` returns into the state. During a reading it starts no other, but returns the one under way. When no
 * answer comes, the state keeps what it has and gets the problem.
 */
export function readSingly<State extends { problem: Problem | null }>(
  known: Readable<State>,
  read: () => Promise<State>,
): Promise<void> {
  known.reading ??= read()
    .then(
      (state) => {
        known.state.value = state;
      },
      (error) => {
        known.state.value = { ...known.state.value, problem: reportProblem(error) };
      },
    )
    .finally(() => {
      known.reading = undefined;
    });
  return known.reading;
}
