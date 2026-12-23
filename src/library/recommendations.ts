import { type ReadonlySignal, type Signal, signal } from "@preact/signals";
import { Shelf as RecordShelf, type RecordStore } from "../storage/storage.ts";
import type { MoodGroup, Shelf } from "../youtube/shelves.ts";
import { readSingly } from "./single-reading.ts";
import type { Problem, YouTubeMusic } from "./youtube-music.ts";

const HOUR_MS = 60 * 60_000;

type Contents = { home: Shelf[]; charts: Shelf[]; moods: MoodGroup[] };
export type RecommendationPart = keyof Contents;
const FRESH_MS: Record<RecommendationPart, number> = { home: HOUR_MS, charts: 24 * HOUR_MS, moods: 24 * HOUR_MS };

export type PartState<Content> = {
  /** Null until a stored copy or the first answer is there. */
  content: Content | null;
  problem: Problem | null;
};

type Known<Content> = { state: Signal<PartState<Content>>; readAt: number | null; reading?: Promise<void> };
type Stored = { content: Contents[RecommendationPart]; readAt: number };

const unknown = <Content>(): Known<Content> => ({ state: signal({ content: null, problem: null }), readAt: null });

/** What YouTube Music suggests: its home page, the charts, and moods with their playlists. */
export class Recommendations {
  #parts: { [Part in RecommendationPart]: Known<Contents[Part]> } = {
    home: unknown(),
    charts: unknown(),
    moods: unknown(),
  };
  /** The playlists of the moods opened so far. They stay in memory. */
  #moodPlaylists = new Map<string, Known<Shelf[]>>();
  #youtube: YouTubeMusic;
  #shelf: RecordShelf<Stored>;
  #now: () => number;

  constructor(youtube: YouTubeMusic, store: RecordStore, accountKey: string, now: () => number = Date.now) {
    this.#youtube = youtube;
    this.#shelf = new RecordShelf(store, `${accountKey}/recommendations/`, 1);
    this.#now = now;
  }

  part<Part extends RecommendationPart>(part: Part): ReadonlySignal<PartState<Contents[Part]>> {
    return this.#parts[part].state;
  }

  /** Shows the stored copy, and reads the part again when that is old. */
  async open(part: RecommendationPart): Promise<void> {
    const known = this.#parts[part] as Known<Contents[RecommendationPart]>;
    if (known.readAt === null) {
      const stored = await this.#shelf.read(part);
      if (stored && known.readAt === null) {
        known.readAt = stored.readAt;
        known.state.value = { content: stored.content, problem: null };
      }
    }
    const isFresh = known.readAt !== null && this.#now() - known.readAt < FRESH_MS[part];
    if (!isFresh || known.state.value.problem) await this.read(part);
  }

  async read(part: RecommendationPart): Promise<void> {
    const known = this.#parts[part] as Known<Contents[RecommendationPart]>;
    await this.#fill(known, async () => {
      const content = await this.#ask(part);
      await this.#shelf.writeCopy(part, { content, readAt: this.#now() });
      return content;
    });
  }

  /** `params` is the name YouTube Music gives the mood. */
  mood(params: string): ReadonlySignal<PartState<Shelf[]>> {
    return this.#mood(params).state;
  }

  /** The name of a mood on the page of moods; null when that page has not been read. */
  moodName(params: string): string | null {
    const groups = this.#parts.moods.state.value.content ?? [];
    return groups.flatMap(({ moods }) => moods).find((mood) => mood.params === params)?.name ?? null;
  }

  async openMood(params: string): Promise<void> {
    const known = this.#mood(params);
    if (!known.state.value.content) await this.#fill(known, () => this.#youtube.mood(params));
  }

  async #ask(part: RecommendationPart): Promise<Contents[RecommendationPart]> {
    if (part === "charts") return this.#youtube.charts();
    if (part === "moods") return this.#youtube.moods();
    const first = await this.#youtube.home();
    const shelves = [...first.items];
    for (let next = first.next; next; ) {
      const page = await this.#youtube.moreHome(next);
      shelves.push(...page.items);
      next = page.next;
    }
    return shelves;
  }

  #mood(params: string): Known<Shelf[]> {
    const known = this.#moodPlaylists.get(params) ?? unknown<Shelf[]>();
    this.#moodPlaylists.set(params, known);
    return known;
  }

  #fill<Content>(known: Known<Content>, ask: () => Promise<Content>): Promise<void> {
    return readSingly(known, async () => {
      try {
        const content = await ask();
        known.readAt = this.#now();
        return { content, problem: null };
      } catch (error) {
        console.error("Music ReFrame could not read recommendations:", error);
        throw error;
      }
    });
  }
}
