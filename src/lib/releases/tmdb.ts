import type { CountryReleaseDates } from "@/lib/db/schema";
import type {
  TMDBEpisode,
  TMDBMovieReleaseDetails,
  TMDBReleaseDate,
  TMDBTVShowDetails,
} from "@/lib/tmdb/client";

/** The calendar day at the start of a TMDB date, or null for "", null and junk. */
export function toDay(value: string | null | undefined): string | null {
  return value?.match(/^\d{4}-\d{2}-\d{2}/)?.[0] ?? null;
}

const CALENDAR_MONTHS_BACK = 6;

/** The first day the calendar covers: the 1st of the month, six months back. */
export function calendarStart(today: string): string {
  const start = new Date(`${today.slice(0, 7)}-01T00:00:00Z`);
  start.setUTCMonth(start.getUTCMonth() - CALENDAR_MONTHS_BACK);
  return start.toISOString().slice(0, 10);
}

type ShowDetails = Pick<
  TMDBTVShowDetails,
  "last_episode_to_air" | "next_episode_to_air" | "seasons"
>;

/** The seasons that can hold an episode on or after `from`. Never specials. */
export function seasonsToFetch(show: ShowDetails, from: string): number[] {
  const last = show.last_episode_to_air?.season_number ?? 0;
  const next = show.next_episode_to_air?.season_number ?? 0;
  const startedInRange = (season: { air_date: string | null }) =>
    (toDay(season.air_date) ?? "") >= from;

  const seasons = show.seasons.filter((season) => season.season_number >= 1);
  const lastStartedInRange = seasons.some(
    (season) => season.season_number === last && startedInRange(season),
  );

  return seasons
    .filter((season) => {
      const number = season.season_number;
      return (
        number === last ||
        number === next ||
        (number > last && season.episode_count > 0) ||
        startedInRange(season) ||
        // The season before may have ended in range.
        (number === last - 1 && lastStartedInRange)
      );
    })
    .map((season) => season.season_number)
    .sort((a, b) => a - b);
}

export interface EpisodeDay {
  seasonNumber: number;
  episodeNumber: number;
  name: string | null;
  airDate: string | null;
  isFinale: boolean;
}

/** One season's episodes. TMDB can list a number twice; the last one wins. */
export function toEpisodeDays(
  seasonNumber: number,
  episodes: TMDBEpisode[],
): EpisodeDay[] {
  const byNumber = new Map<number, EpisodeDay>();
  for (const episode of episodes) {
    byNumber.set(episode.episode_number, {
      seasonNumber,
      episodeNumber: episode.episode_number,
      name: episode.name || null,
      airDate: toDay(episode.air_date),
      isFinale: episode.episode_type === "finale",
    });
  }
  return [...byNumber.values()];
}

/** The first season TMDB lists beyond the dated ones. A show yet to air has season 1. */
export function announcedSeason(
  show: ShowDetails,
  episodes: EpisodeDay[],
): number | null {
  const dated = Math.max(
    0,
    show.last_episode_to_air?.season_number ?? 0,
    show.next_episode_to_air?.season_number ?? 0,
    ...episodes.filter((e) => e.airDate).map((e) => e.seasonNumber),
  );
  const undated = show.seasons
    .map((season) => season.season_number)
    .filter((number) => number > dated);

  if (undated.length > 0) return Math.min(...undated);
  return dated === 0 ? 1 : null;
}

const LIMITED = 2;
const THEATRICAL = 3;
const DIGITAL = 4;
const TV = 6;

function earliest(dates: TMDBReleaseDate[], type: number): string | null {
  return (
    dates
      .filter((date) => date.type === type)
      .flatMap((date) => toDay(date.release_date) ?? [])
      .sort()[0] ?? null
  );
}

export function toCountryDates(
  results: TMDBMovieReleaseDetails["release_dates"]["results"],
): Record<string, CountryReleaseDates> {
  const countries: Record<string, CountryReleaseDates> = {};
  for (const { iso_3166_1: country, release_dates: dates } of results) {
    const cinema = earliest(dates, THEATRICAL) ?? earliest(dates, LIMITED);
    const home = earliest(dates, DIGITAL) ?? earliest(dates, TV);
    if (cinema || home) countries[country] = { cinema, home };
  }
  return countries;
}
