import assert from "node:assert/strict";
import { test } from "node:test";
import { YouTubeMusic } from "../../src/library/youtube-music.ts";
import { RefusedRequest } from "../../src/youtube/answer.ts";
import { PretendYouTube } from "../pretend/pretend-youtube.ts";

async function setUp() {
  const youtube = new PretendYouTube();
  const music = new YouTubeMusic(youtube);
  const id = await music.createPlaylist("Rain", "PRIVATE");
  const songs = youtube.music.songs.slice(0, 5).map((song) => song.id);
  const read = async () => (await music.playlistStart(id)).songs.items;
  const videoIds = async () => (await read()).map(({ song }) => song.videoId);
  return { youtube, music, id, songs, read, videoIds };
}

const isRefusal = (code: number, isFinal: boolean) => (error: unknown) => {
  assert.ok(error instanceof RefusedRequest, String(error));
  assert.deepEqual([error.code, error.isFinal], [code, isFinal]);
  return true;
};

test("added songs stand at the end in their order, and the answer names their rows", async () => {
  const { music, id, songs, read, videoIds } = await setUp();
  const added = await music.addSongs(id, songs);
  assert.deepEqual(await videoIds(), songs);
  assert.deepEqual(
    (await read()).map(({ entryId }) => entryId),
    added,
  );
});

test("one unknown song refuses all songs of a request", async () => {
  const { music, id, songs, videoIds } = await setUp();
  await assert.rejects(music.addSongs(id, [...songs, "unknown"]), isRefusal(400, true));
  assert.deepEqual(await videoIds(), []);
});

test("moves and removals change the rows they name", async () => {
  const { music, id, songs, read, videoIds } = await setUp();
  const [a, b, c, d, e] = await music.addSongs(id, songs);
  assert.ok(a && b && c && d && e, "five songs are added");
  await music.moveRows(id, [
    { id: a, before: null },
    { id: e, before: b },
  ]);
  const [, second] = await read();
  assert.ok(second, "there is a second row");
  await music.removeRows(id, [second]);
  assert.deepEqual(await videoIds(), [songs[4], songs[2], songs[3], songs[0]]);
  await assert.rejects(music.removeRows(id, [second]), isRefusal(400, true));
});

test("a playlist gets another name and privacy, and can be deleted", async () => {
  const { youtube, music, id } = await setUp();
  await music.changeHead(id, { title: "Snow", privacy: "UNLISTED" });
  const { title, privacy, isOwn } = await music.playlistStart(id);
  assert.deepEqual({ title, privacy, isOwn }, { title: "Snow", privacy: "UNLISTED", isOwn: true });
  await music.deletePlaylist(id);
  assert.equal(
    youtube.music.playlists.some((playlist) => playlist.id === id),
    false,
  );
});

test("a playlist of someone else refuses changes, and a lost sign-in is told apart", async () => {
  const { youtube, music, id, songs } = await setUp();
  await assert.rejects(music.addSongs("PLdemoAnna", songs), isRefusal(404, true));
  youtube.failNext("/browse/edit_playlist", "sign out");
  await assert.rejects(music.addSongs(id, songs), (error: unknown) => {
    assert.ok(error instanceof RefusedRequest, String(error));
    assert.equal(error.isSignInMissing, true);
    return true;
  });
});

test("a playlist reads as before for a while after an edit when it is told to", async () => {
  const { youtube, music, id, songs, videoIds } = await setUp();
  youtube.staleReads = 2;
  await music.addSongs(id, songs);
  assert.deepEqual([await videoIds(), await videoIds(), await videoIds()], [[], [], songs]);
});
