/**
 * Normalise a film runtime for storage.
 *
 * TMDB reports "no runtime" as `0` about as often as it reports it as `null`,
 * and a stored `0` is indistinguishable from a film that genuinely lasts no
 * time: it gets summed as a *known* zero minutes instead of being counted as
 * unknown, silently understating "hours watched". Anything non-positive
 * becomes null, which is the cache's word for "asked, and TMDB does not know".
 */
export function normaliseFilmRuntime(
  runtime: number | null | undefined,
): number | null {
  return typeof runtime === "number" && runtime > 0 ? runtime : null;
}
