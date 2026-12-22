import assert from "node:assert/strict";
import { test } from "node:test";
import { embeddedAnswer } from "../../src/link/embedded-answers.ts";

const push = (path: string, params: string, data: string) =>
  `initialData.push({path: '${path}', params: JSON.parse('${params}'), data: '${data}'});`;

const GUIDE = push("\\/guide", "\\x7b\\x7d", "\\x7b\\x22guide\\x22:1\\x7d");
const PLAYLIST = push(
  "\\/browse",
  "\\x7b\\x22browseId\\x22:\\x22VLone\\x22\\x7d",
  "\\x7b\\x22title\\x22:\\x22Don\\x27t \\\\\\x22stop\\\\\\x22 • \\u0420\\x22\\x7d",
);
const SCRIPT = `try {const initialData = [];${GUIDE}${PLAYLIST}} catch (e) {}`;

test("the answer in the page is found by its place and unescaped", () => {
  assert.deepEqual(JSON.parse(embeddedAnswer(SCRIPT, "VLone") ?? "null"), { title: 'Don\'t "stop" • Р' });
});

test("an answer for another place is not taken", () => {
  assert.equal(embeddedAnswer(SCRIPT, "VLother"), null);
});

test("a script that has only partly arrived gives no answer", () => {
  assert.equal(embeddedAnswer(SCRIPT.slice(0, SCRIPT.indexOf(" • ")), "VLone"), null);
});
