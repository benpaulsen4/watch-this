import { and, eq, inArray, or, sql } from "drizzle-orm";

import {
  recommend,
  saveTitles,
  type TitleKey,
  titleKey,
} from "@/lib/recommendations/engine";
import { getAllCachedContent } from "@/lib/tmdb/cache-utils";

import type { TMDBCache } from "../db";
import {
  ContentType,
  ContentTypeEnum,
  db,
  listItems,
  listRecommendationsCache,
  ListType,
  tmdbCache,
} from "../db";
import { isMemberList } from "./access";
import { getList } from "./service";

const TYPES_IN_LIST: Record<string, ContentTypeEnum[]> = {
  [ListType.MOVIE]: [ContentType.MOVIE],
  [ListType.TV]: [ContentType.TV],
  [ListType.MIXED]: [ContentType.MOVIE, ContentType.TV],
};

async function saveRecommendationsCache(
  listId: string,
  recommendations: TitleKey[],
  itemsUpdatedAt: Date,
): Promise<void> {
  await db
    .insert(listRecommendationsCache)
    .values({
      listId,
      recommendations,
      itemsUpdatedAt,
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: listRecommendationsCache.listId,
      set: {
        recommendations,
        itemsUpdatedAt,
        updatedAt: new Date(),
      },
    });
}

async function fetchCacheRowsByIds(
  toFetch: { tmdbId: number; contentType: ContentTypeEnum }[],
): Promise<TMDBCache[]> {
  const movieIds = toFetch
    .filter((c) => c.contentType === ContentType.MOVIE)
    .map((c) => c.tmdbId);
  const tvIds = toFetch
    .filter((c) => c.contentType === ContentType.TV)
    .map((c) => c.tmdbId);

  const conditions = [];
  if (movieIds.length) {
    conditions.push(
      and(
        eq(tmdbCache.contentType, ContentType.MOVIE),
        inArray(tmdbCache.tmdbId, movieIds),
      ),
    );
  }
  if (tvIds.length) {
    conditions.push(
      and(
        eq(tmdbCache.contentType, ContentType.TV),
        inArray(tmdbCache.tmdbId, tvIds),
      ),
    );
  }

  if (!conditions.length) return [];

  return db
    .select()
    .from(tmdbCache)
    .where(or(...conditions));
}

/** Members only, so a visitor to a public list cannot set off the TMDB work. */
export async function getListRecommendations(userId: string, listId: string) {
  const list = await getList(userId, listId);
  if (list === "notFound" || !isMemberList(list)) {
    return "notFound" as const;
  }

  const [itemAgg] = await db
    .select({
      latestCreatedAt: sql<string | null>`max(${listItems.createdAt})`.as(
        "latest_created_at",
      ),
    })
    .from(listItems)
    .where(eq(listItems.listId, listId));
  const latestItemCreatedAt = itemAgg?.latestCreatedAt
    ? new Date(itemAgg.latestCreatedAt)
    : new Date(0);

  const [cachedRecommendations] = await db
    .select()
    .from(listRecommendationsCache)
    .where(eq(listRecommendationsCache.listId, listId))
    .limit(1);

  const cacheCutoff = new Date(Date.now() - 14 * 24 * 60 * 60 * 1000);

  // Cache is fresh if it was updated within the last 14 days
  // and the list has not had items change since then
  const cacheStillFresh =
    cachedRecommendations?.updatedAt &&
    cachedRecommendations.updatedAt >= cacheCutoff &&
    cachedRecommendations.itemsUpdatedAt >= latestItemCreatedAt;

  if (cachedRecommendations && cacheStillFresh) {
    return getAllCachedContent(cachedRecommendations.recommendations, userId);
  }

  const rawListItems = await db
    .select({
      tmdbId: listItems.tmdbId,
      contentType: listItems.contentType,
    })
    .from(listItems)
    .where(eq(listItems.listId, listId));

  if (rawListItems.length === 0) return [];

  const items = rawListItems.map((i) => ({
    tmdbId: i.tmdbId,
    contentType: i.contentType as ContentTypeEnum,
  }));

  const ranked = await recommend(await fetchCacheRowsByIds(items), {
    types: TYPES_IN_LIST[list.listType] ?? [],
    exclude: new Set(items.map(titleKey)),
    match: "all",
    pages: 4,
  });

  const top = ranked.slice(0, 12);
  const recommendations: TitleKey[] = top.map((title) => ({
    tmdbId: title.tmdbId,
    contentType: title.contentType as ContentTypeEnum,
  }));

  await saveTitles(top);
  await saveRecommendationsCache(listId, recommendations, latestItemCreatedAt);
  if (recommendations.length === 0) return [];

  return getAllCachedContent(recommendations, userId);
}
