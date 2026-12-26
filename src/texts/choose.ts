import type { Language } from "./language.ts";
import { as } from "./languages/as.ts";
import { be } from "./languages/be.ts";
import { bg } from "./languages/bg.ts";
import { bn } from "./languages/bn.ts";
import { cs } from "./languages/cs.ts";
import { de } from "./languages/de.ts";
import { en } from "./languages/en.ts";
import { es } from "./languages/es.ts";
import { es419 } from "./languages/es-419.ts";
import { fr } from "./languages/fr.ts";
import { frCA } from "./languages/fr-CA.ts";
import { gu } from "./languages/gu.ts";
import { hi } from "./languages/hi.ts";
import { id } from "./languages/id.ts";
import { it } from "./languages/it.ts";
import { ja } from "./languages/ja.ts";
import { km } from "./languages/km.ts";
import { kn } from "./languages/kn.ts";
import { ko } from "./languages/ko.ts";
import { lo } from "./languages/lo.ts";
import { mk } from "./languages/mk.ts";
import { ml } from "./languages/ml.ts";
import { mr } from "./languages/mr.ts";
import { ms } from "./languages/ms.ts";
import { my } from "./languages/my.ts";
import { ne } from "./languages/ne.ts";
import { or } from "./languages/or.ts";
import { pa } from "./languages/pa.ts";
import { pl } from "./languages/pl.ts";
import { pt } from "./languages/pt.ts";
import { ptPT } from "./languages/pt-PT.ts";
import { ru } from "./languages/ru.ts";
import { si } from "./languages/si.ts";
import { sk } from "./languages/sk.ts";
import { sl } from "./languages/sl.ts";
import { ta } from "./languages/ta.ts";
import { te } from "./languages/te.ts";
import { th } from "./languages/th.ts";
import { uk } from "./languages/uk.ts";
import { vi } from "./languages/vi.ts";
import { zhCN } from "./languages/zh-CN.ts";
import { zhHK } from "./languages/zh-HK.ts";
import { zhTW } from "./languages/zh-TW.ts";

/** The lists by the code of their language. */
export const LANGUAGES: Readonly<Record<string, Language>> = {
  as,
  be,
  bg,
  bn,
  cs,
  de,
  en,
  es,
  "es-419": es419,
  fr,
  "fr-CA": frCA,
  gu,
  hi,
  id,
  it,
  ja,
  km,
  kn,
  ko,
  lo,
  mk,
  ml,
  mr,
  ms,
  my,
  ne,
  or,
  pa,
  pl,
  pt,
  "pt-PT": ptPT,
  ru,
  si,
  sk,
  sl,
  ta,
  te,
  th,
  uk,
  vi,
  "zh-CN": zhCN,
  "zh-HK": zhHK,
  "zh-TW": zhTW,
};

/** Languages that use the list of another code: `nb` is Norwegian Bokmål, which YouTube Music calls `no`. */
const SAME_LANGUAGE: Readonly<Record<string, string>> = { nb: "no", "es-US": "es-419" };

export type Choice = {
  language: Language;
  /** Decides on plural forms, numbers and dates. */
  tag: string;
};

/** The list for a page in the language `pageTag`, such as "de-DE" or "zh-Hant-TW"; English when there is none. */
export function chooseLanguage(pageTag: string, languages = LANGUAGES): Choice {
  const [base = "", ...parts] = pageTag.split("-");
  const codes = [...parts.map((part) => `${base}-${part}`), base];
  for (const code of codes) {
    const language = languages[SAME_LANGUAGE[code] ?? code];
    if (language) return { language, tag: pageTag };
  }
  return { language: en, tag: "en" };
}
