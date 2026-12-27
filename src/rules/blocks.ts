/** Blocks of the recommendation page that are always there. The others are the rows of YouTube Music's home page. */
export type FixedBlock = "releases" | "moods" | "charts";
const FIXED_BLOCKS: readonly string[] = ["releases", "moods", "charts"] satisfies FixedBlock[];
export const isFixedBlock = (id: string): id is FixedBlock => FIXED_BLOCKS.includes(id);

/** A block in the user's order, with what the user chose for it. */
export type BlockChoice = {
  id: string;
  /** The title of the row on the home page; empty for a fixed block. */
  title: string;
  isShown: boolean;
  /** True for a row that joined the home page later, until the user keeps or hides it. */
  isNew: boolean;
  /** When the home page last had the row, in milliseconds. */
  seenAt: number;
};

export type HomeRow = { id: string; title: string };

type NamedShelf = { title: string; line: string | null; isNamedAfterArtist: boolean };

/**
 * The home page gives its rows no ids. A row named after an artist has another title each day, so it goes by the line
 * above the title, such as "Similar to".
 */
export function homeRowOf({ title, line, isNamedAfterArtist }: NamedShelf): HomeRow {
  return isNamedAfterArtist ? { id: `artist row: ${line ?? ""}`, title: line ?? "" } : { id: `row: ${title}`, title };
}

const FORGET_AFTER_MS = 60 * 24 * 60 * 60_000;

const choice = (row: HomeRow, now: number, facts: Partial<BlockChoice> = {}): BlockChoice => ({
  ...row,
  isShown: true,
  isNew: false,
  seenAt: now,
  ...facts,
});

function firstChoices(
  [first, ...others]: HomeRow[],
  now: number,
  inOtherLanguage: readonly BlockChoice[],
): BlockChoice[] {
  const fixed = (id: FixedBlock, isUsuallyShown = true) => {
    const isShown = inOtherLanguage.find((each) => each.id === id)?.isShown ?? isUsuallyShown;
    return choice({ id, title: "" }, now, { isShown });
  };
  return [
    ...(first ? [choice(first, now)] : []),
    fixed("releases"),
    ...others.map((row) => choice(row, now)),
    fixed("moods"),
    fixed("charts", false),
  ];
}

/**
 * The choices once the home page has been read. A row not seen before stands behind the row it follows on the home page.
 * A shown row the home page has not had for two months is forgotten; a hidden one stays, so it never comes back shown.
 * The first choices in a language take over from `inOtherLanguage` which fixed blocks show.
 */
export function withHomeRows(
  choices: readonly BlockChoice[],
  rows: HomeRow[],
  now: number,
  inOtherLanguage: readonly BlockChoice[] = [],
): BlockChoice[] {
  const distinct = [...new Map(rows.map((row) => [row.id, row])).values()];
  if (!choices.length) return firstChoices(distinct, now, inOtherLanguage);
  const onPage = new Map(distinct.map((row) => [row.id, row]));
  const result = choices
    .filter(
      ({ id, isShown, seenAt }) => isFixedBlock(id) || !isShown || now - seenAt < FORGET_AFTER_MS || onPage.has(id),
    )
    .map((each) => (onPage.has(each.id) ? { ...each, ...onPage.get(each.id), seenAt: now } : each));
  let place = 0;
  for (const row of distinct) {
    const known = result.findIndex(({ id }) => id === row.id);
    if (known < 0) result.splice(place, 0, choice(row, now, { isNew: true }));
    place = (known < 0 ? place : known) + 1;
  }
  return result;
}

const lastSeenAt = (choices: readonly BlockChoice[]) => Math.max(...choices.map(({ seenAt }) => seenAt));

/** The choices of the list whose rows were on the home page last; none without a list. */
export const lastUsed = (lists: BlockChoice[][]): BlockChoice[] =>
  lists.toSorted((a, b) => lastSeenAt(a) - lastSeenAt(b)).at(-1) ?? [];

/** The user's decision about one block; a new one is new no longer. */
export const withShown = (choices: readonly BlockChoice[], id: string, isShown: boolean): BlockChoice[] =>
  choices.map((each) => (each.id === id ? { ...each, isShown, isNew: false } : each));

/** Moves a block up (-1) or down (1) by one place; at the end of the list nothing changes. */
export function withMoved(choices: readonly BlockChoice[], id: string, offset: -1 | 1): BlockChoice[] {
  const from = choices.findIndex((each) => each.id === id);
  const other = choices[from + offset];
  const moved = choices[from];
  if (!moved || !other) return [...choices];
  return choices.map((each) => (each === moved ? other : each === other ? moved : each));
}
