import { TYPE_OPTIONS } from "@/components/content/TypeFilter";
import {
  type DiscoverFilters,
  type DiscoverType,
  releasedLabel,
  releasedOptions,
} from "@/lib/discover/filters";
import { GENRES, genresFor } from "@/lib/discover/genres";

import { SORT_OPTIONS } from "./SortSelect";

export const genreOptions = (type: DiscoverType) =>
  genresFor(type).map((genre) => ({ value: genre, label: GENRES[genre].label }));

export const releasedChoices = (thisYear: number) =>
  releasedOptions(thisYear).map((value) => ({
    value,
    label: releasedLabel(value),
  }));

/** "Mystery, Sci-Fi", or "Sci-Fi +2" from three. */
export function genreSummary(genres: DiscoverFilters["genres"]): string {
  const [first, ...rest] = genres;
  if (!first) return "Genre";
  const label = GENRES[first].label;
  if (rest.length > 1) return `${label} +${rest.length}`;
  return rest[0] ? `${label}, ${GENRES[rest[0]].label}` : label;
}

/** Tells one set of results from another, for screen readers. */
export function describeResults(
  filters: DiscoverFilters,
  search: string,
): string {
  const type = TYPE_OPTIONS.find(({ value }) => value === filters.type)!.label;
  if (search) return `“${search}”, ${type}`;
  return [
    filters.type !== "all" && type,
    ...filters.genres.map((genre) => GENRES[genre].label),
    filters.released && releasedLabel(filters.released),
    filters.services && "My Services",
    SORT_OPTIONS.find(({ key }) => key === filters.sort)!.label,
  ]
    .filter(Boolean)
    .join(", ");
}

export interface FilterControlsProps {
  filters: DiscoverFilters;
  onChange: (filters: DiscoverFilters) => void;
  thisYear: number;
  /** Names of the user's saved services. Undefined until known. */
  services: string[] | undefined;
}
