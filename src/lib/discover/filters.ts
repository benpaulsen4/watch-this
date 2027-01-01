import { GENRE_KEYS, type GenreKey, genresFor } from "./genres";

export const DISCOVER_SORTS = ["popular", "rated", "newest"] as const;

export type DiscoverType = "all" | "movie" | "tv";
export type DiscoverSort = (typeof DISCOVER_SORTS)[number];

export interface DiscoverFilters {
  type: DiscoverType;
  /** Matches any of them. Empty for every genre. */
  genres: GenreKey[];
  /** A year, a decade such as "1990s", or "older". */
  released: string | null;
  /** Only what the user's saved streaming services include. */
  services: boolean;
  sort: DiscoverSort;
}

export const NO_FILTERS: DiscoverFilters = {
  type: "all",
  genres: [],
  released: null,
  services: false,
  sort: "popular",
};

const DECADES_OFFERED = 5;

const decadeOf = (year: number) => year - (year % 10);

export const isReleased = (value: string) =>
  /^((19|20)\d\d|(19|20)\d0s|older)$/.test(value);

/** This year, last year, the latest decades, then everything before them. */
export function releasedOptions(thisYear: number): string[] {
  const decade = decadeOf(thisYear);
  return [
    String(thisYear),
    String(thisYear - 1),
    ...Array.from({ length: DECADES_OFFERED }, (_, i) => `${decade - 10 * i}s`),
    "older",
  ];
}

export const releasedLabel = (released: string) =>
  released === "older" ? "Older" : released;

/** The first and last days it covers, as YYYY-MM-DD. */
export function releasedRange(
  released: string,
  thisYear: number,
): { from?: string; to: string } {
  if (released === "older") {
    const firstDecade = decadeOf(thisYear) - 10 * (DECADES_OFFERED - 1);
    return { to: `${firstDecade - 1}-12-31` };
  }
  const year = Number(released.slice(0, 4));
  const last = released.endsWith("s") ? year + 9 : year;
  return { from: `${year}-01-01`, to: `${last}-12-31` };
}

/** Changes the type, dropping any genre it does not have. */
export function withType(
  filters: DiscoverFilters,
  type: DiscoverType,
): DiscoverFilters {
  const available = genresFor(type);
  return {
    ...filters,
    type,
    genres: filters.genres.filter((genre) => available.includes(genre)),
  };
}

/** How many filters are on, each genre counting once. Type is always in view. */
export const countFilters = ({
  genres,
  released,
  services,
}: DiscoverFilters) => genres.length + (released ? 1 : 0) + (services ? 1 : 0);

/** Whether anything narrows the results. Sorting does not. */
export const isFiltered = (filters: DiscoverFilters) =>
  filters.type !== "all" || countFilters(filters) > 0;

/** Anything unknown is ignored. */
export function readFilters(params: URLSearchParams): DiscoverFilters {
  const type = params.get("type");
  const sort = params.get("sort");
  const released = params.get("released");
  const picked = params.getAll("genre");
  return withType(
    {
      type: "all",
      genres: GENRE_KEYS.filter((genre) => picked.includes(genre)),
      released: released && isReleased(released) ? released : null,
      services: params.get("services") === "1",
      sort: DISCOVER_SORTS.find((known) => known === sort) ?? "popular",
    },
    type === "movie" || type === "tv" ? type : "all",
  );
}

/** Values for the address and the API. Defaults are left out. */
export function filterParams(filters: DiscoverFilters) {
  return {
    type: filters.type === "all" ? undefined : filters.type,
    genre: filters.genres.length ? filters.genres : undefined,
    released: filters.released ?? undefined,
    services: filters.services ? ("1" as const) : undefined,
    sort: filters.sort === "popular" ? undefined : filters.sort,
  };
}

/** A copy of `params` with these filters, and everything else as it was. */
export function writeFilters(
  params: URLSearchParams,
  filters: DiscoverFilters,
): URLSearchParams {
  const next = new URLSearchParams(params);
  for (const [key, value] of Object.entries(filterParams(filters))) {
    next.delete(key);
    for (const item of [value ?? []].flat()) next.append(key, item);
  }
  return next;
}
