import assert from "node:assert/strict";
import { test } from "node:test";
import { presenceIn, songKey } from "../../src/rules/same-song.ts";
import { entry, named } from "../made-songs.ts";

const keyOf = (title: string, artist = "Someone") => songKey({ title, artists: [named(artist)] });

const sameTitles: [title: string, version: string][] = [
  ["Karma Police", "Karma Police (Official Video)"],
  ["Karma Police", "Karma Police - Remastered 2011"],
  ["Karma Police", "KARMA POLICE [HD]"],
  ["Get Lucky", "Get Lucky (feat. Pharrell Williams)"],
  ["Get Lucky", "Get Lucky ft. Pharrell"],
  ["Without Me", "Without Me (with Halsey)"],
  ["Pyat Minut", "Pyat' Minut"],
  ["Jóga", "Joga (Official Music Video)"],
  ["Hey Jude", "Hey Jude - Remastered 2015"],
  ["Hey Jude", "Hey Jude - 50th Anniversary Edition / Remastered"],
  ["Hey Jude", "Hey Jude - US Stereo Version"],
  ["Hey Jude", "Hey Jude - Radio Edit - Remastered"],
  ["Symphony No. 5 - I. Allegro con brio", "Symphony No. 5 - I. Allegro con brio - Remastered"],
  ["Let It Go", 'Let It Go - From "Frozen"/Soundtrack Version'],
  ["Skyfall", "Skyfall - From the Original Motion Picture Soundtrack"],
];
for (const [title, version] of sameTitles) {
  test(`“${version}” is a version of “${title}”`, () => {
    assert.equal(keyOf(version), keyOf(title));
  });
}

const differentTitles: [title: string, other: string][] = [
  ["Creep", "Creep (Live)"],
  ["Creep", "Creep (Acoustic)"],
  ["Creep", "Creep (Live from the Astoria)"],
  ["Creep", "Creep - Live from the Astoria"],
  ["Creep", "Creep (Live / Remastered)"],
  ["Creep", "Creep (Acoustic Video)"],
  ["One More Time", "One More Time (Remix)"],
  ["One More Time", "One More Time (Official Remix)"],
  ["???", "!!!!!!!"],
  ["Childhood", "Child"],
  ["Stay", "Stay With Me"],
  ["Dancing", "Dancing with Myself"],
  ["Группа крови", "Звезда по имени Солнце"],
  ["Symphony No. 5 - I. Allegro con brio - Remastered", "Symphony No. 5 - II. Andante con moto - Remastered"],
  ["The Buggles - Video Killed The Radio Star", "The Buggles - Audio Dream"],
  ["Laufey - From The Start", "Laufey - Clean Air"],
];
for (const [title, other] of differentTitles) {
  test(`“${other}” is another song than “${title}”`, () => {
    assert.notEqual(keyOf(other), keyOf(title));
  });
}

test("the artist's automatic channel counts as the artist, another artist does not", () => {
  assert.equal(keyOf("Du hast", "Rammstein - Topic"), keyOf("Du Hast", "Rammstein"));
  assert.notEqual(keyOf("Hurt", "Johnny Cash"), keyOf("Hurt", "Nine Inch Nails"));
});

test("only the first artist counts, so guests change nothing", () => {
  const alone = songKey({ title: "Get Lucky", artists: [named("Daft Punk")] });
  const withGuest = songKey({ title: "Get Lucky", artists: [named("Daft Punk"), named("Pharrell Williams")] });
  assert.equal(withGuest, alone);
});

test("a list tells the song itself from another version and from a missing one", () => {
  const presence = presenceIn([entry("one", { title: "Creep", artists: [named("Radiohead")] }).song]);
  const song = (id: string, title: string) => entry(id, { title, artists: [named("Radiohead")] }).song;
  assert.equal(presence(song("one", "Creep")), "here");
  assert.equal(presence(song("two", "Creep (Remastered)")), "other version");
  assert.equal(presence(song("three", "Creep (Live)")), null);
});
