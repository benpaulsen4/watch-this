import { sql } from "drizzle-orm";

import {
  type ContentTypeEnum,
  db,
  episodeReleases,
  episodeWatchStatus,
  type NewEpisodeRelease,
  type NewTitleRelease,
  type NewUser,
  showSchedules,
  titleReleases,
  tmdbCache,
  userContentStatus,
  users,
  type WatchStatusEnum,
} from "@/lib/db";

export async function emptyDatabase(): Promise<void> {
  await db.transaction(async (tx) => {
    // The cascade announces every table it reaches.
    await tx.execute(sql`set local client_min_messages = warning`);
    await tx.execute(
      sql`truncate users, tmdb_cache, title_releases, episode_releases cascade`,
    );
  });
}

export async function addUser(user: Partial<NewUser> = {}): Promise<string> {
  const [row] = await db
    .insert(users)
    .values({ username: crypto.randomUUID(), ...user })
    .returning({ id: users.id });
  return row!.id;
}

export async function follow(
  userId: string,
  tmdbId: number,
  contentType: ContentTypeEnum,
  status: WatchStatusEnum,
  updatedAt = new Date("2027-01-01T12:00:00Z"),
): Promise<void> {
  await db
    .insert(userContentStatus)
    .values({ userId, tmdbId, contentType, status, updatedAt });
}

export async function addTitle(
  tmdbId: number,
  contentType: ContentTypeEnum,
  title: string,
  release: Partial<NewTitleRelease> = {},
): Promise<void> {
  await db.insert(tmdbCache).values({
    tmdbId,
    contentType,
    title,
    overview: "",
    releaseDate: new Date(0),
    voteAverage: "0",
    voteCount: 0,
    popularity: "0",
  });
  await db.insert(titleReleases).values({ tmdbId, contentType, ...release });
}

export async function addEpisode(
  tmdbId: number,
  seasonNumber: number,
  episodeNumber: number,
  airDate: string | null,
  episode: Partial<NewEpisodeRelease> = {},
): Promise<void> {
  await db
    .insert(episodeReleases)
    .values({ tmdbId, seasonNumber, episodeNumber, airDate, ...episode });
}

export async function tick(
  userId: string,
  tmdbId: number,
  seasonNumber: number,
  episodeNumber: number,
  watched = true,
  watchedAt: Date | null = null,
): Promise<void> {
  await db.insert(episodeWatchStatus).values({
    userId,
    tmdbId,
    seasonNumber,
    episodeNumber,
    watched,
    watchedAt,
  });
}

/** `dayOfWeek` counts from Sunday as 0. */
export async function schedule(
  userId: string,
  tmdbId: number,
  dayOfWeek: number,
): Promise<void> {
  await db.insert(showSchedules).values({ userId, tmdbId, dayOfWeek });
}
