import type { TMDBContent } from "@/lib/content-status/types";

/** Names the title to open when a list loads, as in `?open=tv-95396`. */
export const OPEN_PARAM = "open";

export function openParamFor({
  contentType,
  tmdbId,
}: Pick<TMDBContent, "contentType" | "tmdbId">): string {
  return `${contentType}-${tmdbId}`;
}
