// A made-up library of real size: 24 artists, about 1,000 songs, 30 playlists, one of them with 5,000 songs.
// The same seed gives the same library each time.

export type DemoArtist = { id: string; name: string };
export type DemoAlbum = {
  id: string;
  title: string;
  artist: DemoArtist;
  year: number;
  /** The day it came out, such as "2026-03-14". */
  releasedOn: string;
  type: string;
  songs: DemoSong[];
};
export type DemoSong = {
  id: string;
  title: string;
  artists: DemoArtist[];
  album: DemoAlbum;
  seconds: number;
  like: "LIKE" | "DISLIKE" | "INDIFFERENT";
  isAvailable: boolean;
};
export type DemoEntry = { id: string; song: DemoSong };
export type DemoPlaylist = {
  id: string;
  title: string;
  /** Null for the playlists of the account itself. */
  owner: string | null;
  privacy: "PRIVATE" | "UNLISTED" | "PUBLIC";
  /** The people of a shared playlist, in the words of YouTube Music. */
  collaborators?: string;
  entries: DemoEntry[];
};
export type DemoMusic = {
  artists: DemoArtist[];
  albums: DemoAlbum[];
  songs: DemoSong[];
  /** Recordings of some of the songs, with ids of their own. */
  videos: DemoSong[];
  playlists: DemoPlaylist[];
  library: DemoLibrary;
};
export type DemoLibrary = {
  songs: DemoSong[];
  albums: DemoAlbum[];
  /** The artists of the library's songs. */
  artists: DemoArtist[];
  followed: DemoArtist[];
  /** The last played first. */
  history: DemoSong[];
};

export const LARGE_PLAYLIST = "Everything";
const LARGE_PLAYLIST_SONGS = 5000;

const ARTISTS = [
  ...["Paper Lanterns", "Северный Ветер", "Odd Harbour", "Maren Holt", "The Quiet Engines", "Velvet Meridian"],
  ...["Солнечный Круг", "Ghost Orchard", "Lumen & Ash", "Tall Pines", "Coral Static", "Nadia Verner", "Iron Lullaby"],
  ...["Дальний Берег", "Glass Harvest", "The Slow Comets", "Fennel", "Harbour Lights Orchestra", "Birch & Bone"],
  ...["Midnight Cartographers", "Élodie Marchand", "Saltwater Choir", "Zero Meridian", "Hollow Kings"],
];
const FIRST_WORDS = [
  ...["Silver", "Hollow", "Burning", "Quiet", "Winter", "Paper"],
  ...["Broken", "Golden", "Distant", "Velvet", "Electric", "Lonely"],
];
const SECOND_WORDS = [
  ...["Rivers", "Morning", "Signal", "Garden", "Mirrors", "Avenue"],
  ...["Thunder", "Letters", "Horizon", "Machines", "Winter", "Coast"],
];
const RUSSIAN_TITLES = [
  ...["Тихий свет", "Долгая дорога домой", "Снег в апреле", "Город без имени"],
  ...["Северное сияние", "Письма", "Река", "Последний трамвай"],
];
const LONG_TITLES = [
  "The Night We Drove Along the Coast Until the Radio Gave Up and the Sea Took Over (Live at the Old Harbour Hall, 2019 Remaster)",
  "I Can't Remember What You Said but I Remember Where You Stood (feat. Nadia Verner & The Saltwater Choir)",
];
const TITLE_ENDINGS = [" (Live)", " (Acoustic)", " - Remastered 2011"];

/** The place of "Morning" among the own playlists; a private playlist cannot be shared, and this one is public. */
const SHARED_PLAYLIST = 4;
const OWN_PLAYLISTS: [title: string, songCount: number][] = [
  ["Night drive", 240],
  ["Paper Lanterns", 64],
  ["Северный Ветер", 48],
  ["Favourite songs", 131],
  ["Morning", 37],
  ["Work, no words", 92],
  ["Odd Harbour", 55],
  [LARGE_PLAYLIST, LARGE_PLAYLIST_SONGS],
  ["Old tapes", 118],
  ["Солнечный Круг", 41],
  ["Rain", 63],
  ["Ghost Orchard", 33],
  ["To sort", 176],
  ["Tall Pines", 22],
  ["Дальний Берег", 58],
  ["Loud", 84],
  ["Coral Static", 19],
  ["Live recordings from small halls and churches", 72],
  ["Sunday", 45],
  ["Iron Lullaby", 36],
  ["Fennel", 15],
  ["Discoveries 2026", 103],
  ["Discoveries 2025", 140],
  ["Zero Meridian", 31],
  ["Birch & Bone", 24],
  ["Running", 50],
  ["Élodie Marchand", 18],
  ["Nothing here yet", 0],
];

/** Numbers from 0 up to 1 that look random and repeat for the same seed (the mulberry32 generator). */
function seededRandom(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 2 ** 32;
  };
}

/** A day of the year that follows from the number of the album. */
const dayIn = (year: number, album: number) =>
  [year, 12 - ((album * 5) % 12), 1 + ((album * 7) % 20)].map((part) => String(part).padStart(2, "0")).join("-");

/** As on YouTube Music, the ids of entries repeat from playlist to playlist. */
export const toEntries = (songs: DemoSong[]): DemoEntry[] =>
  songs.map((song, index) => ({ id: `ENTRY${index}`, song }));

export function makeMusic(seed = 7): DemoMusic {
  const random = seededRandom(seed);
  const between = (min: number, max: number) => min + Math.floor(random() * (max - min + 1));
  const pick = <Value>(values: readonly Value[]) => values[between(0, values.length - 1)] as Value;
  const artists = ARTISTS.map((name, index) => ({ id: `UCdemo${index}`, name }));
  const albums: DemoAlbum[] = [];
  const songs: DemoSong[] = [];

  const makeTitle = (artist: DemoArtist) => {
    if (/[А-я]/.test(artist.name)) return pick(RUSSIAN_TITLES);
    if (random() < 0.03) return pick(LONG_TITLES);
    const ending = random() < 0.08 ? pick(TITLE_ENDINGS) : "";
    return `${pick(FIRST_WORDS)} ${pick(SECOND_WORDS)}${ending}`;
  };

  const addAlbum = (artist: DemoArtist, type: string) => {
    const title = makeTitle(artist);
    const year = between(1994, 2026);
    const album: DemoAlbum = {
      id: `MPREb_demo${albums.length}`,
      title,
      artist,
      year,
      releasedOn: dayIn(year, albums.length),
      type,
      songs: [],
    };
    const trackCount = type === "Album" ? between(8, 13) : type === "EP" ? between(3, 5) : 1;
    for (let track = 0; track < trackCount; track++) {
      const guest = random() < 0.06 ? [pick(artists.filter((other) => other !== artist))] : [];
      const song: DemoSong = {
        id: `demo-song-${songs.length}`,
        title: type === "Single" ? title : makeTitle(artist),
        artists: [artist, ...guest],
        album,
        seconds: between(95, 480),
        like: random() < 0.18 ? "LIKE" : "INDIFFERENT",
        isAvailable: random() >= 0.01,
      };
      songs.push(song);
      album.songs.push(song);
    }
    albums.push(album);
  };
  for (const artist of artists) {
    addAlbum(artist, "Album");
    addAlbum(artist, "Album");
    for (let more = between(1, 6); more > 0; more--) addAlbum(artist, pick(["Album", "Album", "EP", "Single"]));
  }

  /** Every song once in a random order, and again in another order when more are wanted. */
  const drawSongs = (count: number) => {
    const drawn: DemoSong[] = [];
    while (drawn.length < count) {
      const pool = songs.slice();
      while (pool.length && drawn.length < count) drawn.push(...pool.splice(between(0, pool.length - 1), 1));
    }
    return drawn;
  };

  const own = OWN_PLAYLISTS.map(([title, count], index): DemoPlaylist => {
    const privacy = index % 9 === 4 ? "PUBLIC" : "PRIVATE";
    const playlist = {
      id: `PLdemo${index}`,
      title,
      owner: null,
      privacy,
      entries: toEntries(drawSongs(count)),
    } as const;
    return index === SHARED_PLAYLIST ? { ...playlist, collaborators: "by You and 1 other" } : playlist;
  });
  const liked = songs.filter(({ like }) => like === "LIKE");
  const playlists: DemoPlaylist[] = [
    { id: "LM", title: "Liked Music", owner: "YouTube Music", privacy: "PRIVATE", entries: toEntries(liked) },
    ...own.slice(0, 7),
    { id: "PLdemoAnna", title: "Winter mix", owner: "Anna", privacy: "PUBLIC", entries: toEntries(drawSongs(38)) },
    ...own.slice(7),
  ];
  const videos = songs.filter((_, index) => index % 9 === 0).map((song) => ({ ...song, id: `${song.id}-video` }));
  const library: DemoLibrary = {
    songs: songs.filter((_, index) => index % 3 === 0),
    albums: albums.filter(({ type }, index) => type === "Album" && index % 2 === 0),
    artists,
    followed: artists.filter((_, index) => index % 2 === 0),
    history: drawSongs(120),
  };
  return { artists, albums, songs, videos, playlists, library };
}
