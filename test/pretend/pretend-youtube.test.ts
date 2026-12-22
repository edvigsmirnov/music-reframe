import assert from "node:assert/strict";
import { test } from "node:test";
import { YouTubeMusic } from "../../src/library/youtube-music.ts";
import type { RequestPath } from "../../src/shared/messages.ts";
import { readAccount } from "../../src/youtube/account.ts";
import { readPlaylistList } from "../../src/youtube/library.ts";
import { readMoreSongs, readPlaylist } from "../../src/youtube/playlist.ts";
import type { Entry, PlaylistInfo } from "../../src/youtube/types.ts";
import { LARGE_PLAYLIST } from "./music.ts";
import { FOUND_PER_ANSWER, PretendYouTube } from "./pretend-youtube.ts";

async function ask(youtube: PretendYouTube, path: RequestPath, body: Record<string, unknown>): Promise<unknown> {
  return JSON.parse(await youtube.call("request", { path, body }));
}

async function readAllPlaylists(youtube: PretendYouTube): Promise<PlaylistInfo[]> {
  const first = readPlaylistList(await ask(youtube, "/browse", { browseId: "FEmusic_liked_playlists" }));
  const playlists = [...first.items];
  for (let { next } = first; next; ) {
    const page = readPlaylistList(await ask(youtube, "/browse", { continuation: next }));
    playlists.push(...page.items);
    next = page.next;
  }
  return playlists;
}

async function readAllSongs(youtube: PretendYouTube, playlistId: string): Promise<Entry[]> {
  const { songs } = readPlaylist(await ask(youtube, "/browse", { browseId: `VL${playlistId}` }));
  const entries = [...songs.items];
  for (let { next } = songs; next; ) {
    const page = readMoreSongs(await ask(youtube, "/browse", { continuation: next }), entries.length);
    entries.push(...page.items);
    next = page.next;
  }
  return entries;
}

test("the library of the pretend YouTube Music reads as 30 playlists over two answers", async () => {
  const youtube = new PretendYouTube();
  const playlists = await readAllPlaylists(youtube);
  assert.deepEqual(
    playlists.map(({ title }) => title),
    youtube.music.playlists.map(({ title }) => title),
  );
  assert.equal(playlists.length, 30);
  assert.equal(youtube.requests.length, 2);
});

test("the large playlist reads as 5,000 entries of their own, 100 an answer", async () => {
  const youtube = new PretendYouTube();
  const large = youtube.music.playlists.find(({ title }) => title === LARGE_PLAYLIST);
  assert.ok(large, "the library has the large playlist");
  const entries = await readAllSongs(youtube, large.id);
  assert.equal(entries.length, 5000);
  assert.equal(new Set(entries.map(({ entryId }) => entryId)).size, 5000);
  assert.equal(youtube.requests.length, 50);
});

test("a song keeps its title, artists, album, length and like on the way through an answer", async () => {
  const youtube = new PretendYouTube();
  const playlist = youtube.music.playlists.find(({ entries }) => entries.some(({ song }) => song.artists.length === 2));
  assert.ok(playlist, "a playlist has a song of two artists");
  const index = playlist.entries.findIndex(({ song }) => song.artists.length === 2);
  const made = playlist.entries[index]?.song;
  const read = (await readAllSongs(youtube, playlist.id))[index]?.song;
  assert.ok(made && read);
  assert.deepEqual(
    [read.videoId, read.title, read.artists, read.album, read.seconds, read.isAvailable],
    [made.id, made.title, made.artists, { id: made.album.id, name: made.album.title }, made.seconds, made.isAvailable],
  );
});

const heads: [title: string, isOwn: boolean, privacy: string | null, songCount: number][] = [
  ["Night drive", true, "PRIVATE", 100],
  ["Winter mix", false, null, 38],
  ["Nothing here yet", true, "PRIVATE", 0],
];
for (const [title, isOwn, privacy, songCount] of heads) {
  test(`the first answer for "${title}" reads as ${isOwn ? "an own" : "someone else's"} playlist`, async () => {
    const youtube = new PretendYouTube();
    const made = youtube.music.playlists.find((playlist) => playlist.title === title);
    assert.ok(made, "the library has the playlist");
    const read = readPlaylist(await ask(youtube, "/browse", { browseId: `VL${made.id}` }));
    assert.deepEqual(
      [read.title, read.isOwn, read.privacy, read.songs.items.length],
      [title, isOwn, privacy, songCount],
    );
  });
}

test("the account is there when signed in and missing when signed out", async () => {
  const youtube = new PretendYouTube();
  assert.equal(readAccount(await ask(youtube, "/account/account_menu", {}))?.name, "Demo Listener");
  youtube.isSignedIn = false;
  assert.equal(readAccount(await ask(youtube, "/account/account_menu", {})), null);
});

test("a planned fault hits one request to its address and no other", async () => {
  const youtube = new PretendYouTube();
  youtube.failNext("/browse", "refuse");
  await ask(youtube, "/account/account_menu", {});
  const browse = () => ask(youtube, "/browse", { browseId: "VLLM" });
  await assert.rejects(browse, /refused \/browse/);
  assert.equal(readPlaylist(await browse()).title, "Liked Music");
});

test("an artist of the pretend YouTube Music has all releases on the page and in the full lists behind it", async () => {
  const youtube = new PretendYouTube();
  const music = new YouTubeMusic(youtube);
  const releasesOf = (id: string) => youtube.music.albums.filter(({ artist }) => artist.id === id);
  const made = youtube.music.artists.find(({ id }) => releasesOf(id).filter(({ type }) => type === "Album").length > 3);
  assert.ok(made, "an artist has more albums than the page shows");
  const artist = await music.artist(made.id);
  const lists = await Promise.all(artist.moreReleases.map((list) => music.releases(list)));
  const read = new Set([...artist.releases, ...lists.flat()].map(({ id }) => id));
  assert.equal(artist.name, made.name);
  assert.deepEqual(read, new Set(releasesOf(made.id).map(({ id }) => id)));
});

test("a search of the pretend YouTube Music goes on until all songs of an artist are found", async () => {
  const youtube = new PretendYouTube();
  const music = new YouTubeMusic(youtube);
  const made = youtube.music.songs.filter(({ title, artists }) =>
    [title, ...artists.map(({ name }) => name)].join(" ").includes("Odd Harbour"),
  );
  assert.ok(made.length > FOUND_PER_ANSWER, "the songs need more than one answer");
  const { items, next } = await music.searchOfKind("odd harbour", "song");
  const found = [...items];
  for (let token = next; token; ) {
    const page = await music.moreFound(token, "song");
    found.push(...page.items);
    token = page.next;
  }
  assert.equal(found.length, made.length);
});
