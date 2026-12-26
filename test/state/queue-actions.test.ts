import assert from "node:assert/strict";
import { mock, test } from "node:test";
import { Albums } from "../../src/library/albums.ts";
import { Artists } from "../../src/library/artists.ts";
import { Playlists } from "../../src/library/playlists.ts";
import { SongLists } from "../../src/library/song-lists.ts";
import { YouTubeMusic } from "../../src/library/youtube-music.ts";
import { Player } from "../../src/player/player.ts";
import { QueueActions } from "../../src/state/queue-actions.ts";
import { ScreenMessages } from "../../src/state/screen-messages.ts";
import { texts } from "../../src/texts/texts.ts";
import { entry } from "../made-songs.ts";
import { MemoryStore } from "../memory-store.ts";
import { nextAnswer } from "../pretend/discovery-answers.ts";
import { PretendYouTube, SONGS_PER_ANSWER } from "../pretend/pretend-youtube.ts";

// A message on screen would keep the test process running until it closes.
mock.timers.enable({ apis: ["setTimeout"] });

/** An empty queue, and an album of four songs or more that can all be played. */
async function setUp() {
  const youtube = new PretendYouTube();
  const made = youtube.music.albums.find(({ songs }) => songs.length > 3 && songs.every((song) => song.isAvailable));
  assert.ok(made, "an album has four songs that can be played");
  const music = new YouTubeMusic(youtube);
  const store = new MemoryStore();
  const albums = new Albums(music, store, "account");
  const artists = new Artists(music, store, "account");
  const songLists = new SongLists(new Playlists(music, store, "account"), albums, artists);
  const player = new Player(youtube);
  const messages = new ScreenMessages();
  const { songs } = await music.album(made.id);
  return {
    youtube,
    actions: new QueueActions({ player, youtube: music, songLists, albums, artists, messages }),
    player,
    messages,
    made,
    songs,
    /** The places in the album of the songs in the queue. */
    queued: () => player.queue.value?.songs.map(({ videoId }) => songs.findIndex((song) => song.videoId === videoId)),
    radiosAsked: () => youtube.requests.filter(({ path }) => path === "/next").map(({ body }) => body.playlistId),
  };
}

for (const [where, after, said] of [
  ["next", [0, 2, 1], texts.playingNext(1)],
  ["end", [0, 1, 2], texts.addedToQueue(1)],
] as const) {
  test(`a song added with "${where}" makes the queue ${after} and says so`, async () => {
    const { actions, player, messages, songs, queued } = await setUp();
    await player.playFrom(songs.slice(0, 2), 0, { title: "Album", place: null });
    await actions.add(songs.slice(2, 3), where);
    assert.deepEqual([queued(), messages.current.value?.text], [after, said]);
  });
}

test("a song added to an empty queue plays without a message", async () => {
  const { actions, player, messages, songs, queued } = await setUp();
  await actions.add(songs.slice(0, 1), "end");
  assert.deepEqual([queued(), player.state.value.seconds], [[0], 0]);
  assert.equal(messages.current.value, null);
});

test("songs that are not available leave the queue empty and say so", async () => {
  const { actions, player, messages } = await setUp();
  await actions.add([entry("gone", { isAvailable: false }).song], "next");
  assert.deepEqual([player.queue.value, messages.current.value?.text], [null, texts.nothingToPlay]);
});

test("an album that was never open is read and added as a whole", async () => {
  const { actions, player, messages, made, songs, queued } = await setUp();
  await player.playFrom(songs.slice(0, 1), 0, { title: "Song", place: null });
  await actions.addPlace({ kind: "album", id: made.id }, "end");
  assert.deepEqual(queued(), [0, ...songs.keys()]);
  assert.equal(messages.current.value?.text, texts.addedToQueue(songs.length));
});

test("a message tells that the songs are read, and goes when they play in an empty queue", async () => {
  const { youtube, actions, messages, made, songs, queued } = await setUp();
  const { answer } = youtube.holdAnswers();
  const adding = actions.addPlace({ kind: "album", id: made.id }, "end");
  assert.equal(messages.current.value?.text, texts.readingSongs);
  answer();
  await adding;
  assert.deepEqual([queued(), messages.current.value], [[...songs.keys()], null]);
});

test("a playlist whose reading breaks off after the first songs does not join the queue, and a message says so", async () => {
  const { youtube, actions, player, messages, songs, queued } = await setUp();
  const [song] = youtube.music.songs;
  assert.ok(song, "there is a song");
  const entries = Array.from({ length: SONGS_PER_ANSWER + 1 }, (_, place) => ({ id: `long-${place}`, song }));
  youtube.music.playlists.push({ id: "PLlong", title: "Long", owner: null, privacy: "PRIVATE", entries });
  await player.playFrom(songs.slice(0, 1), 0, { title: "Song", place: null });
  const { call } = youtube;
  youtube.call = async (name, send) => {
    const answer = await call(name, send);
    if (name === "request") youtube.failNext("/browse", "refuse");
    return answer;
  };
  await actions.addPlace({ kind: "playlist", id: "PLlong" }, "end");
  assert.deepEqual([queued(), messages.current.value?.text], [[0], texts.songsUnread]);
});

test("a radio without other songs leaves the queue as it was and says that there is none", async () => {
  const { youtube, actions, player, messages, songs, queued } = await setUp();
  const [song] = songs;
  const made = youtube.music.songs.find(({ id }) => id === song?.videoId);
  assert.ok(song && made, "the pretend library has the song");
  await player.playFrom(songs.slice(0, 3), 0, { title: "Album", place: null });
  const { call } = youtube;
  youtube.call = async (name, send) => {
    const answer = await call(name, send);
    return name === "request" ? (JSON.stringify(nextAnswer([made], null, null)) as typeof answer) : answer;
  };
  await actions.startRadioOfSong(song);
  assert.deepEqual([queued(), messages.current.value?.text], [[0, 1, 2], texts.noRadio(song.title)]);
});

test("the message after Clear brings the songs back", async () => {
  const { actions, player, messages, songs, queued } = await setUp();
  await player.playFrom(songs.slice(0, 3), 0, { title: "Album", place: null });
  await actions.clear();
  assert.deepEqual([queued(), messages.current.value?.text], [[0], texts.clearedQueue(2)]);
  messages.current.value?.buttons[0]?.run();
  assert.deepEqual(queued(), [0, 1, 2]);
});

for (const kind of ["playlist", "album", "artist"] as const) {
  test(`the radio of a place of the kind ${kind} plays under its name`, async () => {
    const { actions, player, made, radiosAsked } = await setUp();
    const id = { playlist: "PLdemo0", album: made.id, artist: made.artist.id }[kind];
    const radio = { playlist: "RDAMPLPLdemo0", album: `RDAMPLOLAK5uy_${id}`, artist: `RDEM${id}` }[kind];
    await actions.startRadio({ kind, id }, "Name");
    assert.deepEqual([radiosAsked(), player.queue.value?.source?.title], [[radio], texts.radioOf("Name")]);
  });
}

test("the radio of the playing song lets it play on and says what comes next", async () => {
  const { actions, player, messages, songs } = await setUp();
  const [song] = songs;
  assert.ok(song, "the album has a song");
  await player.playFrom(songs, 0, { title: "Album", place: null });
  await player.seek(40);
  await actions.startRadioOfSong(song);
  assert.deepEqual([player.song.value?.videoId, player.state.value.seconds], [song.videoId, 40]);
  assert.equal(player.queue.value?.source?.title, texts.radioOf(song.title));
  assert.equal(messages.current.value?.text, texts.radioFollows(song.title));
});

test("the radio of another song starts with that song", async () => {
  const { actions, player, songs } = await setUp();
  const other = songs[1];
  assert.ok(other, "the album has a second song");
  await player.playFrom(songs.slice(0, 1), 0, { title: "Album", place: null });
  await actions.startRadioOfSong(other);
  assert.deepEqual([player.song.value?.videoId, player.queue.value?.index], [other.videoId, 0]);
  assert.equal(player.queue.value?.source?.title, texts.radioOf(other.title));
});

test("a radio that YouTube Music refuses leaves the queue as it was and says so", async () => {
  const { youtube, actions, player, messages, songs, queued } = await setUp();
  await player.playFrom(songs.slice(0, 2), 0, { title: "Album", place: null });
  youtube.failNext("/next", "refuse");
  await actions.startRadio({ kind: "playlist", id: "PLdemo0" }, "Night drive");
  assert.deepEqual([queued(), messages.current.value?.text], [[0, 1], texts.noRadio("Night drive")]);
});
