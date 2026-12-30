import type { TMDBContent } from "@/lib/content-status/types";
import type { ContentTypeEnum } from "@/lib/db/schema";

/** Days are "YYYY-MM-DD" throughout. */
export interface EpisodesEntry {
  kind: "episodes";
  tmdbId: number;
  date: string;
  season: number;
  first: number;
  last: number;
  count: number;
  /** Only when the entry is one episode with a real name. */
  name: string | null;
  wholeSeason: boolean;
  tag: "newSeason" | "seasonFinale" | null;
  watched: boolean;
}

export interface MovieEntry {
  kind: "movie";
  tmdbId: number;
  date: string;
  /** Empty when the date is TMDB's main one, not the user's country's. */
  tags: ("inCinemas" | "atHome")[];
  watched: boolean;
}

export type CalendarEntry = EpisodesEntry | MovieEntry;

export interface UndatedEntry {
  tmdbId: number;
  contentType: ContentTypeEnum;
  season: number | null;
}

export interface CalendarResponse {
  /** In the user's time zone. */
  today: string;
  from: string;
  country: string | null;
  /** Titles still to fetch. 0 once a request makes no progress on them. */
  pending: number;
  titles: TMDBContent[];
  entries: CalendarEntry[];
  undated: UndatedEntry[];
}
