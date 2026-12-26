import assert from "node:assert/strict";
import { test } from "node:test";
import { Menu, type OpenMenu } from "../../src/state/menu.ts";
import type { Song } from "../../src/youtube/types.ts";
import { entry } from "../made-songs.ts";

/** A click on a button whose lower left corner is at 40, 60; a key that presses it gives the place 0, 0. */
const clickAt = (clientX: number, clientY: number) =>
  ({
    ...{ clientX, clientY, preventDefault() {}, stopPropagation() {} },
    currentTarget: { getBoundingClientRect: () => ({ left: 40, bottom: 60 }) },
  }) as unknown as MouseEvent;

const placeOf = (menu: OpenMenu | null) => menu && [menu.x, menu.y];

test("a menu opens at the pointer, or below the button a key pressed", () => {
  const menu = new Menu();
  menu.open(clickAt(10, 20), []);
  assert.deepEqual(placeOf(menu.current.value), [10, 20]);
  menu.open(clickAt(0, 0), []);
  assert.deepEqual(placeOf(menu.current.value), [40, 60]);
});

test("a click that opens a menu goes no further: no menu of the page, none of the part around the button", () => {
  const click = new Event("contextmenu", { bubbles: true, cancelable: true });
  Object.defineProperties(click, {
    clientX: { value: 10 },
    clientY: { value: 20 },
    currentTarget: { value: { getBoundingClientRect: () => ({ left: 40, bottom: 60 }) } },
  });
  new Menu().open(click as MouseEvent, []);
  assert.deepEqual([click.defaultPrevented, click.cancelBubble], [true, true]);
});

test("the choice of a playlist stands where its menu stood, and has the songs once they are read", async () => {
  const menu = new Menu();
  menu.open(clickAt(10, 20), []);
  const reading = Promise.withResolvers<Song[]>();
  menu.pickPlaylist(reading.promise);
  const opened = menu.current.value;
  assert.ok(opened && "picking" in opened, "the choice is open");
  assert.deepEqual([placeOf(opened), opened.picking.songs.value], [[10, 20], null]);
  const songs = [entry("a").song];
  reading.resolve(songs);
  assert.equal(await opened.picking.whenRead, songs);
  assert.equal(opened.picking.songs.value, songs);
});

test("rows to move are kept for the choice of a playlist", () => {
  const menu = new Menu();
  const from = { playlistId: "A", entries: [entry("a")] };
  menu.pickPlaylist([entry("a").song], { event: clickAt(10, 20), from });
  const opened = menu.current.value;
  assert.ok(opened && "picking" in opened, "the choice is open");
  assert.deepEqual([opened.picking.from, opened.picking.songs.value], [from, [entry("a").song]]);
});
