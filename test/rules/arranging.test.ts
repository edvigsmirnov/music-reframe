import assert from "node:assert/strict";
import { test } from "node:test";
import { arrange, type Move, type Placing, planMoves } from "../../src/rules/arranging.ts";
import { randomOrder } from "../../src/rules/shuffle.ts";

const letters = (text: string) => [...text];

const arrangements: [name: string, current: string, placing: Placing, result: string][] = [
  ["rows go together before another", "abcdef", { ids: ["e", "b"], before: "d" }, "acebdf"],
  ["rows go to the end", "abcd", { ids: ["a", "c"], before: null }, "bdac"],
  ["rows go to the end when the row to stand before is gone", "abcd", { ids: ["a"], before: "x" }, "bcda"],
  ["rows that are gone are passed over", "abcd", { ids: ["x", "a"], before: "d" }, "bcad"],
  ["returned rows stand before their old followers", "acfxz", { ids: ["z", "x"], asIn: letters("axczf") }, "axczf"],
  ["a returned row skips followers that are gone", "adb", { ids: ["b"], asIn: letters("abcd") }, "abd"],
  ["returned rows leave a changed order alone", "dcaXb", { ids: ["X"], asIn: letters("abXcd") }, "dXcab"],
  ["a returned last row goes to the end", "abnz", { ids: ["z"], asIn: letters("abz") }, "abnz"],
  ["a whole order", "abcd", { order: letters("dbca") }, "dbca"],
  ["a row added since stays before its follower", "abNc", { order: letters("cba") }, "Ncba"],
  ["rows added since at the end stay there", "abcNM", { order: letters("cba") }, "cbaNM"],
  ["an order names rows that are gone", "ac", { order: letters("cba") }, "ca"],
];
for (const [name, current, placing, result] of arrangements) {
  test(`${name}: ${current} becomes ${result}`, () => {
    assert.equal(arrange(letters(current), placing).join(""), result);
  });
}

/** Makes the moves the way YouTube Music does. */
function makeMoves(order: string[], moves: Move[]): string[] {
  let rows = [...order];
  for (const { id, before } of moves) {
    rows = rows.filter((each) => each !== id);
    rows.splice(before === null ? rows.length : rows.indexOf(before), 0, id);
  }
  return rows;
}

const orders: [current: string, target: string, count: number][] = [
  ["abcd", "abcd", 0],
  ["abcd", "bcda", 1],
  ["abcd", "dabc", 1],
  ["abcd", "dcba", 3],
  ["abcdef", "badcfe", 3],
  ["", "", 0],
];
for (const [current, target, count] of orders) {
  test(`"${current}" becomes "${target}" in ${count} moves`, () => {
    const moves = planMoves(letters(current), letters(target));
    assert.equal(makeMoves(letters(current), moves).join(""), target);
    assert.equal(moves.length, count);
  });
}

test("moves reach any order of 300 rows", () => {
  let seed = 7;
  const random = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  const current = Array.from({ length: 300 }, (_, index) => `row ${index}`);
  const target = randomOrder(current, random);
  assert.deepEqual(makeMoves(current, planMoves(current, target)), target);
});

test("moves between different rows are refused", () => {
  assert.throws(() => planMoves(["a", "b"], ["a", "c"]), /same rows/);
  assert.throws(() => planMoves(["a", "b"], ["a", "a"]), /same rows/);
});
