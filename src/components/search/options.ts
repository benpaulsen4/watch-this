import {
  type DiscoverFilters,
  type DiscoverType,
  releasedLabel,
  releasedOptions,
} from "@/lib/discover/filters";
import { GENRES, genresFor } from "@/lib/discover/genres";

export const genreOptions = (type: DiscoverType) =>
  genresFor(type).map((genre) => ({ value: genre, label: GENRES[genre].label }));

export const releasedChoices = (thisYear: number) =>
  releasedOptions(thisYear).map((value) => ({
    value,
    label: releasedLabel(value),
  }));

/** "Sci-Fi, Mystery", or "Sci-Fi +2" from three. */
export function genreSummary(genres: DiscoverFilters["genres"]): string {
  const [first, ...rest] = genres;
  if (!first) return "Genre";
  const label = GENRES[first].label;
  if (rest.length > 1) return `${label} +${rest.length}`;
  return rest[0] ? `${label}, ${GENRES[rest[0]].label}` : label;
}

export interface FilterControlsProps {
  filters: DiscoverFilters;
  onChange: (filters: DiscoverFilters) => void;
  thisYear: number;
  /** Names of the user's saved services. Undefined until known. */
  services: string[] | undefined;
}
