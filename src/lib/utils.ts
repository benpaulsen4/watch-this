import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

// Format vote average as percentage
export function formatVoteAverage(
  voteAverage: number | null | undefined,
): string {
  if (
    voteAverage === null ||
    voteAverage === undefined ||
    isNaN(voteAverage) ||
    voteAverage === 0
  ) {
    return "N/A";
  }
  return `${Math.round(voteAverage * 10)}%`;
}

/**
 * The year of a release, or "TBA" without one. A cached title with no date is
 * stored as the epoch.
 */
export function formatReleaseYear(releaseDate: string): string {
  const date = new Date(releaseDate);
  const time = date.getTime();
  return Number.isNaN(time) || time === 0 ? "TBA" : `${date.getUTCFullYear()}`;
}
