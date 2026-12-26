import assert from "node:assert/strict";
import { mock, test } from "node:test";
import { Albums } from "../../src/library/albums.ts";
import { Artists } from "../../src/library/artists.ts";
import { Follows } from "../../src/library/follows.ts";
import { LibraryPlaces } from "../../src/library/library-places.ts";
import { Likes } from "../../src/library/likes.ts";
import { NewReleases } from "../../src/library/new-releases.ts";
import { Playlists } from "../../src/library/playlists.ts";
import { YouTubeMusic } from "../../src/library/youtube-music.ts";
import { Reactions } from "../../src/state/reactions.ts";
import { ScreenMessages } from "../../src/state/screen-messages.ts";
import { texts } from "../../src/texts/texts.ts";
import { entry } from "../made-songs.ts";
import { MemoryStore } from "../memory-store.ts";
import { PretendYouTube } from "../pretend/pretend-youtube.ts";

// A message on screen would keep the test process running until it closes.
mock.timers.enable({ apis: ["setTimeout"] });

const TODAY = new Date(2026, 11, 23, 12).getTime();

/** A song without a like, and an artist nobody follows, whose one recent album came out three days ago. */
async function setUp() {
  const youtube = new PretendYouTube();
  const { songs, artists, albums, library } = youtube.music;
  const [artist] = artists;
  const recent = albums.find((album) => album.artist === artist);
  const plain = songs.find(({ like }) => like === "INDIFFERENT");
  assert.ok(artist && recent && plain, "there are an artist with an album and a song without a like");
  library.followed = [];
  for (const album of albums) Object.assign(album, { year: 2001, releasedOn: "2001-01-01" });
  Object.assign(recent, { year: 2026, releasedOn: "2026-12-20" });

  const music = new YouTubeMusic(youtube);
  const store = new MemoryStore();
  const now = () => TODAY;
  const places = new LibraryPlaces(music, store, "account", now);
  const follows = new Follows(music, new Artists(music, store, "account", now), places);
  const parts = { youtube: music, albums: new Albums(music, store, "account", now), library: places, follows };
  const newReleases = new NewReleases(parts, store, "account", now);
  const likes = new Likes(music, new Playlists(music, store, "account"));
  const messages = new ScreenMessages();
  return {
    youtube,
    reactions: new Reactions({
      ...{ likes, follows, newReleases, messages },
      likeByEdit: () => assert.fail("no edit is under way here"),
    }),
    newReleases,
    messages,
    artist,
    recent,
    song: entry(plain.id, { title: plain.title }).song,
    likeInMusic: () => plain.like,
  };
}

test("the same button gives a like and takes it back, each with a message", async () => {
  const { reactions, messages, song, likeInMusic } = await setUp();
  await reactions.toggleLike(song, "like");
  assert.deepEqual([reactions.likeOf(song), likeInMusic()], ["like", "LIKE"]);
  assert.equal(messages.current.value?.text, texts.addedToLiked(song.title));
  await reactions.toggleLike(song, "like");
  assert.deepEqual([reactions.likeOf(song), likeInMusic()], ["none", "INDIFFERENT"]);
  assert.equal(messages.current.value?.text, texts.likeRemoved(song.title));
});

test("a dislike takes the place of a like, and Undo brings the like back", async () => {
  const { youtube, reactions, messages, song, likeInMusic } = await setUp();
  await reactions.toggleLike(song, "like");
  await reactions.toggleLike(song, "dislike");
  assert.deepEqual([reactions.likeOf(song), likeInMusic()], ["dislike", "DISLIKE"]);
  messages.current.value?.buttons[0]?.run();
  await youtube.settled();
  assert.deepEqual([reactions.likeOf(song), likeInMusic()], ["like", "LIKE"]);
});

test("a like that YouTube Music refuses is taken back with a message", async () => {
  const { youtube, reactions, messages, song } = await setUp();
  youtube.failNext("/like/like", "refuse");
  await reactions.toggleLike(song, "like");
  assert.deepEqual([reactions.likeOf(song), messages.current.value?.text], ["none", texts.likeFailed(song.title)]);
});

test("following an artist brings the new releases of that artist", async () => {
  const { youtube, reactions, newReleases, messages, artist, recent } = await setUp();
  await reactions.toggleFollowed(artist.id, artist.name);
  await youtube.settled();
  assert.deepEqual(
    [reactions.isFollowed(artist.id), messages.current.value?.text],
    [true, texts.nowFollowing("Paper Lanterns")],
  );
  assert.deepEqual(
    newReleases.releases.value.map(({ album }) => album.id),
    [recent.id],
  );
});

test("Undo stops following the artist again", async () => {
  const { youtube, reactions, messages, artist } = await setUp();
  await reactions.toggleFollowed(artist.id, artist.name);
  messages.current.value?.buttons[0]?.run();
  await youtube.settled();
  assert.equal(reactions.isFollowed(artist.id), false);
  assert.equal(messages.current.value?.text, texts.noLongerFollowing(artist.name));
  assert.deepEqual(youtube.music.library.followed, []);
});

test("an artist that cannot be followed shows as before, with a message", async () => {
  const { youtube, reactions, messages, artist } = await setUp();
  youtube.failNext("/subscription/subscribe", "refuse");
  await reactions.toggleFollowed(artist.id, artist.name);
  assert.equal(reactions.isFollowed(artist.id), false);
  assert.equal(messages.current.value?.text, texts.followFailed(artist.name));
});
