import assert from "node:assert/strict";
import { test } from "node:test";
import { computed, signal } from "@preact/signals";
import type { Release } from "../../src/library/new-releases.ts";
import { ReleasesView } from "../../src/state/releases-view.ts";

const release = (id: string, kind: string, isSeen = true): Release => ({
  album: { id, title: id, cover: null, kind, year: 2026, artists: [], playlistId: null },
  day: "2026-12-20",
  artistIds: ["artist"],
  isSeen,
});

function open(first: Release[]) {
  const releases = signal(first);
  const unseen = computed(() => releases.value.filter(({ isSeen }) => !isSeen));
  const markSeen = async () => {
    releases.value = releases.value.map((each) => ({ ...each, isSeen: true }));
  };
  return { releases, view: new ReleasesView({ releases, unseen, markSeen }) };
}

const idsOf = (releases: Release[]) => releases.map(({ album }) => album.id);

test("a chosen kind shows only the releases of that kind", () => {
  const { view } = open([release("a", "Album"), release("b", "Single")]);
  view.chosenKind.value = "Single";
  assert.deepEqual(idsOf(view.shown.value), ["b"]);
});

test("all releases show once nothing of the chosen kind is left", () => {
  const { view, releases } = open([release("a", "Album"), release("b", "Single")]);
  view.chosenKind.value = "Single";
  releases.value = [release("a", "Album")];
  assert.deepEqual([view.shownKind.value, idsOf(view.shown.value)], [null, ["a"]]);
});

test("new releases keep their mark on the page after they count as seen", () => {
  const { view, releases } = open([release("a", "Album", false), release("b", "Single")]);
  view.takeUnseen();
  assert.deepEqual([idsOf(releases.value.filter(({ isSeen }) => !isSeen)), [...view.newIds.value]], [[], ["a"]]);
});

test("a new release that arrives while the page is open gets a mark beside the earlier ones", () => {
  const { view, releases } = open([release("a", "Album", false)]);
  view.takeUnseen();
  releases.value = [...releases.value, release("b", "Single", false)];
  view.takeUnseen();
  assert.deepEqual(view.newIds.value, new Set(["a", "b"]));
});
