/** YouTube Music writes its numbers and years with these digits and this calendar in every language. */
const DIGITS = { numberingSystem: "latn" } as const;
const DATES = { ...DIGITS, calendar: "gregory" } as const;

/** Swedish writes "2026-05-31 18:05" and "1 000", which has no words and no sign that others read as a decimal point. */
const WITHOUT_WORDS = "sv";

/** How a language writes numbers and dates. */
export function formatsOf(tag: string) {
  // For a language it does not know, the browser would use its own one.
  const isKnown = Intl.DateTimeFormat.supportedLocalesOf(tag).length > 0;
  const knownTag = isKnown ? tag : WITHOUT_WORDS;
  const dateStyle = isKnown ? "medium" : "short";
  const numbers = new Intl.NumberFormat(knownTag, DIGITS);
  const dates = new Intl.DateTimeFormat(knownTag, { ...DATES, dateStyle });
  const datesAndTimes = new Intl.DateTimeFormat(knownTag, { ...DATES, dateStyle, timeStyle: "short" });
  return {
    number: (value: number) => numbers.format(value),
    date: (day: Date) => dates.format(day),
    dateAndTime: (time: Date) => datesAndTimes.format(time),
  };
}
