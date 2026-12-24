import assert from "node:assert/strict";
import { test } from "node:test";
import { reverseSteps, type Step, showStep, startOf } from "../../src/rules/edit-steps.ts";
import { entry } from "../made-songs.ts";

const rows = (letters: string) => [...letters].map((letter) => entry(letter));
const same = (id: string) => id;
const idsAfter = (letters: string, step: Step, currentId = same) =>
  showStep(rows(letters), startOf(step), currentId)
    .map(({ entryId }) => entryId)
    .join("");

const insertion: Step = {
  ...{ kind: "insert", playlistId: "A", entries: rows("xy"), keepsRepeats: false },
  placing: { ids: ["x", "y"], before: "b" },
};

const shown: [name: string, step: Step, before: string, after: string][] = [
  ["added rows stand at their place", insertion, "abc", "axybc"],
  ["rows that arrived already are not shown twice", insertion, "abcxy", "axybc"],
  ["removed rows are gone", { kind: "remove", playlistId: "A", entries: rows("ac"), onlyIfIn: null }, "abc", "b"],
  [
    "moved rows stand at their place",
    { kind: "arrange", playlistId: "A", placing: { ids: ["c"], before: "a" } },
    "abc",
    "cab",
  ],
  ["another name leaves the rows alone", { kind: "head", playlistId: "A", change: { title: "B" } }, "abc", "abc"],
];
for (const [name, step, before, after] of shown) {
  test(`${name}: ${before} shows as ${after}`, () => {
    assert.equal(idsAfter(before, step), after);
  });
}

test("a step finds rows by the ids they have now", () => {
  const nowCalled = (id: string) => (id === "x" ? "X" : id);
  assert.equal(idsAfter("abXc", insertion, nowCalled), "aXybc");
});

test("rows that were left out are not shown", () => {
  const course = { ...startOf(insertion), leftOut: ["x"] };
  assert.deepEqual(
    showStep(rows("ab"), course, same).map(({ entryId }) => entryId),
    ["a", "y", "b"],
  );
});

test("a step that did nothing has nothing to take back", () => {
  const steps: Step[] = [
    insertion,
    { kind: "remove", playlistId: "A", entries: rows("a"), onlyIfIn: null },
    { kind: "arrange", playlistId: "A", placing: { order: ["b", "a"] } },
    { kind: "head", playlistId: "A", change: { title: "B" } },
    { kind: "create", playlistId: "new", title: "New", privacy: "PRIVATE" },
    { kind: "delete", playlistId: "A", onlyIfEmpty: false },
    { kind: "like", songs: [entry("a").song], like: "like" },
  ];
  assert.deepEqual(reverseSteps(steps.map(startOf)), []);
});

test("only the changed part of a playlist's head changes back", () => {
  const course = {
    ...startOf({ kind: "head", playlistId: "A", change: { title: "New" } }),
    headBefore: { title: "Old", privacy: "PUBLIC" as const },
  };
  assert.deepEqual(reverseSteps([course]), [{ kind: "head", playlistId: "A", change: { title: "Old" } }]);
});
