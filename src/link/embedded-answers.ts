/** One answer in the page's own script: its address, what was asked, and the answer, each as a JavaScript string. */
const EMBEDDED = /initialData\.push\(\{path: '([^']*)', params: JSON\.parse\('([^']*)'\), data: '([^']*)'\}\)/g;
const ESCAPE = /\\(?:x([\da-f]{2})|u([\da-f]{4})|(.))/gi;
const LETTER_ESCAPES: Record<string, string> = { b: "\b", f: "\f", n: "\n", r: "\r", t: "\t", v: "\v" };

/** The text a JavaScript string stands for. */
function unescaped(literal: string): string {
  return literal.replace(ESCAPE, (_, byte?: string, unit?: string, sign?: string) => {
    const code = byte ?? unit;
    if (code) return String.fromCharCode(Number.parseInt(code, 16));
    return LETTER_ESCAPES[sign ?? ""] ?? sign ?? "";
  });
}

/** The answer for a place that YouTube Music sends inside its page, as JSON text; null when the script holds none. */
export function embeddedAnswer(script: string, browseId: string): string | null {
  for (const [, path = "", params = "", data = ""] of script.matchAll(EMBEDDED)) {
    if (unescaped(path) !== "/browse") continue;
    const asked = JSON.parse(unescaped(params)) as { browseId?: string };
    if (asked.browseId === browseId) return unescaped(data);
  }
  return null;
}
