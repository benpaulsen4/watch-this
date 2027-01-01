import { and, eq, ne, sql } from "drizzle-orm";

import {
  ContentType,
  type ContentTypeEnum,
  db,
  type StoredRecommendation,
  tmdbCache,
  userContentStatus,
  type UserRecommendations,
  userRecommendations,
  WatchStatus,
  type WatchStatusEnum,
} from "@/lib/db";
import { ensureCached } from "@/lib/tmdb/cache-utils";

import {
  type FetchedTitle,
  mapWithConcurrency,
  recommend,
  saveTitles,
  titleKey,
  type TitleTraits,
} from "./engine";

const MINUTE_MS = 60 * 1000;
const DAY_MS = 24 * 60 * MINUTE_MS;

/** Below this, each new title changes the picture, so it is recalculated sooner. */
const SMALL_CATALOGUE = 10;
/** A calculation is not repeated sooner than this, even if it failed. */
const CLAIM_MS = 5 * MINUTE_MS;
// Measured from the start of a run: no missing title is loaded after the first,
// and no suggestion's details are requested after the second.
const LOAD_MS = 15 * 1000;
const FETCH_MS = 40 * 1000;
/**
 * What two titles must share, genres aside, for one to be called like the
 * other: four keywords, or some cast in place of one. Fewer is often chance,
 * such as both being tagged "school".
 */
const LIKE_FLOOR = 8;
/** Spares of each type, for when the user starts tracking some. */
const KEEP_PER_TYPE = 12;

/** A title the user tracks, with what recommendations compare. */
export interface TrackedTitle extends TitleTraits {
  status: WatchStatusEnum;
  updatedAt: Date;
}

const isTaste = ({ status }: { status: string }) =>
  status !== WatchStatus.DROPPED;

/** Whether the set should be calculated again. */
export function isDue(
  set: Pick<UserRecommendations, "computedAt" | "sourceCount"> | undefined,
  statuses: { status: string; updatedAt: Date }[],
  now = new Date(),
): boolean {
  const count = statuses.filter(isTaste).length;
  if (count === 0) return false;
  const computedAt = set?.computedAt;
  if (!computedAt) return true;
  const age = now.getTime() - computedAt.getTime();
  if (age >= 7 * DAY_MS) return true;

  const changed = statuses.filter(({ updatedAt }) => updatedAt > computedAt);
  // Only a change that a new set would take in. A date in the future, or a
  // title that cannot be loaded, would still differ from the next set.
  const soon =
    set.sourceCount < SMALL_CATALOGUE &&
    changed.some(({ updatedAt }) => updatedAt <= now);
  // The count catches what dates miss: removals, and imports dated in the past.
  const outOfDate = changed.length > 0 || count !== set.sourceCount;
  return outOfDate && age >= (soon ? 10 * MINUTE_MS : DAY_MS);
}

const shared = (a: number[] | null, b: number[] | null) => {
  const ids = new Set(a);
  return (b ?? []).filter((id) => ids.has(id)).length;
};

/**
 * The title the user has started or finished that `candidate` has most in
 * common with. Null when none has enough.
 */
export function findLike(
  candidate: TitleTraits,
  tracked: TrackedTitle[],
): StoredRecommendation["like"] {
  let best: { title: TrackedTitle; score: number } | null = null;
  for (const title of tracked) {
    if (title.status === WatchStatus.PLANNING) continue;
    const inCommon =
      2 * shared(candidate.keywordIds, title.keywordIds) +
      0.5 * shared(candidate.castIds, title.castIds);
    if (inCommon < LIKE_FLOOR) continue;

    const score = inCommon + 3 * shared(candidate.genreIds, title.genreIds);
    const wins =
      !best ||
      score > best.score ||
      (score === best.score && title.updatedAt > best.title.updatedAt);
    if (wins) best = { title, score };
  }
  return best
    ? {
        tmdbId: best.title.tmdbId,
        contentType: best.title.contentType as ContentTypeEnum,
      }
    : null;
}

/**
 * The best of each type, taken in turn, starting with the type the user tracks
 * more. One ranking of both would favour that type every time.
 */
export function pickBest(
  ranked: FetchedTitle[],
  tracked: TrackedTitle[],
  now = new Date(),
): FetchedTitle[] {
  // A title with no date is stored as the epoch.
  const isOut = ({ releaseDate }: FetchedTitle) =>
    releaseDate.getTime() !== 0 && releaseDate <= now;
  const bestOf = (type: ContentTypeEnum) =>
    ranked
      .filter((title) => title.contentType === type && isOut(title))
      .slice(0, KEEP_PER_TYPE);
  const shows = tracked.filter((t) => t.contentType === ContentType.TV).length;

  const [first, second] =
    shows * 2 >= tracked.length
      ? [bestOf(ContentType.TV), bestOf(ContentType.MOVIE)]
      : [bestOf(ContentType.MOVIE), bestOf(ContentType.TV)];
  return Array.from({ length: KEEP_PER_TYPE }, (_, i) => [
    first[i],
    second[i],
  ])
    .flat()
    .filter((title) => title !== undefined);
}

/** The titles that say what the user likes: everything but Dropped. */
function getTaste(userId: string): Promise<TrackedTitle[]> {
  return db
    .select({
      tmdbId: tmdbCache.tmdbId,
      contentType: tmdbCache.contentType,
      genreIds: tmdbCache.genreIds,
      castIds: tmdbCache.castIds,
      keywordIds: tmdbCache.keywordIds,
      status: sql<WatchStatusEnum>`${userContentStatus.status}`,
      updatedAt: userContentStatus.updatedAt,
    })
    .from(userContentStatus)
    .innerJoin(
      tmdbCache,
      and(
        eq(tmdbCache.tmdbId, userContentStatus.tmdbId),
        eq(tmdbCache.contentType, userContentStatus.contentType),
      ),
    )
    .where(
      and(
        eq(userContentStatus.userId, userId),
        ne(userContentStatus.status, WatchStatus.DROPPED),
      ),
    );
}

/** `getTaste`, after caching the titles it would otherwise leave out. */
async function loadTaste(
  userId: string,
  statuses: { tmdbId: number; contentType: string; status: string }[],
  stopAt: number,
): Promise<TrackedTitle[]> {
  const cached = await getTaste(userId);
  const keys = new Set(cached.map(titleKey));
  const missing = statuses.filter((s) => isTaste(s) && !keys.has(titleKey(s)));
  if (missing.length === 0) return cached;

  await mapWithConcurrency(missing, 4, async (title) => {
    if (Date.now() > stopAt) return;
    // One that fails is left out of this set.
    await ensureCached(
      title.tmdbId,
      title.contentType as ContentTypeEnum,
    ).catch(() => {});
  });
  return getTaste(userId);
}

/** False if one started in the last few minutes, here or in another tab. */
async function claim(userId: string, now: Date): Promise<boolean> {
  const expired = new Date(now.getTime() - CLAIM_MS).toISOString();
  const claimed = await db
    .insert(userRecommendations)
    .values({ userId, claimedAt: now })
    .onConflictDoUpdate({
      target: userRecommendations.userId,
      set: { claimedAt: now },
      setWhere: sql`${userRecommendations.claimedAt} < ${expired}::timestamptz`,
    })
    .returning({ userId: userRecommendations.userId });
  return claimed.length > 0;
}

/**
 * Recalculates the user's recommendations if they are due and nothing else is
 * doing it. Takes several seconds. If it fails, the old set stays.
 */
export async function updateRecommendations(
  userId: string,
  now = new Date(),
): Promise<boolean> {
  const started = Date.now();
  const [[set], statuses] = await Promise.all([
    db
      .select()
      .from(userRecommendations)
      .where(eq(userRecommendations.userId, userId)),
    db
      .select({
        tmdbId: userContentStatus.tmdbId,
        contentType: userContentStatus.contentType,
        status: userContentStatus.status,
        updatedAt: userContentStatus.updatedAt,
      })
      .from(userContentStatus)
      .where(eq(userContentStatus.userId, userId)),
  ]);

  if (!isDue(set, statuses, now)) return false;
  if (!(await claim(userId, now))) return false;

  const taste = await loadTaste(userId, statuses, started + LOAD_MS);
  if (taste.length === 0) {
    throw new Error("None of the user's titles could be loaded");
  }

  const ranked = await recommend(taste, {
    types: [ContentType.MOVIE, ContentType.TV],
    exclude: new Set(statuses.map(titleKey)),
    match: "any",
    pages: 2,
    skipFailures: true,
    deadline: started + FETCH_MS,
    request: { timeoutMs: 15_000 },
  });
  const best = pickBest(ranked, taste, now);

  await saveTitles(best);
  await db
    .update(userRecommendations)
    .set({
      items: best.map((title) => ({
        tmdbId: title.tmdbId,
        contentType: title.contentType as ContentTypeEnum,
        like: findLike(title, taste),
      })),
      sourceCount: taste.length,
      computedAt: now,
    })
    .where(eq(userRecommendations.userId, userId));
  return true;
}
