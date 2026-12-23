/** A day without a time, such as "2026-12-23"; days in this form sort by date. */
export type Day = string;

const DAY_MS = 24 * 60 * 60_000;

const twoDigits = (value: number) => String(value).padStart(2, "0");

/** The day it is at that moment where the user is. */
export function dayAt(time: number): Day {
  const date = new Date(time);
  return `${date.getFullYear()}-${twoDigits(date.getMonth() + 1)}-${twoDigits(date.getDate())}`;
}

/** The same date one year earlier; 29 February becomes 1 March. */
export function yearBefore(day: Day): Day {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCFullYear(date.getUTCFullYear() - 1);
  return date.toISOString().slice(0, 10);
}

export const yearOf = (day: Day) => Number(day.slice(0, 4));

/** How many days `day` lies before `today`. */
export const daysBefore = (today: Day, day: Day) => Math.round((Date.parse(today) - Date.parse(day)) / DAY_MS);

export type Age = "week" | "month" | "earlier";
const WEEK_DAYS = 7;
const MONTH_DAYS = 31;

export function ageOf(day: Day, today: Day): Age {
  const days = daysBefore(today, day);
  if (days < WEEK_DAYS) return "week";
  return days < MONTH_DAYS ? "month" : "earlier";
}
