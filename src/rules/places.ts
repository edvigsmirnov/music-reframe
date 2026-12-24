export type MusicKind = "playlist" | "album" | "artist";
/** Music that has songs; for an artist it is all their songs. It opens in the middle or in the right column. */
export type MusicPlace = { kind: MusicKind; id: string };

/** The playlist of all liked songs, which every account has. */
export const LIKED_MUSIC = "LM";

/** The sections of the library that list songs, and those that list albums or artists. */
export type SongSection = "songs" | "history";
export type GroupSection = "albums" | "artists" | "followed";
export type LibrarySection = SongSection | GroupSection;

/** A place that is a list of songs. */
export type SongPlace = MusicPlace | { kind: "library"; id: SongSection };
/** Pages of the middle that belong to no list. */
export type PageName = "recommended" | "releases";
export type PagePlace = { kind: "page"; id: PageName };
/** The songs that stand more than once: in the playlist of this id, inside each own playlist, or across all of them. */
export type DuplicatesPlace = { kind: "duplicates"; id: string };
export const INSIDE_EACH = "inside";
export const ACROSS_ALL = "across";
/** What the middle of the interface can show. */
export type Place = SongPlace | { kind: "library"; id: GroupSection } | PagePlace | DuplicatesPlace;

/** The pages of YouTube Music for the library: the address, and the name its page opens it by. */
export const LIBRARY_PAGES: Record<LibrarySection, { path: string; browseId: string }> = {
  songs: { path: "/library/songs", browseId: "FEmusic_liked_videos" },
  albums: { path: "/library/albums", browseId: "FEmusic_liked_albums" },
  artists: { path: "/library/artists", browseId: "FEmusic_library_corpus_track_artists" },
  followed: { path: "/library/subscriptions", browseId: "FEmusic_library_corpus_artists" },
  history: { path: "/history", browseId: "FEmusic_history" },
};
/** The same for the pages. */
const PAGES: Record<PageName, { path: string; browseId: string }> = {
  // Not the home page: YouTube's page shortens its address to "/", which our screen opens with the last playlist.
  recommended: { path: "/explore", browseId: "FEmusic_explore" },
  releases: { path: "/new_releases", browseId: "FEmusic_new_releases" },
};
export const LIBRARY_SECTIONS = Object.keys(LIBRARY_PAGES) as LibrarySection[];

export const listsSongs = (place: Place): place is SongPlace =>
  place.kind === "library"
    ? place.id === "songs" || place.id === "history"
    : place.kind !== "page" && place.kind !== "duplicates";

/** YouTube Music has no page for duplicates, so they are a part of the page of their playlist or of the library. */
const DUPLICATES_PART = "#duplicates";
const DUPLICATES_ACROSS_PART = "#duplicates-across";
const LIBRARY_START = { path: "/library", browseId: "FEmusic_library_landing" };

/** How each kind stands in the addresses of YouTube Music. A playlist and an artist have two forms. */
const FORMS: [kind: MusicKind, path: RegExp][] = [
  ["playlist", /^\/browse\/VL([\w-]+)$/],
  ["album", /^\/browse\/(MPRE[\w-]+)$/],
  ["artist", /^\/(?:channel|browse)\/(UC[\w-]+)$/],
];

/** The place an address of YouTube Music leads to, or null for a page we have no list for. */
export function placeOf(address: string): Place | null {
  const { pathname, searchParams, hash } = new URL(address);
  const list = pathname === "/playlist" && searchParams.get("list");
  if (list) return { kind: hash === DUPLICATES_PART ? "duplicates" : "playlist", id: list };
  if (pathname === LIBRARY_START.path) {
    if (hash === DUPLICATES_PART) return { kind: "duplicates", id: INSIDE_EACH };
    if (hash === DUPLICATES_ACROSS_PART) return { kind: "duplicates", id: ACROSS_ALL };
  }
  return placeOfPath(pathname);
}

function placeOfPath(pathname: string): Place | null {
  for (const [kind, path] of FORMS) {
    const id = pathname.match(path)?.[1];
    if (id) return { kind, id };
  }
  const isAt = ({ path, browseId }: { path: string; browseId: string }) =>
    pathname === path || pathname === `/browse/${browseId}`;
  const section = LIBRARY_SECTIONS.find((each) => isAt(LIBRARY_PAGES[each]));
  if (section) return { kind: "library", id: section } as Place;
  const page = (Object.keys(PAGES) as PageName[]).find((each) => isAt(PAGES[each]));
  return page ? { kind: "page", id: page } : null;
}

export const placeOfBrowseId = (browseId: string) => placeOfPath(`/browse/${browseId}`);

/**
 * Whether the page wrote the address with the public name of an artist (`/@name`) or of an album (the playlist of its
 * songs). Only YouTube Music knows the id behind such a name.
 */
export function hasPublicName(address: string): boolean {
  const { pathname, searchParams } = new URL(address);
  if (pathname === "/playlist") return searchParams.get("list")?.startsWith("OLAK5uy_") ?? false;
  return pathname.startsWith("/@");
}

/**
 * YouTube Music's own address, so a reload, a bookmark and the normal page open the same place. Its page drops the part
 * for duplicates while it loads, so a reload there opens the playlist.
 */
export function addressOf(place: Place): string {
  if (place.kind === "library") return LIBRARY_PAGES[place.id].path;
  if (place.kind === "page") return PAGES[place.id].path;
  if (place.kind === "duplicates") {
    if (place.id === INSIDE_EACH) return LIBRARY_START.path + DUPLICATES_PART;
    if (place.id === ACROSS_ALL) return LIBRARY_START.path + DUPLICATES_ACROSS_PART;
    return addressOf({ kind: "playlist", id: place.id }) + DUPLICATES_PART;
  }
  const name = encodeURIComponent(place.id);
  return { playlist: `/playlist?list=${name}`, album: `/browse/${name}`, artist: `/channel/${name}` }[place.kind];
}

/** The name YouTube Music's page itself opens the place by. */
export function browseIdOf(place: Place): string {
  if (place.kind === "library") return LIBRARY_PAGES[place.id].browseId;
  if (place.kind === "page") return PAGES[place.id].browseId;
  if (place.id === INSIDE_EACH || place.id === ACROSS_ALL) return LIBRARY_START.browseId;
  return place.kind === "playlist" || place.kind === "duplicates" ? `VL${place.id}` : place.id;
}

/** The words an address of YouTube Music's search asks for, or null for any other address. */
export function searchOf(address: string): string | null {
  const { pathname, searchParams } = new URL(address);
  return pathname === "/search" ? searchParams.get("q") || null : null;
}

export const isSamePlace = (a: Place, b: Place) => a.kind === b.kind && a.id === b.id;
