import type { en } from "./languages/en.ts";

/** A text with the names of its values in braces. The names are only for the type check: any string fits. */
export type Text<Names extends string = never> = string & { readonly names?: Names };

/** The forms of a text for the numbers of its language; the tests check that no form is missing. */
export type Plural<Names extends string = never> = { readonly [Form in Intl.LDMLPluralRule]?: Text<Names> };

type NamesIn<English> = English extends `${string}{${infer Name}}${infer Rest}` ? Name | NamesIn<Rest> : never;

type Translated<English> = English extends string
  ? Text<NamesIn<English>>
  : English extends { other: infer Other }
    ? Plural<NamesIn<Other>>
    : { readonly [Key in keyof English]: Translated<English[Key]> };

/** All texts of one language, with the same keys as the English ones. */
export type Language = Translated<typeof en>;
