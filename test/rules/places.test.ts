import assert from "node:assert/strict";
import { test } from "node:test";
import {
  ACROSS_ALL,
  addressOf,
  hasPublicName,
  INSIDE_EACH,
  type Place,
  placeOf,
  searchOf,
} from "../../src/rules/places.ts";

const SITE = "https://music.youtube.com";
const addresses: [address: string, place: Place | null][] = [
  ["/playlist?list=PLone", { kind: "playlist", id: "PLone" }],
  ["/browse/VLPLone", { kind: "playlist", id: "PLone" }],
  ["/browse/MPREb_one", { kind: "album", id: "MPREb_one" }],
  ["/channel/UCone", { kind: "artist", id: "UCone" }],
  ["/browse/UCone", { kind: "artist", id: "UCone" }],
  ["/library/albums", { kind: "library", id: "albums" }],
  ["/browse/FEmusic_library_corpus_track_artists", { kind: "library", id: "artists" }],
  ["/new_releases", { kind: "page", id: "releases" }],
  ["/explore", { kind: "page", id: "recommended" }],
  ["/browse/FEmusic_home", null],
  ["/playlist", null],
  ["/", null],
];
for (const [address, place] of addresses) {
  test(`${address} leads to ${place ? `the ${place.kind} ${place.id}` : "no list of ours"}`, () => {
    assert.deepEqual(placeOf(SITE + address), place);
  });
}

const places: Place[] = [
  { kind: "playlist", id: "PL a&b" },
  { kind: "album", id: "MPREb_a-b" },
  { kind: "artist", id: "UCa_b" },
  { kind: "library", id: "songs" },
  { kind: "library", id: "followed" },
  { kind: "library", id: "history" },
  { kind: "page", id: "releases" },
  { kind: "duplicates", id: "PL a&b" },
  { kind: "duplicates", id: INSIDE_EACH },
  { kind: "duplicates", id: ACROSS_ALL },
];
for (const place of places) {
  test(`the address made for the ${place.kind} ${place.id} leads back to it`, () => {
    assert.deepEqual(placeOf(SITE + addressOf(place)), place);
  });
}

const publicNames: [address: string, hasName: boolean][] = [
  ["/@OddHarbour", true],
  ["/playlist?list=OLAK5uy_one", true],
  ["/playlist?list=PLone", false],
  ["/playlist", false],
  ["/channel/UCone", false],
];
for (const [address, hasName] of publicNames) {
  test(`${address} ${hasName ? "holds" : "does not hold"} a public name`, () => {
    assert.equal(hasPublicName(SITE + address), hasName);
  });
}

const searches: [address: string, typed: string | null][] = [
  ["/search?q=odd+harbour", "odd harbour"],
  ["/search?q=", null],
  ["/search", null],
  ["/playlist?list=PLone&q=x", null],
];
for (const [address, typed] of searches) {
  test(`${address} asks for ${typed ?? "nothing"}`, () => {
    assert.equal(searchOf(SITE + address), typed);
  });
}
