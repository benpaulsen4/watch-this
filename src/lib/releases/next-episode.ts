import { and, desc, eq, inArray } from "drizzle-orm";

import { db, episodeReleases, episodeWatchStatus } from "@/lib/db";

export interface EpisodeNumber {
  season: number;
  episode: number;
}

export interface StoredEpisode extends EpisodeNumber {
  airDate: string | null;
}

/**
 * "unknown" when the stored dates cannot say, such as when the latest ticked
 * season is not stored.
 */
export type NextEpisode = EpisodeNumber | "notOut" | "unknown";

/**
 * The episode that marking the next one watched would tick, by the same rule as
 * `markNextEpisodeWatched`: the first after the latest ticked, or S1E1.
 */
export function nextEpisode(
  stored: StoredEpisode[],
  latestTicked: EpisodeNumber | null,
  today: string,
): NextEpisode {
  const isOut = ({ airDate }: StoredEpisode) =>
    airDate !== null && airDate <= today;
  const first = (season: number) =>
    stored.find((e) => e.season === season && e.episode === 1);

  if (!latestTicked) {
    const opening = first(1);
    const hasSeason1 = stored.some((e) => e.season === 1);
    if (hasSeason1 && (!opening || !isOut(opening))) return "notOut";
    return { season: 1, episode: 1 };
  }

  const season = stored.filter((e) => e.season === latestTicked.season);
  if (season.length === 0) return "unknown";

  const [following] = season
    .filter((e) => e.episode > latestTicked.episode)
    .sort((a, b) => a.episode - b.episode);
  const next = following ?? first(latestTicked.season + 1);
  // Old seasons are no longer fetched, so a later one can be stored without it.
  if (
    !next &&
    !stored.some((e) => e.season === latestTicked.season + 1) &&
    stored.some((e) => e.season > latestTicked.season + 1)
  )
    return "unknown";
  if (!next || !isOut(next)) return "notOut";
  return { season: next.season, episode: next.episode };
}

/** `nextEpisode` for each of the user's shows. */
export async function getNextEpisodes(
  userId: string,
  showIds: number[],
  today: string,
): Promise<Map<number, NextEpisode>> {
  if (showIds.length === 0) return new Map();

  const [stored, ticked] = await Promise.all([
    db
      .select({
        tmdbId: episodeReleases.tmdbId,
        season: episodeReleases.seasonNumber,
        episode: episodeReleases.episodeNumber,
        airDate: episodeReleases.airDate,
      })
      .from(episodeReleases)
      .where(inArray(episodeReleases.tmdbId, showIds)),
    db
      .selectDistinctOn([episodeWatchStatus.tmdbId], {
        tmdbId: episodeWatchStatus.tmdbId,
        season: episodeWatchStatus.seasonNumber,
        episode: episodeWatchStatus.episodeNumber,
      })
      .from(episodeWatchStatus)
      .where(
        and(
          eq(episodeWatchStatus.userId, userId),
          eq(episodeWatchStatus.watched, true),
          inArray(episodeWatchStatus.tmdbId, showIds),
        ),
      )
      .orderBy(
        episodeWatchStatus.tmdbId,
        desc(episodeWatchStatus.seasonNumber),
        desc(episodeWatchStatus.episodeNumber),
      ),
  ]);

  const episodes = new Map<number, typeof stored>();
  for (const episode of stored) {
    const ofShow = episodes.get(episode.tmdbId);
    if (ofShow) ofShow.push(episode);
    else episodes.set(episode.tmdbId, [episode]);
  }
  const latest = new Map(ticked.map((episode) => [episode.tmdbId, episode]));
  return new Map(
    showIds.map((id) => [
      id,
      nextEpisode(episodes.get(id) ?? [], latest.get(id) ?? null, today),
    ]),
  );
}
