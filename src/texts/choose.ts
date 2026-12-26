import type { Language } from "./language.ts";
import { en } from "./languages/en.ts";

/** The lists by the code of their language. */
export const LANGUAGES: Readonly<Record<string, Language>> = { en };

/** Codes that YouTube Music gives its page, and the list for each where the code does not lead to it. */
const SAME_LANGUAGE: Readonly<Record<string, string>> = { nb: "no", "es-US": "es-419" };

export type Choice = {
  language: Language;
  /** Decides on plural forms, numbers and dates. */
  tag: string;
};

/** The list for a page in the language `pageTag`, such as "de-DE" or "zh-Hant-TW"; English when there is none. */
export function chooseLanguage(pageTag: string): Choice {
  const [base = "", ...parts] = pageTag.split("-");
  // The region comes last in a tag and says more than the script: "zh-Hant-HK" has a list of its own beside "zh-Hant-TW".
  const codes = [...parts.reverse().map((part) => `${base}-${part}`), base];
  for (const code of codes) {
    const language = LANGUAGES[SAME_LANGUAGE[code] ?? code];
    if (language) return { language, tag: pageTag };
  }
  return { language: en, tag: "en" };
}
