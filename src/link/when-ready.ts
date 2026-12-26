const LOOK_AGAIN_MS = 30;

/** Waits until a part of the page exists, however long that takes. Nothing ends the wait for a part that never comes. */
export function whenReady<Part>(find: () => Part | null | undefined): Promise<Part> {
  return new Promise((resolve) => {
    const look = () => {
      const part = find();
      if (part) resolve(part);
      else setTimeout(look, LOOK_AGAIN_MS);
    };
    look();
  });
}
