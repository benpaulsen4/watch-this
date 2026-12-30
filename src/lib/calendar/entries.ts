import type { CountryReleaseDates } from "@/lib/db/schema";

import type { CalendarEntry, EpisodesEntry, MovieEntry } from "./types";

export interface EpisodeRow {
  tmdbId: number;
  season: number;
  episode: number;
  name: string | null;
  airDate: string;
  isFinale: boolean;
  watched: boolean;
  /** Episodes stored for this season, dated or not. */
  seasonSize: number;
  /** The day the user completed the show, or null if they have not. */
  completedOn: string | null;
}

export interface MovieRow {
  tmdbId: number;
  primaryDate: string | null;
  countryDates: CountryReleaseDates | null;
  watched: boolean;
}

function realName(name: string | null): string | null {
  return name && !/^Episode \d+$/i.test(name) ? name : null;
}

/** One entry per show, season and day. */
export function toEpisodeEntries(rows: EpisodeRow[]): EpisodesEntry[] {
  const days = new Map<string, EpisodeRow[]>();
  for (const row of rows) {
    const key = `${row.tmdbId}:${row.season}:${row.airDate}`;
    const day = days.get(key);
    if (day) day.push(row);
    else days.set(key, [row]);
  }

  return [...days.values()].map((day) => {
    day.sort((a, b) => a.episode - b.episode);
    const first = day[0]!;
    const last = day[day.length - 1]!;
    return {
      kind: "episodes",
      tmdbId: first.tmdbId,
      date: first.airDate,
      season: first.season,
      first: first.episode,
      last: last.episode,
      count: day.length,
      name: day.length === 1 ? realName(first.name) : null,
      wholeSeason: day.length > 1 && day.length === first.seasonSize,
      tag:
        day.some((row) => row.episode === 1)
          ? "newSeason"
          : day.some((row) => row.isFinale)
            ? "seasonFinale"
            : null,
      watched:
        day.every((row) => row.watched) ||
        (first.completedOn !== null && first.airDate <= first.completedOn),
    };
  });
}

/** A film's cinema and home releases, or its main date when neither is known. */
export function toMovieEntries({
  tmdbId,
  primaryDate,
  countryDates,
  watched,
}: MovieRow): MovieEntry[] {
  const entry = (date: string, tags: MovieEntry["tags"]): MovieEntry => ({
    kind: "movie",
    tmdbId,
    date,
    tags,
    watched,
  });

  const { cinema = null, home = null } = countryDates ?? {};
  if (cinema && cinema === home) return [entry(cinema, ["inCinemas", "atHome"])];

  const entries: MovieEntry[] = [];
  if (cinema) entries.push(entry(cinema, ["inCinemas"]));
  if (home) entries.push(entry(home, ["atHome"]));
  if (entries.length === 0 && primaryDate) entries.push(entry(primaryDate, []));
  return entries;
}

/** By day, then title, then season. */
export function sortEntries(
  entries: CalendarEntry[],
  titleOf: (entry: CalendarEntry) => string,
): CalendarEntry[] {
  const season = (entry: CalendarEntry) =>
    entry.kind === "episodes" ? entry.season : 0;
  return [...entries].sort(
    (a, b) =>
      a.date.localeCompare(b.date) ||
      titleOf(a).localeCompare(titleOf(b)) ||
      season(a) - season(b),
  );
}
