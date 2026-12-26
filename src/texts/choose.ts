import type { Language } from "./language.ts";
import { af } from "./languages/af.ts";
import { am } from "./languages/am.ts";
import { as } from "./languages/as.ts";
import { az } from "./languages/az.ts";
import { be } from "./languages/be.ts";
import { bg } from "./languages/bg.ts";
import { bn } from "./languages/bn.ts";
import { bs } from "./languages/bs.ts";
import { ca } from "./languages/ca.ts";
import { cs } from "./languages/cs.ts";
import { da } from "./languages/da.ts";
import { de } from "./languages/de.ts";
import { el } from "./languages/el.ts";
import { en } from "./languages/en.ts";
import { es } from "./languages/es.ts";
import { es419 } from "./languages/es-419.ts";
import { et } from "./languages/et.ts";
import { eu } from "./languages/eu.ts";
import { fi } from "./languages/fi.ts";
import { fil } from "./languages/fil.ts";
import { fr } from "./languages/fr.ts";
import { frCA } from "./languages/fr-CA.ts";
import { gl } from "./languages/gl.ts";
import { gu } from "./languages/gu.ts";
import { hi } from "./languages/hi.ts";
import { hr } from "./languages/hr.ts";
import { hu } from "./languages/hu.ts";
import { hy } from "./languages/hy.ts";
import { id } from "./languages/id.ts";
import { is } from "./languages/is.ts";
import { it } from "./languages/it.ts";
import { ja } from "./languages/ja.ts";
import { ka } from "./languages/ka.ts";
import { kk } from "./languages/kk.ts";
import { km } from "./languages/km.ts";
import { kn } from "./languages/kn.ts";
import { ko } from "./languages/ko.ts";
import { ky } from "./languages/ky.ts";
import { lo } from "./languages/lo.ts";
import { lt } from "./languages/lt.ts";
import { lv } from "./languages/lv.ts";
import { mk } from "./languages/mk.ts";
import { ml } from "./languages/ml.ts";
import { mn } from "./languages/mn.ts";
import { mr } from "./languages/mr.ts";
import { ms } from "./languages/ms.ts";
import { my } from "./languages/my.ts";
import { ne } from "./languages/ne.ts";
import { nl } from "./languages/nl.ts";
import { no } from "./languages/no.ts";
import { or } from "./languages/or.ts";
import { pa } from "./languages/pa.ts";
import { pl } from "./languages/pl.ts";
import { pt } from "./languages/pt.ts";
import { ptPT } from "./languages/pt-PT.ts";
import { ro } from "./languages/ro.ts";
import { ru } from "./languages/ru.ts";
import { si } from "./languages/si.ts";
import { sk } from "./languages/sk.ts";
import { sl } from "./languages/sl.ts";
import { sq } from "./languages/sq.ts";
import { sr } from "./languages/sr.ts";
import { sv } from "./languages/sv.ts";
import { sw } from "./languages/sw.ts";
import { ta } from "./languages/ta.ts";
import { te } from "./languages/te.ts";
import { th } from "./languages/th.ts";
import { tr } from "./languages/tr.ts";
import { uk } from "./languages/uk.ts";
import { uz } from "./languages/uz.ts";
import { vi } from "./languages/vi.ts";
import { zhCN } from "./languages/zh-CN.ts";
import { zhHK } from "./languages/zh-HK.ts";
import { zhTW } from "./languages/zh-TW.ts";
import { zu } from "./languages/zu.ts";
import { serbianInLatin } from "./serbian-latin.ts";

/** The lists by the code of their language. */
export const LANGUAGES: Readonly<Record<string, Language>> = {
  af,
  am,
  as,
  az,
  be,
  bg,
  bn,
  bs,
  ca,
  cs,
  da,
  de,
  el,
  en,
  es,
  "es-419": es419,
  et,
  eu,
  fi,
  fil,
  fr,
  "fr-CA": frCA,
  gl,
  gu,
  hi,
  hr,
  hu,
  hy,
  id,
  is,
  it,
  ja,
  ka,
  kk,
  km,
  kn,
  ko,
  ky,
  lo,
  lt,
  lv,
  mk,
  ml,
  mn,
  mr,
  ms,
  my,
  ne,
  nl,
  no,
  or,
  pa,
  pl,
  pt,
  "pt-PT": ptPT,
  ro,
  ru,
  si,
  sk,
  sl,
  sq,
  sr,
  "sr-Latn": serbianInLatin(sr),
  sv,
  sw,
  ta,
  te,
  th,
  tr,
  uk,
  uz,
  vi,
  "zh-CN": zhCN,
  "zh-HK": zhHK,
  "zh-TW": zhTW,
  zu,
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
