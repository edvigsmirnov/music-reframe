import type { ReadonlySignal } from "@preact/signals";

/** Waits until a state holds enough, or until `reading`, which fills it, has ended without that. */
export async function waitFor<State>(
  state: ReadonlySignal<State>,
  isEnough: (state: State) => boolean,
  reading: Promise<void>,
): Promise<void> {
  let stopWaiting = () => {};
  const enough = new Promise<void>((resolve) => {
    stopWaiting = state.subscribe((value) => {
      if (isEnough(value)) resolve();
    });
  });
  await Promise.race([reading, enough]);
  stopWaiting();
}
