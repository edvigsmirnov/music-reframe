/** Where rows of a playlist go. The rows are named by their entry ids; ids the playlist does not have are passed over. */
export type Placing =
  /** Together, before another row; at the end when `before` is null or gone. */
  | { ids: readonly string[]; before: string | null }
  /** Each to the place it has in `asIn`, an older order of the playlist; the other rows stay where they are. */
  | { ids: readonly string[]; asIn: readonly string[] }
  /** All rows in this order; rows it does not name stay before the row they stood before. */
  | { order: readonly string[] };

/** A row to put before another one, or at the end for null. */
export type Move = { id: string; before: string | null };

export function arrange(current: readonly string[], placing: Placing): string[] {
  const present = new Set(current);
  if ("order" in placing) {
    const named = new Set(placing.order);
    return weave(
      [...named].filter((id) => present.has(id)),
      current,
      (id) => !named.has(id),
    );
  }
  const placed = new Set(placing.ids.filter((id) => present.has(id)));
  const others = current.filter((id) => !placed.has(id));
  if ("asIn" in placing) return weave(others, placing.asIn, (id) => placed.has(id));
  const found = placing.before === null ? -1 : others.indexOf(placing.before);
  return others.toSpliced(found < 0 ? others.length : found, 0, ...placed);
}

/** `base` with the guests of `guide` put in, each before the first row of `base` that follows it in `guide`. */
function weave(base: readonly string[], guide: readonly string[], isGuest: (id: string) => boolean): string[] {
  const inBase = new Set(base);
  const guestsBefore = new Map<string, string[]>();
  let waiting: string[] = [];
  for (const id of guide) {
    if (isGuest(id)) waiting.push(id);
    else if (inBase.has(id)) {
      guestsBefore.set(id, waiting);
      waiting = [];
    }
  }
  return [...base.flatMap((id) => [...(guestsBefore.get(id) ?? []), id]), ...waiting];
}

/**
 * The fewest moves that turn one order into another of the same rows, to be made one after the other. The rows of a
 * longest run that is in order already stay; the others are placed from the end on, so each one's follower stands.
 */
export function planMoves(current: readonly string[], target: readonly string[]): Move[] {
  const rank = new Map(target.map((id, index) => [id, index]));
  const ranks = current.map((id) => rank.get(id));
  if (current.length !== target.length || rank.size !== target.length || ranks.includes(undefined)) {
    throw new Error("only an order of the same rows can be reached by moves");
  }
  const staying = new Set(longestRise(ranks as number[]).map((index) => current[index]));
  return target
    .map((id, index) => ({ id, before: target[index + 1] ?? null }))
    .filter(({ id }) => !staying.has(id))
    .reverse();
}

/** The places of a longest series of rising numbers, found with the shortest possible end for each length. */
function longestRise(numbers: readonly number[]): number[] {
  const ends: number[] = [];
  const previous: (number | undefined)[] = [];
  const numberAt = (index: number | undefined) => numbers[index ?? -1] ?? 0;
  for (const [index, number] of numbers.entries()) {
    let [low, high] = [0, ends.length];
    while (low < high) {
      const middle = (low + high) >> 1;
      if (numberAt(ends[middle]) < number) low = middle + 1;
      else high = middle;
    }
    ends[low] = index;
    previous[index] = ends[low - 1];
  }
  const rise: number[] = [];
  for (let index = ends.at(-1); index !== undefined; index = previous[index]) rise.push(index);
  return rise.reverse();
}
