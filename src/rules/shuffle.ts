import type { Song } from "../youtube/types.ts";

/** How shuffle orders songs: artists spread out and recent songs later, or every order equally likely. */
export type ShuffleKind = "spread" | "random";

/** An artist comes again only after this many other songs, where the list allows it. */
const SONGS_BETWEEN = 3;

/** Gives numbers from 0 up to 1, as `Math.random` does. */
export type Random = () => number;

/** Every order is equally likely (the Fisher-Yates shuffle). */
export function randomOrder<Item>(items: readonly Item[], random: Random): Item[] {
  const mixed = [...items];
  for (let last = mixed.length - 1; last > 0; last--) {
    const other = Math.floor(random() * (last + 1));
    [mixed[last], mixed[other]] = [mixed[other] as Item, mixed[last] as Item];
  }
  return mixed;
}

const artistOf = ({ artists: [artist] }: Pick<Song, "artists">) => artist?.id ?? artist?.name;

/** A random order in which the songs of `heard` come last and an artist does not follow itself closely. */
export function spreadOrder<Item extends Song>(songs: readonly Item[], heard: ReadonlySet<string>, random: Random) {
  const mixed = randomOrder(songs, random);
  const waiting = [
    ...mixed.filter(({ videoId }) => !heard.has(videoId)),
    ...mixed.filter(({ videoId }) => heard.has(videoId)),
  ];
  const ordered: Item[] = [];
  while (waiting.length) {
    const recent = ordered.slice(-SONGS_BETWEEN).map(artistOf);
    const fitting = waiting.findIndex((song) => !recent.includes(artistOf(song)));
    ordered.push(...waiting.splice(Math.max(0, fitting), 1));
  }
  return ordered;
}
