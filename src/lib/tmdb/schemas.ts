import { z } from "zod";

import { q } from "../api/query";
import { DISCOVER_SORTS, isReleased } from "../discover/filters";
import { GENRE_KEYS } from "../discover/genres";
import { TMDB_MAX_PAGE } from "./limits";

const CONTENT_TYPE_INVALID = 'Type must be either "movie" or "tv"';

const contentType = z.enum(["movie", "tv"], CONTENT_TYPE_INVALID);

export const getContentDetailsSchemas = {
  query: z.object({
    id: q.int({ min: 1, message: "Invalid content ID" }),
    type: contentType,
  }),
};

export const getCreditsSchemas = {
  query: z.object({
    id: q.int({ min: 1, message: "Invalid id" }),
    type: z.enum(["movie", "tv"], "Invalid type"),
  }),
};

// Season 0 holds specials, and some seasons number an episode 0.
export const getSeasonOrEpisodeSchemas = {
  params: z.object({ id: q.int({ min: 1, message: "Invalid TV show ID" }) }),
  query: z.object({
    season: q.int({ min: 0, message: "Invalid season number" }),
    episode: q.int({ min: 0, message: "Invalid episode number" }).optional(),
  }),
};

const PAGE_INVALID = `Page must be between 1 and ${TMDB_MAX_PAGE}`;

const page = q
  .int({ min: 1, max: TMDB_MAX_PAGE, message: PAGE_INVALID })
  .default(1);

// Deliberately forgiving: a filter this route can't use is dropped rather than
// rejected, so the page's other filters still apply.
export const discoverContentSchemas = {
  query: z.object({
    type: z.enum(["all", "movie", "tv"]).default("all").catch("all"),
    genre: q.list(z.enum(GENRE_KEYS), { dropInvalid: true }).default([]),
    released: z
      .string()
      .refine(isReleased)
      .optional()
      .catch(undefined),
    services: z.literal("1").optional().catch(undefined),
    sort: z.enum(DISCOVER_SORTS).default("popular").catch("popular"),
    page,
  }),
};

export const searchContentSchemas = {
  query: z.object({
    q: z
      .string("Search query is required")
      .trim()
      .min(1, "Search query is required"),
    // An unknown type falls back to searching everything, as it always has.
    type: z.enum(["all", "movie", "tv"]).default("all").catch("all"),
    page,
  }),
};

export const getTrendingSchemas = {
  query: z.object({
    media_type: z
      .enum(["all", "movie", "tv"], 'Media type must be "all", "movie", or "tv"')
      .default("all"),
    time_window: z
      .enum(["day", "week"], 'Time window must be "day" or "week"')
      .default("week"),
  }),
};

export const getContentWatchProvidersSchemas = {
  query: z.object({
    type: z.enum(["movie", "tv"], "type must be 'movie' or 'tv'"),
    id: q.int({ min: 1, message: "id must be a valid number" }),
    region: z
      .string("region is required")
      .trim()
      .min(1, "region is required")
      .transform((region) => region.toUpperCase()),
  }),
};

export const getRegionWatchProvidersSchemas = {
  query: z.object({
    region: z
      .string("region query parameter is required")
      .trim()
      .min(1, "region query parameter is required"),
  }),
};
