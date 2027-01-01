import type { CalendarEntry } from "@/lib/calendar/types";

// A day is "YYYY-MM-DD" and a month "YYYY-MM". Both are read as UTC, so the
// browser's own zone never moves a date.

const DAY_MS = 24 * 60 * 60 * 1000;

const asDate = (day: string) => new Date(`${day}T00:00:00Z`);
const toDay = (date: Date) => date.toISOString().slice(0, 10);

export const monthOf = (day: string) => day.slice(0, 7);

export function addDays(day: string, count: number): string {
  return toDay(new Date(asDate(day).getTime() + count * DAY_MS));
}

export function addMonths(month: string, count: number): string {
  const date = asDate(`${month}-01`);
  date.setUTCMonth(date.getUTCMonth() + count);
  return monthOf(toDay(date));
}

export function formatDay(
  day: string,
  options: Intl.DateTimeFormatOptions,
): string {
  return asDate(day).toLocaleDateString(undefined, {
    timeZone: "UTC",
    ...options,
  });
}

export const formatMonth = (month: string) =>
  formatDay(`${month}-01`, { month: "long", year: "numeric" });

/** The month's days in rows of seven from Monday, padded with null. */
export function monthWeeks(month: string): (string | null)[][] {
  const first = `${month}-01`;
  const blanks = (asDate(first).getUTCDay() + 6) % 7;
  const cells: (string | null)[] = Array<null>(blanks).fill(null);
  for (let day = first; monthOf(day) === month; day = addDays(day, 1))
    cells.push(day);
  while (cells.length % 7 !== 0) cells.push(null);

  return Array.from({ length: cells.length / 7 }, (_, week) =>
    cells.slice(week * 7, week * 7 + 7),
  );
}

export interface DayGroup {
  day: string;
  entries: CalendarEntry[];
}

export interface MonthGroup {
  month: string;
  days: DayGroup[];
}

/** Groups entries, already in date order, by day and then month. */
export function groupByMonth(
  entries: CalendarEntry[],
  /** Always given a row, even with nothing on it. */
  today: string,
): MonthGroup[] {
  const byDay = new Map<string, CalendarEntry[]>([[today, []]]);
  for (const entry of entries) {
    const day = byDay.get(entry.date);
    if (day) day.push(entry);
    else byDay.set(entry.date, [entry]);
  }

  const months = new Map<string, DayGroup[]>();
  for (const day of [...byDay.keys()].sort()) {
    const days = months.get(monthOf(day)) ?? [];
    days.push({ day, entries: byDay.get(day)! });
    months.set(monthOf(day), days);
  }
  return [...months].map(([month, days]) => ({ month, days }));
}

export function isHighlight(entry: CalendarEntry): boolean {
  return entry.kind === "movie" || entry.tag !== null;
}

export function entryDetail(entry: CalendarEntry): string {
  if (entry.kind === "movie") return "Movie";
  const { season, first, last, count, name, wholeSeason } = entry;
  if (wholeSeason) return `Season ${season} · ${count} episodes`;
  if (count > 1) {
    const range = last - first + 1 === count ? `–${last}` : "";
    return `S${season}E${first}${range} · ${count} episodes`;
  }
  return name ? `S${season}E${first} · ${name}` : `S${season}E${first}`;
}
