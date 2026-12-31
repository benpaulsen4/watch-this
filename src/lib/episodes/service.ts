import { and, desc, eq } from "drizzle-orm";

import { db } from "@/lib/db";
import { episodeWatchStatus } from "@/lib/db/schema";
import { isTMDBHttpError, tmdbClient } from "@/lib/tmdb/client";

import {
  batchUpdateEpisodes as batchUpdate,
  completeEpisodeUpdate,
  createEpisodeActivityEntry,
  getUserTimeZone,
  hasAired,
  syncEpisodeStatusToCollaborators,
  updateTVShowStatus,
} from "./episodeUtils";
import type {
  BatchUpdateEpisodesInputItem,
  BatchUpdateEpisodesResult,
  EpisodeStatusItem,
  ListEpisodeStatusResponse,
  MarkNextEpisodeError,
  MarkNextEpisodeResult,
  UpdateEpisodeStatusInput,
  UpdateEpisodeStatusResult,
} from "./types";

/**
 * An `episode_watch_status` row as far as mapRow is concerned. Timestamps come
 * back as Date objects from the driver but may already be serialised, so both
 * are accepted.
 */
interface EpisodeStatusRow {
  id: string;
  userId: string;
  tmdbId: number;
  seasonNumber: number;
  episodeNumber: number;
  watched: boolean;
  watchedAt?: Date | string | null;
  createdAt?: Date | string | null;
  updatedAt?: Date | string | null;
}

function toIsoString(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : value;
}

function mapRow(row: EpisodeStatusRow): EpisodeStatusItem {
  return {
    id: row.id,
    userId: row.userId,
    tmdbId: row.tmdbId,
    seasonNumber: row.seasonNumber,
    episodeNumber: row.episodeNumber,
    watched: row.watched,
    watchedAt: row.watchedAt ? toIsoString(row.watchedAt) : null,
    createdAt: row.createdAt ? toIsoString(row.createdAt) : undefined,
    updatedAt: row.updatedAt ? toIsoString(row.updatedAt) : undefined,
  };
}

export async function listEpisodeStatuses(
  userId: string,
  tmdbId: number,
  seasonNumber?: number,
  episodeNumber?: number,
): Promise<ListEpisodeStatusResponse> {
  const conditions = [
    eq(episodeWatchStatus.userId, userId),
    eq(episodeWatchStatus.tmdbId, tmdbId),
  ];
  if (typeof seasonNumber === "number") {
    conditions.push(eq(episodeWatchStatus.seasonNumber, seasonNumber));
  }
  if (typeof episodeNumber === "number") {
    conditions.push(eq(episodeWatchStatus.episodeNumber, episodeNumber));
  }
  const rows = await db
    .select()
    .from(episodeWatchStatus)
    .where(and(...conditions));
  return { episodes: rows.map(mapRow) };
}

export async function updateEpisodeStatus(
  userId: string,
  input: UpdateEpisodeStatusInput,
): Promise<UpdateEpisodeStatusResult> {
  const { tmdbId, seasonNumber, episodeNumber, watched } = input;
  const { episode, newStatus } = await completeEpisodeUpdate(
    userId,
    tmdbId,
    seasonNumber,
    episodeNumber,
    watched,
  );
  return { episode: mapRow(episode), newStatus };
}

export async function batchUpdateEpisodeStatuses(
  userId: string,
  tmdbId: number,
  episodes: BatchUpdateEpisodesInputItem[],
): Promise<BatchUpdateEpisodesResult> {
  const result = await batchUpdate(userId, tmdbId, episodes);
  return {
    episodes: result.episodes.map(mapRow),
    newStatus: result.newStatus,
    syncedCollaboratorIds: result.syncedCollaboratorIds,
  };
}

/** With `expected`, marks nothing when a different episode is next. */
export async function markNextEpisodeWatched(
  userId: string,
  tmdbId: number,
  expected?: { seasonNumber: number; episodeNumber: number },
): Promise<MarkNextEpisodeResult | MarkNextEpisodeError> {
  let showDetails;
  try {
    showDetails = await tmdbClient.getTVShowDetails(tmdbId);
  } catch (error) {
    if (isTMDBHttpError(error) && error.status === 404)
      return "notFound";
    throw error;
  }
  const timeZone = await getUserTimeZone(userId);
  // DATA-08b: only the most recently watched episode is used, so let the
  // database do the ordering and return a single row.
  const watchedEpisodes = await db
    .select()
    .from(episodeWatchStatus)
    .where(
      and(
        eq(episodeWatchStatus.userId, userId),
        eq(episodeWatchStatus.tmdbId, tmdbId),
        eq(episodeWatchStatus.watched, true),
      ),
    )
    .orderBy(
      desc(episodeWatchStatus.seasonNumber),
      desc(episodeWatchStatus.episodeNumber),
    )
    .limit(1);
  let nextSeasonNumber = 1;
  let nextEpisodeNumber = 1;
  const lastWatched = watchedEpisodes[0];
  if (lastWatched) {
    let seasonDetails;
    try {
      seasonDetails = await tmdbClient.getTVSeasonDetails(
        tmdbId,
        lastWatched.seasonNumber,
      );
    } catch {
      throw new Error("Failed to get season details");
    }
    // LOGIC-10: TMDB seasons are not numbered 1..length — recaps and specials
    // are commonly filed as episode 0 and numbering gaps exist — so the count
    // of entries says nothing about the highest episode number. Pick the
    // smallest episode number strictly greater than the last watched one.
    const followingEpisodeNumbers = (seasonDetails.episodes ?? [])
      .map((episode) => episode.episode_number)
      .filter(
        (episodeNumber) =>
          typeof episodeNumber === "number" &&
          episodeNumber > lastWatched.episodeNumber,
      );
    if (followingEpisodeNumbers.length > 0) {
      nextSeasonNumber = lastWatched.seasonNumber;
      nextEpisodeNumber = Math.min(...followingEpisodeNumbers);
    } else {
      nextSeasonNumber = lastWatched.seasonNumber + 1;
      nextEpisodeNumber = 1;
    }
  }
  if (
    expected &&
    (expected.seasonNumber !== nextSeasonNumber ||
      expected.episodeNumber !== nextEpisodeNumber)
  )
    return "differentEpisode";
  let nextEpisodeDetails;
  try {
    nextEpisodeDetails = await tmdbClient.getTVEpisodeDetails(
      tmdbId,
      nextSeasonNumber,
      nextEpisodeNumber,
    );
  } catch (error) {
    if (isTMDBHttpError(error) && error.status === 404)
      return "noNextEpisode";
    throw error;
  }
  // LOGIC-11/LOGIC-15: a missing or unparseable air date must count as
  // not-aired (`new Date(null)` is the epoch and `new Date("")` is an Invalid
  // Date, and every comparison with an Invalid Date is false, so the old guard
  // fell straight through). Bare "YYYY-MM-DD" dates are compared as calendar
  // days in the user's timezone rather than as UTC instants.
  if (!hasAired(nextEpisodeDetails.air_date, new Date(), timeZone))
    return "notAired";
  const existingStatus = await db
    .select()
    .from(episodeWatchStatus)
    .where(
      and(
        eq(episodeWatchStatus.userId, userId),
        eq(episodeWatchStatus.tmdbId, tmdbId),
        eq(episodeWatchStatus.seasonNumber, nextSeasonNumber),
        eq(episodeWatchStatus.episodeNumber, nextEpisodeNumber),
      ),
    )
    .limit(1);
  // Explicit rather than relying on evolving-let inference: both branches
  // assign a `.returning()` result and the reader should not have to find them.
  let resultRows: (typeof episodeWatchStatus.$inferSelect)[];
  if (existingStatus.length > 0) {
    resultRows = await db
      .update(episodeWatchStatus)
      .set({ watched: true, watchedAt: new Date(), updatedAt: new Date() })
      .where(
        and(
          eq(episodeWatchStatus.userId, userId),
          eq(episodeWatchStatus.tmdbId, tmdbId),
          eq(episodeWatchStatus.seasonNumber, nextSeasonNumber),
          eq(episodeWatchStatus.episodeNumber, nextEpisodeNumber),
        ),
      )
      .returning();
  } else {
    resultRows = await db
      .insert(episodeWatchStatus)
      .values({
        userId,
        tmdbId,
        seasonNumber: nextSeasonNumber,
        episodeNumber: nextEpisodeNumber,
        watched: true,
        watchedAt: new Date(),
      })
      .returning();
  }
  // The insert branch always returns its new row. The update branch targets the
  // row `existingStatus` just read, so it only comes back empty if that row was
  // deleted in between -- there is no sensible recovery here, and the message
  // beats the "cannot read properties of undefined" that mapRow used to throw.
  const result = resultRows[0];
  if (!result) {
    throw new Error(
      `markNextEpisodeWatched wrote no row for ${tmdbId} S${nextSeasonNumber}E${nextEpisodeNumber}`
    );
  }
  const syncedCollaboratorIds = await syncEpisodeStatusToCollaborators(
    userId,
    tmdbId,
    nextSeasonNumber,
    nextEpisodeNumber,
    true,
  );
  await createEpisodeActivityEntry(
    userId,
    tmdbId,
    nextSeasonNumber,
    nextEpisodeNumber,
    true,
    syncedCollaboratorIds,
    nextEpisodeDetails.name,
    { showDetails },
  );
  const newStatus = await updateTVShowStatus(
    userId,
    tmdbId,
    nextSeasonNumber,
    nextEpisodeNumber,
    true,
    { timeZone, showDetails },
  );
  return {
    episode: mapRow(result),
    newStatus,
    episodeDetails: {
      seasonNumber: nextSeasonNumber,
      episodeNumber: nextEpisodeNumber,
      name: nextEpisodeDetails.name,
      airDate: nextEpisodeDetails.air_date,
    },
  };
}

export async function deleteEpisodeStatuses(
  userId: string,
  tmdbId: number,
  seasonNumber?: number,
  episodeNumber?: number,
): Promise<{ deletedCount: number }> {
  let condition = and(
    eq(episodeWatchStatus.userId, userId),
    eq(episodeWatchStatus.tmdbId, tmdbId),
  );
  if (typeof seasonNumber === "number" && typeof episodeNumber === "number") {
    condition = and(
      eq(episodeWatchStatus.userId, userId),
      eq(episodeWatchStatus.tmdbId, tmdbId),
      eq(episodeWatchStatus.seasonNumber, seasonNumber),
      eq(episodeWatchStatus.episodeNumber, episodeNumber),
    );
  } else if (typeof seasonNumber === "number") {
    condition = and(
      eq(episodeWatchStatus.userId, userId),
      eq(episodeWatchStatus.tmdbId, tmdbId),
      eq(episodeWatchStatus.seasonNumber, seasonNumber),
    );
  }
  const deleted = await db
    .delete(episodeWatchStatus)
    .where(condition)
    .returning();
  return { deletedCount: deleted.length };
}
