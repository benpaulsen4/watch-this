# Release Calendar Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. Tasks run in the waves below, with 2-3 agents at once.

**Goal:** Add a Calendar page of upcoming releases, keep the dates fresh with a daily job, and give returning shows one mechanism.

**Architecture:** Two global tables hold TMDB's dates. A daily Vercel cron job refreshes them and then runs one SQL update that reopens returned shows. `GET /api/calendar` turns the stored dates into entries for one user, and a client page renders the whole range at once.

**Tech Stack:** Next.js 16 (app router), React 19.2, Drizzle and Postgres, TanStack Query, Tailwind 4, react-aria-components, Vitest and Testing Library, Vercel Cron.

**Spec:** `docs/superpowers/specs/2026-12-30-release-calendar-design.md`

## Global Constraints

- No new dependencies.
- Dates are "YYYY-MM-DD" strings end to end, in Postgres `date` columns. Never turn one into a local `Date`.
- Every "today" shown to a user is in their own time zone. An unknown zone counts as UTC.
- `reopenReturnedShows` is the only code that detects a returning show. Reading a page never changes a status or calls TMDB for one.
- The migration only adds. `next_episode_date` stays in the schema, unused, until a follow-up.
- The job runs at `0 10 * * *` (UTC), refreshes at most four titles at a time, and starts none after 240 seconds.
- Labels: "New Season", "Season Finale", "In Cinemas", "At Home", "No Date Yet", "Show Earlier", "Watched". Never "Streaming".
- Do not touch list membership, sharing or invites. Another branch is changing them.
- Comments are concise, add something the code does not say, and do not describe state that goes stale.
- Commit messages end with `Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>`.
- Before each commit: the task's tests, `pnpm typecheck` and `pnpm lint:ci`.

## Running the tasks in parallel

| Wave | Track A | Track B | Track C |
| --- | --- | --- | --- |
| 1 | Task 1 | | |
| 2 | Task 2 | Task 3 | Task 4 |
| 3 | Task 5, then Task 8 | Task 6 | Task 7 |
| 4 | Task 9 | | |

- Tracks in a wave change no common files and need nothing from each other. A wave starts when the one before it is merged and passing.
- Give each track its own worktree and branch, made from the current tip of `release-calendar`, and run `pnpm install` there.
- After a wave, cherry-pick each track onto `release-calendar` in the order A, B, C. Then run `pnpm typecheck`, `pnpm lint:ci`, `pnpm test` and `pnpm test:db` once on the result, side by side.
- Only Task 9 starts the app or uses the end-to-end database.

### Databases

Database tests empty their tables, so two agents must not share one. Use one container for this work, with a database per track:

```bash
podman run -d --name watchthis-calendar-pg -e POSTGRES_USER=test -e POSTGRES_PASSWORD=test \
  -e POSTGRES_DB=watchthis_test -p 127.0.0.1:5440:5432 docker.io/library/postgres:17   # once
podman exec watchthis-calendar-pg createdb -U test track_b_test                         # per track
export TEST_DATABASE_URL="postgresql://test:test@localhost:5440/track_b_test?sslmode=disable"
```

Leave `watchthis-invites-pg` (the list sharing work), `watchthis-dev-pg` and the end-to-end container on 5433 alone. If port 5440 is taken, find out by what before choosing another.

### Migration number

The list sharing branch already has a `0014`. If it reaches `master` first, rebase, then drop this branch's migration and generate it again rather than merging the journal by hand:

```bash
git checkout origin/master -- drizzle
rm -f drizzle/*_release_dates.sql
DATABASE_URL="postgresql://x:x@localhost/x" pnpm exec drizzle-kit generate --name release_dates
```

## How this plan was checked

The code below was written and run in a throwaway copy of the repo, then copied here by script.

- **Checked:** each task type-checks on top of the ones before it. The finished code passes 2,046 unit tests, 43 database tests, lint, types and a production build. The returning-show rule was broken in two ways on purpose, and its tests caught both. The job ran against real TMDB data: 19 titles in about 4 seconds with no failures, and it reopened exactly the two test shows that had returned. The page was driven at 390, 820 and 1280px with real posters. It matches the mockups, does not scroll sideways, holds still on Show Earlier, and jumps to the right day.
- **Not checked:** the end-to-end suite, a job run on Vercel itself, a job with more titles than fit in 240 seconds, the "Adding dates" line in a browser, and a real iPhone. Task 9 covers what it can.

## Applying the diffs

Each diff is against the task's starting point. Save it to a file outside the repo and run `git apply <file>`, or make the edit by hand. If one does not apply, the file has changed since this was written: read it and make the same change.

---

### Task 1: Tables, TMDB client and a test database

The two global tables, the TMDB calls that fill them, and a way to run tests against a real Postgres. It also fixes the episode tracker, which reads an episode with no date as aired in 1970.

**Files:**
- Test: `src/lib/tmdb/cache-utils.dbtest.ts`
- Test: `src/lib/tmdb/client-cache.test.ts`
- Create: `src/test/db/fixtures.ts`
- Create: `src/test/db/global-setup.ts`
- Test: `src/test/db/test-database.test.ts`
- Create: `src/test/db/test-database.ts`
- Test: `vitest.db.config.mts`
- Modify: `.github/workflows/ci.yml`
- Modify: `eslint.config.mjs`
- Modify: `package.json`
- Modify: `src/components/content/EpisodeTracker.test.tsx`
- Modify: `src/components/content/EpisodeTracker.tsx`
- Modify: `src/lib/db/schema.ts`
- Modify: `src/lib/episodes/types.ts`
- Modify: `src/lib/tmdb/cache-utils.ts`
- Modify: `src/lib/tmdb/client.ts`
- Modify: `vitest.config.mts`

**Interfaces:**
- Consumes: nothing.
- Produces:
  - Tables `titleReleases` and `episodeReleases`, and types `CountryReleaseDates`, `NewTitleRelease`, `NewEpisodeRelease`, all from `@/lib/db`.
  - `tmdbClient.getTVShowDetails(id, { fresh })`, `getTVSeasonDetails(id, season, { fresh })`, `getMovieReleaseDates(id, { fresh })`. Types `TMDBSeasonSummary`, `TMDBReleaseDate`, `TMDBMovieReleaseDetails`. `TMDBEpisode.air_date` is `string | null`.
  - `ensureCached(tmdbId, contentType): Promise<void>`, and exported `cacheColumns` and `mapToContent`, from `@/lib/tmdb/cache-utils`.
  - Fixtures in `@/test/db/fixtures`: `emptyDatabase`, `addUser`, `follow`, `addTitle`, `addEpisode`, `tick`.
  - `pnpm test:db`, which runs `*.dbtest.ts`.


- [ ] **Step 1: Add the tables and the database test harness**

Create `src/test/db/fixtures.ts`:

````ts
import { sql } from "drizzle-orm";

import {
  type ContentTypeEnum,
  db,
  episodeReleases,
  episodeWatchStatus,
  type NewEpisodeRelease,
  type NewTitleRelease,
  type NewUser,
  titleReleases,
  tmdbCache,
  userContentStatus,
  users,
  type WatchStatusEnum,
} from "@/lib/db";

export async function emptyDatabase(): Promise<void> {
  await db.execute(
    sql`truncate users, tmdb_cache, title_releases, episode_releases cascade`,
  );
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
): Promise<void> {
  await db
    .insert(episodeWatchStatus)
    .values({ userId, tmdbId, seasonNumber, episodeNumber, watched });
}
````

Create `src/test/db/global-setup.ts`:

````ts
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";

import { assertTestDatabaseUrl } from "./test-database";

export default async function setup() {
  const url = assertTestDatabaseUrl(process.env.TEST_DATABASE_URL);
  const client = postgres(url, { max: 1, onnotice: () => {} });
  await migrate(drizzle(client), { migrationsFolder: "drizzle" });
  await client.end();
}
````

Create `src/test/db/test-database.ts`:

````ts
/**
 * Throws unless `url` is a local database whose name ends in `_test`. The
 * tests empty their tables, so nothing else may be reachable from here.
 */
export function assertTestDatabaseUrl(url: string | undefined): string {
  if (!url) {
    throw new Error("Set TEST_DATABASE_URL. See docs/testing/overview.md.");
  }
  const { hostname, pathname } = new URL(url);
  const isLocal = ["localhost", "127.0.0.1"].includes(hostname);
  if (!isLocal || !pathname.endsWith("_test")) {
    throw new Error(`Refusing to run: ${hostname}${pathname} is not a test database`);
  }
  return url;
}
````

Create `vitest.db.config.mts`:

````ts
import path from "path";
import { defineConfig } from "vitest/config";

// Tests that need a real Postgres: `pnpm test:db`. Kept out of `pnpm test`,
// which runs with no database.
export default defineConfig({
  test: {
    environment: "node",
    globals: true,
    mockReset: true,
    include: ["src/**/*.dbtest.ts"],
    globalSetup: ["./src/test/db/global-setup.ts"],
    env: { DATABASE_URL: process.env.TEST_DATABASE_URL },
    // They share one database, and each test empties it.
    fileParallelism: false,
  },
  resolve: { alias: { "@": path.resolve(__dirname, "./src") } },
});
````

Apply:

````diff
diff --git a/.github/workflows/ci.yml b/.github/workflows/ci.yml
index 3563ddc..646e753 100644
--- a/.github/workflows/ci.yml
+++ b/.github/workflows/ci.yml
@@ -78,6 +78,40 @@ jobs:
         env:
           CI: true
 
+  database:
+    runs-on: ubuntu-latest
+    permissions:
+      contents: read
+    services:
+      postgres:
+        image: postgres:17
+        env:
+          POSTGRES_PASSWORD: test
+          POSTGRES_DB: watchthis_test
+        ports:
+          - 5432:5432
+        options: >-
+          --health-cmd pg_isready
+          --health-interval 5s
+          --health-timeout 5s
+          --health-retries 10
+    steps:
+      - uses: actions/checkout@11d5960a326750d5838078e36cf38b85af677262 # v4.4.0
+      - name: Setup pnpm
+        uses: pnpm/action-setup@ea17c68df8912ef543352723c149a84f56e3d413 # v6.1.0
+      - name: Setup Node
+        uses: actions/setup-node@49933ea5288caeca8642d1e84afbd3f7d6820020 # v4.4.0
+        with:
+          node-version: "20.x"
+          cache: "pnpm"
+          cache-dependency-path: "pnpm-lock.yaml"
+      - name: Install
+        run: pnpm install --frozen-lockfile
+      - name: Test against Postgres
+        run: pnpm test:db
+        env:
+          TEST_DATABASE_URL: "postgresql://postgres:test@localhost:5432/watchthis_test?sslmode=disable"
+
   build:
     runs-on: ubuntu-latest
     permissions:
diff --git a/eslint.config.mjs b/eslint.config.mjs
index d5ae797..dcb940f 100644
--- a/eslint.config.mjs
+++ b/eslint.config.mjs
@@ -55,7 +55,7 @@ const config = [
     },
   },
   {
-    files: ["**/*.test.tsx", "**/*.test.ts"],
+    files: ["**/*.test.tsx", "**/*.test.ts", "**/*.dbtest.ts"],
     rules: {
       "@next/next/no-img-element": "off",
       // The DB and fetch doubles lean on `(db as any)` and friends throughout;
diff --git a/package.json b/package.json
index 2c6d593..2f02e5c 100644
--- a/package.json
+++ b/package.json
@@ -15,6 +15,7 @@
     "test:ui": "vitest --ui",
     "test": "vitest run",
     "test:coverage": "vitest run --coverage",
+    "test:db": "vitest run --config vitest.db.config.mts",
     "db:generate": "drizzle-kit generate",
     "db:migrate": "drizzle-kit migrate",
     "db:push": "drizzle-kit push",
diff --git a/src/lib/db/schema.ts b/src/lib/db/schema.ts
index 0aecf5d..210ce29 100644
--- a/src/lib/db/schema.ts
+++ b/src/lib/db/schema.ts
@@ -3,6 +3,7 @@ import {
   bigint,
   boolean,
   check,
+  date,
   decimal,
   index,
   integer,
@@ -177,6 +178,8 @@ export const userContentStatus = pgTable(
     tmdbId: integer("tmdb_id").notNull(),
     contentType: varchar("content_type", { length: 10 }).notNull(),
     status: varchar("status", { length: 20 }).default("planning").notNull(),
+    // Unused. Kept for one release because the previous build still selects it
+    // while a deploy rolls out; a follow-up migration drops it.
     nextEpisodeDate: timestamp("next_episode_date", { withTimezone: true }),
     updatedAt: timestamp("updated_at", { withTimezone: true })
       .defaultNow()
@@ -391,6 +394,59 @@ export const tmdbSeasonFetch = pgTable(
   (table) => [unique().on(table.tmdbId, table.seasonNumber)],
 );
 
+/** A film's release days in one country, as "YYYY-MM-DD". */
+export interface CountryReleaseDates {
+  cinema: string | null;
+  home: string | null;
+}
+
+// When a title comes out. Global, like tmdb_cache: one fetch serves everyone
+// who follows it. No row means TMDB has never been asked.
+export const titleReleases = pgTable(
+  "title_releases",
+  {
+    id: uuid("id").primaryKey().defaultRandom(),
+    tmdbId: integer("tmdb_id").notNull(),
+    contentType: varchar("content_type", { length: 10 }).notNull(),
+    // Null when TMDB answered 404.
+    tmdbStatus: varchar("tmdb_status", { length: 50 }),
+    // Films only.
+    primaryDate: date("primary_date"),
+    countryDates:
+      jsonb("country_dates").$type<Record<string, CountryReleaseDates>>(),
+    // Shows only: the next season TMDB lists without any dated episode.
+    announcedSeason: integer("announced_season"),
+    fetchedAt: timestamp("fetched_at", { withTimezone: true })
+      .defaultNow()
+      .notNull(),
+  },
+  (table) => [unique().on(table.tmdbId, table.contentType)],
+);
+
+// Air dates are calendar days, not instants: TMDB gives no time or zone.
+export const episodeReleases = pgTable(
+  "episode_releases",
+  {
+    id: uuid("id").primaryKey().defaultRandom(),
+    tmdbId: integer("tmdb_id").notNull(),
+    seasonNumber: integer("season_number").notNull(),
+    episodeNumber: integer("episode_number").notNull(),
+    name: text("name"),
+    airDate: date("air_date"),
+    isFinale: boolean("is_finale").default(false).notNull(),
+    updatedAt: timestamp("updated_at", { withTimezone: true })
+      .defaultNow()
+      .notNull(),
+  },
+  (table) => [
+    unique().on(table.tmdbId, table.seasonNumber, table.episodeNumber),
+    index("episode_releases_tmdb_id_air_date_idx").on(
+      table.tmdbId,
+      table.airDate,
+    ),
+  ],
+);
+
 // A frozen Series Finale recap. Written once per user per period and never
 // recomputed on read -- tmdb_cache.popularity drifts and users keep editing
 // status, so a live recompute would make an archived year disagree with the
@@ -479,6 +535,12 @@ export type NewTmdbEpisodeRuntime = typeof tmdbEpisodeRuntime.$inferInsert;
 export type TmdbSeasonFetch = typeof tmdbSeasonFetch.$inferSelect;
 export type NewTmdbSeasonFetch = typeof tmdbSeasonFetch.$inferInsert;
 
+export type TitleRelease = typeof titleReleases.$inferSelect;
+export type NewTitleRelease = typeof titleReleases.$inferInsert;
+
+export type EpisodeRelease = typeof episodeReleases.$inferSelect;
+export type NewEpisodeRelease = typeof episodeReleases.$inferInsert;
+
 export type SeriesFinale = typeof seriesFinale.$inferSelect;
 export type NewSeriesFinale = typeof seriesFinale.$inferInsert;
 
diff --git a/vitest.config.mts b/vitest.config.mts
index b2263a9..062cf2e 100644
--- a/vitest.config.mts
+++ b/vitest.config.mts
@@ -43,6 +43,7 @@ export default defineConfig({
       include: ["src/**/*.{ts,tsx}", "tools/**/*.{ts,tsx}"],
       exclude: [
         "**/*.test.*",
+        "**/*.dbtest.*",
         "src/test/**",
         // Type-only modules compile to nothing, so they report as 0% covered
         // and drag the totals down without describing any real gap.
````

Generate the migration. It must only create the two tables and one index:

```bash
DATABASE_URL="postgresql://x:x@localhost/x" pnpm exec drizzle-kit generate --name release_dates
cat drizzle/*_release_dates.sql
```

Start your own database (see "Databases" above), then `export TEST_DATABASE_URL=...`.


- [ ] **Step 2: Write the failing tests**

Create `src/lib/tmdb/cache-utils.dbtest.ts`:

````ts
import { beforeEach, describe, expect, it, vi } from "vitest";

import { db, tmdbCache } from "@/lib/db";
import { emptyDatabase } from "@/test/db/fixtures";

import { ensureCached } from "./cache-utils";
import { tmdbClient } from "./client";

const DAY_MS = 24 * 60 * 60 * 1000;

describe("ensureCached", () => {
  const details = vi.spyOn(tmdbClient, "getExtendedTVShowDetails");

  const answer = (name: string) =>
    details.mockResolvedValue({
      name,
      overview: "",
      poster_path: null,
      backdrop_path: null,
      first_air_date: "2020-01-01",
      vote_average: 8,
      vote_count: 1,
      popularity: 1,
      genres: [],
      aggregate_credits: { cast: [] },
      keywords: { results: [] },
    } as any);

  const cachedTitle = async () =>
    (await db.select({ title: tmdbCache.title }).from(tmdbCache))[0]?.title;

  beforeEach(emptyDatabase);

  it("adds a missing title, then leaves it alone while it is fresh", async () => {
    answer("Shōgun");
    await ensureCached(1, "tv");
    await ensureCached(1, "tv");

    expect(await cachedTitle()).toBe("Shōgun");
    expect(details).toHaveBeenCalledTimes(1);
  });

  it("refreshes a title once it is a week old", async () => {
    answer("Old name");
    await ensureCached(1, "tv");
    await db
      .update(tmdbCache)
      .set({ updatedAt: new Date(Date.now() - 8 * DAY_MS) });

    answer("New name");
    await ensureCached(1, "tv");
    expect(await cachedTitle()).toBe("New name");
  });
});
````

Create `src/lib/tmdb/client-cache.test.ts`:

````ts
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  process.env.TMDB_API_KEY = "test-key";
});

import { tmdbClient } from "./client";

describe("TMDB response caching", () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    fetchMock.mockResolvedValue({ ok: true, json: async () => ({}) });
    vi.stubGlobal("fetch", fetchMock);
    vi.spyOn(console, "info").mockImplementation(() => {});
  });

  const optionsOf = async (request: Promise<unknown>) => {
    await request;
    return fetchMock.mock.lastCall![1];
  };

  it("caches for an hour by default", async () => {
    expect(await optionsOf(tmdbClient.getTVShowDetails(1))).toMatchObject({
      next: { revalidate: 3600 },
    });
  });

  it.each([
    ["a show", () => tmdbClient.getTVShowDetails(1, { fresh: true })],
    ["a season", () => tmdbClient.getTVSeasonDetails(1, 2, { fresh: true })],
    ["a film", () => tmdbClient.getMovieReleaseDates(1, { fresh: true })],
  ])("skips the cache for %s when asked", async (_, request) => {
    const options = await optionsOf(request());
    expect(options.cache).toBe("no-store");
    expect(options.next).toBeUndefined();
  });
});
````

Create `src/test/db/test-database.test.ts`:

````ts
import { describe, expect, it } from "vitest";

import { assertTestDatabaseUrl } from "./test-database";

describe("assertTestDatabaseUrl", () => {
  it("accepts a local test database", () => {
    const url = "postgresql://t:t@localhost:5440/watchthis_test";
    expect(assertTestDatabaseUrl(url)).toBe(url);
  });

  it.each([
    [undefined],
    ["postgresql://t:t@db.example.com/watchthis_test"],
    ["postgresql://t:t@localhost:5432/watchthis"],
  ])("refuses %s", (url) => {
    expect(() => assertTestDatabaseUrl(url)).toThrow();
  });
});
````

Apply:

````diff
diff --git a/src/components/content/EpisodeTracker.test.tsx b/src/components/content/EpisodeTracker.test.tsx
index e2bcaaa..030bb48 100644
--- a/src/components/content/EpisodeTracker.test.tsx
+++ b/src/components/content/EpisodeTracker.test.tsx
@@ -82,6 +82,24 @@ describe("EpisodeTracker", () => {
     vi.restoreAllMocks();
   });
 
+  it("treats an episode with no date as not aired", async () => {
+    seasonsData.season.episodes[1].air_date = null;
+    renderWithQuery(
+      <EpisodeTracker
+        tvShowId={tvShowId}
+        tvShowDetails={{ number_of_seasons: 1 } as TMDBTVShowDetails}
+      />,
+    );
+    await userEvent.click(
+      await screen.findByRole("button", { name: /Season 1/i }),
+    );
+
+    const [, undated] = document.querySelectorAll(
+      "button.w-6.h-6.rounded-full",
+    );
+    expect(undated).toBeDisabled();
+  });
+
   it("loads seasons, expands, and toggles an episode", async () => {
     const details: TMDBTVShowDetails = {
       id: tvShowId,
````

- [ ] **Step 3: Check that they fail**

Run: `pnpm vitest run src/lib/tmdb src/components/content/EpisodeTracker.test.tsx src/test/db; pnpm test:db`
Expected: `EpisodeTracker` fails because the undated episode is not disabled, the `client-cache` tests fail because `fresh` is ignored, and `cache-utils.dbtest.ts` fails because `ensureCached` does not exist. The `test-database` tests already pass.

- [ ] **Step 4: Write the code**

Apply:

````diff
diff --git a/src/components/content/EpisodeTracker.tsx b/src/components/content/EpisodeTracker.tsx
index f803520..a5f0b14 100644
--- a/src/components/content/EpisodeTracker.tsx
+++ b/src/components/content/EpisodeTracker.tsx
@@ -239,7 +239,7 @@ export function EpisodeTracker({
     if (!seasonData) return;
     try {
       const episodes = seasonData.season.episodes
-        .filter((ep) => new Date(ep.air_date) < new Date())
+        .filter((ep) => ep.air_date && new Date(ep.air_date) < new Date())
         .map((ep) => ({
           seasonNumber,
           episodeNumber: ep.episode_number,
@@ -421,7 +421,9 @@ export function EpisodeTracker({
                       episode.episode_number,
                     );
                     const episodeKey = `${seasonData.season.season_number}-${episode.episode_number}`;
-                    const isInFuture = new Date(episode.air_date) > new Date();
+                    const isInFuture =
+                      !episode.air_date ||
+                      new Date(episode.air_date) > new Date();
 
                     const isUpdating = updatingEpisodes.has(episodeKey);
 
diff --git a/src/lib/episodes/types.ts b/src/lib/episodes/types.ts
index be058e3..56a46e3 100644
--- a/src/lib/episodes/types.ts
+++ b/src/lib/episodes/types.ts
@@ -47,7 +47,7 @@ export interface MarkNextEpisodeResult {
     seasonNumber: number;
     episodeNumber: number;
     name: string;
-    airDate: string;
+    airDate: string | null;
   };
 }
 
diff --git a/src/lib/tmdb/cache-utils.ts b/src/lib/tmdb/cache-utils.ts
index 8a342fe..d242163 100644
--- a/src/lib/tmdb/cache-utils.ts
+++ b/src/lib/tmdb/cache-utils.ts
@@ -19,7 +19,7 @@ import {
 // pulled all of them for every item on every list page. Every read below
 // projects exactly the columns that are actually consumed: what `mapToContent`
 // maps, plus `id` and `updatedAt` for the cache-expiry/refresh path.
-const cacheColumns = {
+export const cacheColumns = {
   id: tmdbCache.id,
   tmdbId: tmdbCache.tmdbId,
   contentType: tmdbCache.contentType,
@@ -50,6 +50,12 @@ function toReleaseDate(value: string | null | undefined): Date {
   return Number.isNaN(parsed.getTime()) ? new Date(0) : parsed;
 }
 
+const CACHE_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
+
+function isExpired(updatedAt: Date): boolean {
+  return updatedAt.getTime() < Date.now() - CACHE_MAX_AGE_MS;
+}
+
 export async function addToCache(
   tmdbId: number,
   contentType: ContentTypeEnum
@@ -231,8 +237,7 @@ export async function getCachedContent(
     return enrichWithContentStatus(newCacheData, userId);
   }
 
-  // Check for cache expiry with 7 day threshold
-  if (cacheData.updatedAt < new Date(Date.now() - 7 * 24 * 60 * 60 * 1000)) {
+  if (isExpired(cacheData.updatedAt)) {
     const updatedCacheData = await updateCache(
       tmdbId,
       contentType,
@@ -245,6 +250,24 @@ export async function getCachedContent(
   return enrichWithContentStatus(mapToContent(cacheData), userId);
 }
 
+/** Adds a title to the cache, or refreshes it once it is a week old. */
+export async function ensureCached(
+  tmdbId: number,
+  contentType: ContentTypeEnum
+): Promise<void> {
+  const [row] = await db
+    .select({ id: tmdbCache.id, updatedAt: tmdbCache.updatedAt })
+    .from(tmdbCache)
+    .where(
+      and(eq(tmdbCache.tmdbId, tmdbId), eq(tmdbCache.contentType, contentType))
+    )
+    .limit(1);
+
+  if (!row) await addToCache(tmdbId, contentType);
+  else if (isExpired(row.updatedAt))
+    await updateCache(tmdbId, contentType, row.id);
+}
+
 export async function getAllCachedContent(
   toFetch: {
     tmdbId: number;
@@ -296,10 +319,7 @@ export async function getAllCachedContent(
   const missingItems = toFetch.filter(
     (c) => !cacheMap.has(`${c.contentType}:${c.tmdbId}`)
   );
-  // Check for cache expiry with 7 day threshold
-  const expiredItems = cacheData.filter(
-    (c) => c.updatedAt < new Date(Date.now() - 7 * 24 * 60 * 60 * 1000)
-  );
+  const expiredItems = cacheData.filter((c) => isExpired(c.updatedAt));
 
   const newItems = await Promise.all(
     missingItems.map(async (c) => await addToCache(c.tmdbId, c.contentType))
@@ -336,7 +356,7 @@ export async function getAllCachedContent(
   return enrichAllWithContentStatus(allItemsInOrder, userId);
 }
 
-function mapToContent(cacheData: CachedContentRow): TMDBContent {
+export function mapToContent(cacheData: CachedContentRow): TMDBContent {
   return {
     tmdbId: cacheData.tmdbId,
     contentType: cacheData.contentType as ContentTypeEnum,
diff --git a/src/lib/tmdb/client.ts b/src/lib/tmdb/client.ts
index edb1fae..e74c7e8 100644
--- a/src/lib/tmdb/client.ts
+++ b/src/lib/tmdb/client.ts
@@ -119,16 +119,36 @@ export interface TMDBTVShowDetails extends Omit<TMDBTVShow, "genre_ids"> {
   } | null;
   number_of_episodes: number;
   number_of_seasons: number;
+  seasons: TMDBSeasonSummary[];
   status: string;
 }
 
+export interface TMDBSeasonSummary {
+  season_number: number;
+  air_date: string | null;
+  episode_count: number;
+}
+
+export interface TMDBReleaseDate {
+  /** 1 premiere, 2 limited, 3 theatrical, 4 digital, 5 physical, 6 TV. */
+  type: number;
+  release_date: string;
+}
+
+export interface TMDBMovieReleaseDetails extends TMDBMovieDetails {
+  status: string;
+  release_dates: {
+    results: { iso_3166_1: string; release_dates: TMDBReleaseDate[] }[];
+  };
+}
+
 export interface ExtendedTMDBTVShowDetails extends TMDBTVShowDetails {
   aggregate_credits: TMDBTVAggregateCredits;
   keywords: { results: TMDBKeyword[] };
 }
 
 export interface TMDBEpisode {
-  air_date: string;
+  air_date: string | null;
   episode_number: number;
   name: string;
   overview: string;
@@ -136,6 +156,8 @@ export interface TMDBEpisode {
   // runtime cache depends on telling "unknown" apart from "zero", so this
   // must not be narrowed back to `number`.
   runtime: number | null;
+  /** "standard", "finale" or "mid_season". */
+  episode_type?: string;
 }
 
 export interface TMDBWatchProvider {
@@ -222,11 +244,17 @@ export function isTMDBHttpError(error: unknown): error is TMDBHttpError {
   );
 }
 
+interface RequestOptions {
+  /** Skip the hour-long response cache. */
+  fresh?: boolean;
+}
+
 class TMDBClient {
   private async request<T>(
     endpoint: string,
     params: Record<string, string> = {},
     postProcessor?: (data: T) => T,
+    { fresh = false }: RequestOptions = {},
   ): Promise<T> {
     if (!TMDB_API_KEY) {
       throw new Error("TMDB_API_KEY environment variable is required");
@@ -245,9 +273,8 @@ class TMDBClient {
       headers: {
         Accept: "application/json",
       },
-      next: {
-        revalidate: 3600, // Cache for 1 hour
-      },
+      // Cached for an hour unless the caller needs today's answer.
+      ...(fresh ? { cache: "no-store" } : { next: { revalidate: 3600 } }),
     });
 
     console.info(
@@ -352,6 +379,19 @@ class TMDBClient {
     return this.request<TMDBMovieDetails>(`/movie/${movieId}`);
   }
 
+  // Get movie details with every country's release dates
+  async getMovieReleaseDates(
+    movieId: number,
+    options?: RequestOptions,
+  ): Promise<TMDBMovieReleaseDetails> {
+    return this.request<TMDBMovieReleaseDetails>(
+      `/movie/${Number(movieId)}`,
+      { append_to_response: "release_dates" },
+      undefined,
+      options,
+    );
+  }
+
   // Get extended movie details for caching
   async getExtendedMovieDetails(
     movieId: number,
@@ -364,8 +404,16 @@ class TMDBClient {
   }
 
   // Get TV show details
-  async getTVShowDetails(tvId: number): Promise<TMDBTVShowDetails> {
-    return this.request<TMDBTVShowDetails>(`/tv/${tvId}`);
+  async getTVShowDetails(
+    tvId: number,
+    options?: RequestOptions,
+  ): Promise<TMDBTVShowDetails> {
+    return this.request<TMDBTVShowDetails>(
+      `/tv/${tvId}`,
+      {},
+      undefined,
+      options,
+    );
   }
 
   // Get extended TV show details for caching
@@ -499,8 +547,14 @@ class TMDBClient {
   async getTVSeasonDetails(
     tvId: number,
     seasonNumber: number,
+    options?: RequestOptions,
   ): Promise<TMDBSeason> {
-    return this.request<TMDBSeason>(`/tv/${tvId}/season/${seasonNumber}`);
+    return this.request<TMDBSeason>(
+      `/tv/${tvId}/season/${seasonNumber}`,
+      {},
+      undefined,
+      options,
+    );
   }
 
   // Get specific episode details
````


- [ ] **Step 5: Check that everything passes**

Run: `pnpm vitest run src/lib/tmdb src/components/content src/test/db && pnpm test:db`
Expected: all pass.

Run `pnpm typecheck` and `pnpm lint:ci`. Expected: no errors.

- [ ] **Step 6: Commit**

```bash
git add .github drizzle eslint.config.mjs package.json vitest.config.mts vitest.db.config.mts src
git commit -m "feat: store release dates, and test against Postgres" -m "Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"
```

---

### Task 2: Fetch and store release dates

Reads TMDB's answers with pure functions, stores them, and decides which titles are due.

**Files:**
- Test: `src/lib/releases/followed.dbtest.ts`
- Create: `src/lib/releases/followed.ts`
- Test: `src/lib/releases/refresh.dbtest.ts`
- Create: `src/lib/releases/refresh.ts`
- Test: `src/lib/releases/tmdb.test.ts`
- Create: `src/lib/releases/tmdb.ts`

**Interfaces:**
- Consumes: Task 1's tables, client methods, `ensureCached` and fixtures.
- Produces:
  - `interface TitleKey { tmdbId: number; contentType: ContentTypeEnum }` from `./refresh`
  - `refreshTitle(title: TitleKey): Promise<void>`
  - `refreshTitles(titles: TitleKey[], options?: { deadline?: number }): Promise<RefreshSummary>` where `RefreshSummary` is `{ refreshed; failed; leftOver }`, all numbers
  - `listDueTitles(now?: Date): Promise<TitleKey[]>` and `listMissingTitles(userId: string): Promise<TitleKey[]>` from `./followed`
  - `calendarStart(today: string): string` from `./tmdb`


- [ ] **Step 1: Write the failing tests**

Create `src/lib/releases/followed.dbtest.ts`:

````ts
import { beforeEach, describe, expect, it } from "vitest";

import { addTitle, addUser, emptyDatabase, follow } from "@/test/db/fixtures";

import { listDueTitles, listMissingTitles } from "./followed";

const NOW = new Date("2027-01-10T10:00:00Z");
const daysAgo = (days: number) =>
  new Date(NOW.getTime() - days * 24 * 60 * 60 * 1000);

describe("listDueTitles", () => {
  beforeEach(emptyDatabase);

  it("lists each followed title once, never-fetched first and then oldest", async () => {
    const [a, b] = [await addUser(), await addUser()];
    const active = { tmdbStatus: "Returning Series" };
    await addTitle(1, "tv", "Yesterday", { ...active, fetchedAt: daysAgo(1) });
    await addTitle(2, "tv", "Older", { ...active, fetchedAt: daysAgo(2) });
    for (const user of [a, b])
      for (const id of [1, 2, 3]) await follow(user, id, "tv", "watching");
    await follow(a, 4, "tv", "dropped");

    expect((await listDueTitles(NOW)).map((t) => t.tmdbId)).toEqual([3, 2, 1]);
  });

  it.each([
    ["tv", "Returning Series", null, 1, true],
    ["tv", "Returning Series", null, 0.5, false],
    ["tv", "Ended", null, 1, false],
    ["tv", "Ended", null, 31, true],
    ["movie", "Post Production", null, 1, true],
    ["movie", "Released", "2026-12-16", 1, true],
    ["movie", "Released", "2020-01-01", 1, false],
    ["movie", "Released", "2020-01-01", 31, true],
    ["movie", null, null, 1, false],
  ] as const)(
    "%s, status %s, dated %s, fetched %s days ago: due %s",
    async (contentType, tmdbStatus, primaryDate, age, due) => {
      await addTitle(1, contentType, "Title", {
        tmdbStatus,
        primaryDate,
        fetchedAt: daysAgo(age),
      });
      await follow(await addUser(), 1, contentType, "planning");

      expect(await listDueTitles(NOW)).toHaveLength(due ? 1 : 0);
    },
  );
});

describe("listMissingTitles", () => {
  beforeEach(emptyDatabase);

  it("lists the user's own unfetched titles, leaving out dropped ones", async () => {
    const user = await addUser();
    await addTitle(1, "tv", "Fetched");
    await follow(user, 1, "tv", "watching");
    // Same id as the fetched show, but a film.
    await follow(user, 1, "movie", "planning");
    await follow(user, 2, "tv", "dropped");
    await follow(await addUser(), 3, "tv", "watching");

    expect(await listMissingTitles(user)).toEqual([
      { tmdbId: 1, contentType: "movie" },
    ]);
  });
});
````

Create `src/lib/releases/refresh.dbtest.ts`:

````ts
import { asc } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { db, episodeReleases, titleReleases } from "@/lib/db";
import { ensureCached } from "@/lib/tmdb/cache-utils";
import { tmdbClient } from "@/lib/tmdb/client";
import { emptyDatabase } from "@/test/db/fixtures";
import { tmdbError } from "@/test/tmdb-error";

import { refreshTitle, refreshTitles } from "./refresh";

vi.mock("@/lib/tmdb/cache-utils", () => ({ ensureCached: vi.fn() }));

const SHOW = { tmdbId: 100, contentType: "tv" } as const;
const MOVIE = { tmdbId: 200, contentType: "movie" } as const;

const show = (overrides = {}) =>
  ({
    status: "Returning Series",
    last_episode_to_air: { season_number: 1 },
    next_episode_to_air: null,
    seasons: [{ season_number: 1, air_date: "2020-01-01", episode_count: 2 }],
    ...overrides,
  }) as any;

const episode = (episode_number: number, overrides = {}) => ({
  episode_number,
  name: `Name ${episode_number}`,
  air_date: "2027-01-01",
  episode_type: "standard",
  ...overrides,
});

const episodesInDb = () =>
  db
    .select({
      episode: episodeReleases.episodeNumber,
      name: episodeReleases.name,
      airDate: episodeReleases.airDate,
      isFinale: episodeReleases.isFinale,
    })
    .from(episodeReleases)
    .orderBy(asc(episodeReleases.episodeNumber));

const titlesInDb = () => db.select().from(titleReleases);

describe("refreshTitle", () => {
  const details = vi.spyOn(tmdbClient, "getTVShowDetails");
  const season = vi.spyOn(tmdbClient, "getTVSeasonDetails");
  const movie = vi.spyOn(tmdbClient, "getMovieReleaseDates");

  beforeEach(emptyDatabase);

  it("stores a show's episodes, then moves and removes what TMDB changes", async () => {
    details.mockResolvedValue(show());
    season.mockResolvedValue({
      episodes: [episode(1), episode(2, { air_date: "2027-01-08" }), episode(3)],
    } as any);
    await refreshTitle(SHOW);

    season.mockResolvedValue({
      episodes: [
        episode(1),
        episode(2, { air_date: null, episode_type: "finale", name: "Moved" }),
      ],
    } as any);
    await refreshTitle(SHOW);

    expect(await episodesInDb()).toEqual([
      { episode: 1, name: "Name 1", airDate: "2027-01-01", isFinale: false },
      { episode: 2, name: "Moved", airDate: null, isFinale: true },
    ]);
    expect(await titlesInDb()).toHaveLength(1);
    expect(details).toHaveBeenCalledWith(100, { fresh: true });
  });

  it("empties a season TMDB no longer has", async () => {
    details.mockResolvedValue(show());
    season.mockResolvedValueOnce({ episodes: [episode(1)] } as any);
    await refreshTitle(SHOW);
    season.mockRejectedValueOnce(tmdbError(404));
    await refreshTitle(SHOW);

    expect(await episodesInDb()).toEqual([]);
  });

  it("stores a film's dates by country", async () => {
    movie.mockResolvedValue({
      status: "Released",
      release_date: "2026-12-16",
      release_dates: {
        results: [
          {
            iso_3166_1: "US",
            release_dates: [
              { type: 3, release_date: "2026-12-18T00:00:00.000Z" },
            ],
          },
        ],
      },
    } as any);
    await refreshTitle(MOVIE);

    expect(await titlesInDb()).toMatchObject([
      {
        tmdbStatus: "Released",
        primaryDate: "2026-12-16",
        countryDates: { US: { cinema: "2026-12-18", home: null } },
      },
    ]);
  });

  it("records a title TMDB does not have, so it is not asked about daily", async () => {
    details.mockRejectedValue(tmdbError(404));
    await refreshTitle(SHOW);

    expect(await titlesInDb()).toMatchObject([{ tmdbStatus: null }]);
    expect(ensureCached).not.toHaveBeenCalled();
  });

  it("keeps the old data when TMDB fails part way", async () => {
    details.mockResolvedValue(show());
    season.mockResolvedValueOnce({ episodes: [episode(1)] } as any);
    await refreshTitle(SHOW);
    const before = await titlesInDb();

    season.mockRejectedValueOnce(tmdbError(500));
    await expect(refreshTitle(SHOW)).rejects.toThrow("500");

    expect(await episodesInDb()).toHaveLength(1);
    expect(await titlesInDb()).toEqual(before);
  });

  it("carries on past a title that fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    season.mockResolvedValue({ episodes: [] } as any);
    details.mockImplementation(async (id) => {
      if (id === 1) throw tmdbError(500);
      return show();
    });

    const titles = [1, 2, 3].map((tmdbId) => ({ tmdbId, contentType: "tv" as const }));
    expect(await refreshTitles(titles)).toEqual({
      refreshed: 2,
      failed: 1,
      leftOver: 0,
    });
  });

  it("starts nothing after the deadline", async () => {
    expect(
      await refreshTitles([SHOW, MOVIE], { deadline: Date.now() - 1 }),
    ).toEqual({ refreshed: 0, failed: 0, leftOver: 2 });
    expect(details).not.toHaveBeenCalled();
  });
});
````

Create `src/lib/releases/tmdb.test.ts`:

````ts
import { describe, expect, it } from "vitest";

import {
  announcedSeason,
  calendarStart,
  seasonsToFetch,
  toCountryDates,
  toDay,
  toEpisodeDays,
} from "./tmdb";

const FROM = "2026-07-01";

const show = (
  last: number | null,
  next: number | null,
  seasons: [number: number, airDate: string | null, episodes: number][],
) =>
  ({
    last_episode_to_air: last === null ? null : { season_number: last },
    next_episode_to_air: next === null ? null : { season_number: next },
    seasons: seasons.map(([season_number, air_date, episode_count]) => ({
      season_number,
      air_date,
      episode_count,
    })),
  }) as Parameters<typeof seasonsToFetch>[0];

describe("toDay", () => {
  it.each([
    ["2026-12-18", "2026-12-18"],
    ["2026-12-18T00:00:00.000Z", "2026-12-18"],
    ["", null],
    [null, null],
    ["soon", null],
  ])("reads %s as %s", (value, day) => {
    expect(toDay(value)).toBe(day);
  });
});

describe("calendarStart", () => {
  it.each([
    ["2027-01-10", "2026-07-01"],
    ["2026-08-31", "2026-02-01"],
  ])("starts %s at %s", (today, from) => {
    expect(calendarStart(today)).toBe(from);
  });
});

describe("seasonsToFetch", () => {
  it.each([
    ["the last aired season, however old", show(2, null, [[1, "2019-01-01", 8], [2, "2020-01-01", 8]]), [2]],
    ["the last and the next", show(2, 3, [[2, "2020-01-01", 8], [3, "2027-02-01", 8]]), [2, 3]],
    ["the one before, when the last began in range", show(3, null, [[1, "2024-01-01", 8], [2, "2026-05-01", 8], [3, "2026-10-01", 8]]), [2, 3]],
    ["later seasons only once they have episodes", show(2, null, [[2, "2020-01-01", 8], [3, null, 1], [4, null, 0]]), [2, 3]],
    ["no specials", show(0, null, [[0, "2026-12-01", 3]]), []],
    ["a show yet to air", show(null, 1, [[1, "2027-03-01", 8]]), [1]],
  ])("fetches %s", (_, details, seasons) => {
    expect(seasonsToFetch(details, FROM)).toEqual(seasons);
  });
});

describe("toEpisodeDays", () => {
  it("keeps the last of a repeated episode and reads missing fields as null", () => {
    const episode = (episode_number: number, overrides = {}) =>
      ({ episode_number, name: "Name", air_date: "2027-01-01", ...overrides }) as any;

    expect(
      toEpisodeDays(2, [
        episode(1, { name: "First copy" }),
        episode(1, { name: "" , air_date: ""}),
        episode(2, { episode_type: "finale" }),
        episode(3, { episode_type: "mid_season" }),
      ]),
    ).toEqual([
      { seasonNumber: 2, episodeNumber: 1, name: null, airDate: null, isFinale: false },
      { seasonNumber: 2, episodeNumber: 2, name: "Name", airDate: "2027-01-01", isFinale: true },
      { seasonNumber: 2, episodeNumber: 3, name: "Name", airDate: "2027-01-01", isFinale: false },
    ]);
  });
});

describe("announcedSeason", () => {
  const dated = (seasonNumber: number) => ({
    seasonNumber,
    episodeNumber: 1,
    name: null,
    airDate: "2027-01-01",
    isFinale: false,
  });

  it.each([
    ["a listed season beyond the last", show(2, null, [[2, "2025-01-16", 10], [3, null, 0]]), [], 3],
    ["nothing between seasons", show(2, null, [[2, "2025-01-16", 10]]), [], null],
    ["nothing when the next season is dated", show(2, null, [[2, "2025-01-16", 10], [3, null, 2]]), [dated(3)], null],
    ["season 1 for a show yet to air", show(null, null, []), [], 1],
    ["nothing for specials", show(1, null, [[0, null, 0], [1, "2025-01-16", 10]]), [], null],
  ])("finds %s", (_, details, episodes, season) => {
    expect(announcedSeason(details, episodes)).toBe(season);
  });
});

describe("toCountryDates", () => {
  const country = (...dates: [type: number, day: string][]) =>
    toCountryDates([
      {
        iso_3166_1: "US",
        release_dates: dates.map(([type, day]) => ({
          type,
          release_date: `${day}T00:00:00.000Z`,
        })),
      },
    ]).US;

  it("takes the earliest wide release over a limited one", () => {
    expect(
      country([2, "2026-11-01"], [3, "2026-12-18"], [3, "2026-12-16"]),
    ).toEqual({ cinema: "2026-12-16", home: null });
  });

  it("falls back to a limited release, and to TV for home", () => {
    expect(country([2, "2026-11-01"], [6, "2027-01-05"])).toEqual({
      cinema: "2026-11-01",
      home: "2027-01-05",
    });
  });

  it("prefers digital for home", () => {
    expect(country([6, "2027-01-05"], [4, "2027-02-01"])?.home).toBe(
      "2027-02-01",
    );
  });

  it("leaves out a country with only a premiere or a disc", () => {
    expect(country([1, "2026-10-01"], [5, "2027-03-01"])).toBeUndefined();
  });
});
````

- [ ] **Step 2: Check that they fail**

Run: `pnpm vitest run src/lib/releases; pnpm test:db src/lib/releases`
Expected: every file fails to import the module it tests.

- [ ] **Step 3: Write the code**

Create `src/lib/releases/followed.ts`:

````ts
import { and, eq, isNull, ne, sql } from "drizzle-orm";

import { db, titleReleases, userContentStatus, WatchStatus } from "@/lib/db";

import type { TitleKey } from "./refresh";

const HOUR_MS = 60 * 60 * 1000;
/** Under a day, so a run that starts a little early still sees yesterday's titles. */
const ACTIVE_MAX_AGE_MS = 20 * HOUR_MS;
const SETTLED_MAX_AGE_MS = 30 * 24 * HOUR_MS;

/**
 * Every followed title whose dates should be fetched again, never-fetched first
 * and then oldest. Titles that can still change are due daily, the rest monthly.
 */
export async function listDueTitles(now = new Date()): Promise<TitleKey[]> {
  const activeBefore = new Date(now.getTime() - ACTIVE_MAX_AGE_MS);
  const settledBefore = new Date(now.getTime() - SETTLED_MAX_AGE_MS);
  const today = now.toISOString().slice(0, 10);

  const rows = await db.execute<{ tmdb_id: number; content_type: string }>(sql`
    select f.tmdb_id, f.content_type
    from (
      select distinct tmdb_id, content_type
      from user_content_status
      where status <> ${WatchStatus.DROPPED}
    ) f
    left join title_releases r
      on r.tmdb_id = f.tmdb_id and r.content_type = f.content_type
    where r.id is null
      or r.fetched_at < ${settledBefore.toISOString()}::timestamptz
      or (
        r.fetched_at < ${activeBefore.toISOString()}::timestamptz
        and case f.content_type
          when 'tv' then r.tmdb_status not in ('Ended', 'Canceled')
          else r.tmdb_status not in ('Released', 'Canceled')
            or r.primary_date > ${today}::date - interval '12 months'
        end
      )
    order by r.fetched_at asc nulls first, f.tmdb_id
  `);

  return rows.map((row) => ({
    tmdbId: row.tmdb_id,
    contentType: row.content_type as TitleKey["contentType"],
  }));
}

/** The user's followed titles whose dates have never been fetched. */
export async function listMissingTitles(userId: string): Promise<TitleKey[]> {
  const rows = await db
    .select({
      tmdbId: userContentStatus.tmdbId,
      contentType: userContentStatus.contentType,
    })
    .from(userContentStatus)
    .leftJoin(
      titleReleases,
      and(
        eq(titleReleases.tmdbId, userContentStatus.tmdbId),
        eq(titleReleases.contentType, userContentStatus.contentType),
      ),
    )
    .where(
      and(
        eq(userContentStatus.userId, userId),
        ne(userContentStatus.status, WatchStatus.DROPPED),
        isNull(titleReleases.id),
      ),
    )
    .orderBy(userContentStatus.createdAt);

  return rows as TitleKey[];
}
````

Create `src/lib/releases/refresh.ts`:

````ts
import { and, eq, notInArray, sql } from "drizzle-orm";

import {
  ContentType,
  type ContentTypeEnum,
  db,
  episodeReleases,
  type NewTitleRelease,
  titleReleases,
} from "@/lib/db";
import { ensureCached } from "@/lib/tmdb/cache-utils";
import { isTMDBHttpError, tmdbClient } from "@/lib/tmdb/client";

import {
  announcedSeason,
  calendarStart,
  type EpisodeDay,
  seasonsToFetch,
  toCountryDates,
  toDay,
  toEpisodeDays,
} from "./tmdb";

export interface TitleKey {
  tmdbId: number;
  contentType: ContentTypeEnum;
}

type TitleDates = Omit<NewTitleRelease, "tmdbId" | "contentType" | "fetchedAt">;

/** Null when TMDB has no such title or season. Other failures throw. */
async function orNotFound<T>(request: Promise<T>): Promise<T | null> {
  try {
    return await request;
  } catch (error) {
    if (isTMDBHttpError(error) && error.status === 404) return null;
    throw error;
  }
}

async function saveTitle(
  { tmdbId, contentType }: TitleKey,
  dates: TitleDates,
  seasons: number[] = [],
  episodes: EpisodeDay[] = [],
): Promise<void> {
  const now = new Date();
  const row = {
    tmdbStatus: null,
    primaryDate: null,
    countryDates: null,
    announcedSeason: null,
    ...dates,
    fetchedAt: now,
  };

  await db.transaction(async (tx) => {
    await tx
      .insert(titleReleases)
      .values({ tmdbId, contentType, ...row })
      .onConflictDoUpdate({
        target: [titleReleases.tmdbId, titleReleases.contentType],
        set: row,
      });

    if (episodes.length > 0) {
      await tx
        .insert(episodeReleases)
        .values(episodes.map((e) => ({ tmdbId, ...e, updatedAt: now })))
        .onConflictDoUpdate({
          target: [
            episodeReleases.tmdbId,
            episodeReleases.seasonNumber,
            episodeReleases.episodeNumber,
          ],
          set: {
            name: sql`excluded.name`,
            airDate: sql`excluded.air_date`,
            isFinale: sql`excluded.is_finale`,
            updatedAt: now,
          },
        });
    }

    // Episodes TMDB has since removed.
    for (const seasonNumber of seasons) {
      const kept = episodes
        .filter((e) => e.seasonNumber === seasonNumber)
        .map((e) => e.episodeNumber);
      await tx
        .delete(episodeReleases)
        .where(
          and(
            eq(episodeReleases.tmdbId, tmdbId),
            eq(episodeReleases.seasonNumber, seasonNumber),
            kept.length > 0
              ? notInArray(episodeReleases.episodeNumber, kept)
              : undefined,
          ),
        );
    }
  });
}

async function refreshShow(title: TitleKey): Promise<void> {
  const show = await orNotFound(
    tmdbClient.getTVShowDetails(title.tmdbId, { fresh: true }),
  );
  if (!show) return saveTitle(title, {});

  const from = calendarStart(new Date().toISOString().slice(0, 10));
  const seasons = seasonsToFetch(show, from);
  const episodes: EpisodeDay[] = [];
  for (const seasonNumber of seasons) {
    const season = await orNotFound(
      tmdbClient.getTVSeasonDetails(title.tmdbId, seasonNumber, {
        fresh: true,
      }),
    );
    episodes.push(...toEpisodeDays(seasonNumber, season?.episodes ?? []));
  }

  await ensureCached(title.tmdbId, title.contentType);
  await saveTitle(
    title,
    {
      tmdbStatus: show.status,
      announcedSeason: announcedSeason(show, episodes),
    },
    seasons,
    episodes,
  );
}

async function refreshMovie(title: TitleKey): Promise<void> {
  const movie = await orNotFound(
    tmdbClient.getMovieReleaseDates(title.tmdbId, { fresh: true }),
  );
  if (!movie) return saveTitle(title, {});

  await ensureCached(title.tmdbId, title.contentType);
  await saveTitle(title, {
    tmdbStatus: movie.status,
    primaryDate: toDay(movie.release_date),
    countryDates: toCountryDates(movie.release_dates.results),
  });
}

/** Fetches and stores one title's dates. Throws, changing nothing, if TMDB fails. */
export function refreshTitle(title: TitleKey): Promise<void> {
  return title.contentType === ContentType.TV
    ? refreshShow(title)
    : refreshMovie(title);
}

const CONCURRENCY = 4;

export interface RefreshSummary {
  refreshed: number;
  failed: number;
  /** Not started before `deadline`. */
  leftOver: number;
}

/** Refreshes titles in order, a few at a time. One failure never stops the rest. */
export async function refreshTitles(
  titles: TitleKey[],
  { deadline = Infinity }: { deadline?: number } = {},
): Promise<RefreshSummary> {
  const queue = [...titles];
  const summary: RefreshSummary = { refreshed: 0, failed: 0, leftOver: 0 };

  const worker = async () => {
    while (Date.now() < deadline) {
      const title = queue.shift();
      if (!title) return;
      try {
        await refreshTitle(title);
        summary.refreshed += 1;
      } catch (error) {
        summary.failed += 1;
        console.error(
          `Release dates: ${title.contentType} ${title.tmdbId} failed`,
          error,
        );
      }
    }
  };
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));

  summary.leftOver = queue.length;
  return summary;
}
````

Create `src/lib/releases/tmdb.ts`:

````ts
import type { CountryReleaseDates } from "@/lib/db/schema";
import type {
  TMDBEpisode,
  TMDBMovieReleaseDetails,
  TMDBReleaseDate,
  TMDBTVShowDetails,
} from "@/lib/tmdb/client";

/** The calendar day at the start of a TMDB date, or null for "", null and junk. */
export function toDay(value: string | null | undefined): string | null {
  return value?.match(/^\d{4}-\d{2}-\d{2}/)?.[0] ?? null;
}

const CALENDAR_MONTHS_BACK = 6;

/** The first day the calendar covers: the 1st of the month, six months back. */
export function calendarStart(today: string): string {
  const start = new Date(`${today.slice(0, 7)}-01T00:00:00Z`);
  start.setUTCMonth(start.getUTCMonth() - CALENDAR_MONTHS_BACK);
  return start.toISOString().slice(0, 10);
}

type ShowDetails = Pick<
  TMDBTVShowDetails,
  "last_episode_to_air" | "next_episode_to_air" | "seasons"
>;

/** The seasons that can hold an episode on or after `from`. Never specials. */
export function seasonsToFetch(show: ShowDetails, from: string): number[] {
  const last = show.last_episode_to_air?.season_number ?? 0;
  const next = show.next_episode_to_air?.season_number ?? 0;
  const startedInRange = (season: { air_date: string | null }) =>
    (toDay(season.air_date) ?? "") >= from;

  const seasons = show.seasons.filter((season) => season.season_number >= 1);
  const lastStartedInRange = seasons.some(
    (season) => season.season_number === last && startedInRange(season),
  );

  return seasons
    .filter((season) => {
      const number = season.season_number;
      return (
        number === last ||
        number === next ||
        (number > last && season.episode_count > 0) ||
        startedInRange(season) ||
        // The season before may have ended in range.
        (number === last - 1 && lastStartedInRange)
      );
    })
    .map((season) => season.season_number)
    .sort((a, b) => a - b);
}

export interface EpisodeDay {
  seasonNumber: number;
  episodeNumber: number;
  name: string | null;
  airDate: string | null;
  isFinale: boolean;
}

/** One season's episodes. TMDB can list a number twice; the last one wins. */
export function toEpisodeDays(
  seasonNumber: number,
  episodes: TMDBEpisode[],
): EpisodeDay[] {
  const byNumber = new Map<number, EpisodeDay>();
  for (const episode of episodes) {
    byNumber.set(episode.episode_number, {
      seasonNumber,
      episodeNumber: episode.episode_number,
      name: episode.name || null,
      airDate: toDay(episode.air_date),
      isFinale: episode.episode_type === "finale",
    });
  }
  return [...byNumber.values()];
}

/** The first season TMDB lists beyond the dated ones. A show yet to air has season 1. */
export function announcedSeason(
  show: ShowDetails,
  episodes: EpisodeDay[],
): number | null {
  const dated = Math.max(
    0,
    show.last_episode_to_air?.season_number ?? 0,
    show.next_episode_to_air?.season_number ?? 0,
    ...episodes.filter((e) => e.airDate).map((e) => e.seasonNumber),
  );
  const undated = show.seasons
    .map((season) => season.season_number)
    .filter((number) => number > dated);

  if (undated.length > 0) return Math.min(...undated);
  return dated === 0 ? 1 : null;
}

const LIMITED = 2;
const THEATRICAL = 3;
const DIGITAL = 4;
const TV = 6;

function earliest(dates: TMDBReleaseDate[], type: number): string | null {
  return (
    dates
      .filter((date) => date.type === type)
      .flatMap((date) => toDay(date.release_date) ?? [])
      .sort()[0] ?? null
  );
}

export function toCountryDates(
  results: TMDBMovieReleaseDetails["release_dates"]["results"],
): Record<string, CountryReleaseDates> {
  const countries: Record<string, CountryReleaseDates> = {};
  for (const { iso_3166_1: country, release_dates: dates } of results) {
    const cinema = earliest(dates, THEATRICAL) ?? earliest(dates, LIMITED);
    const home = earliest(dates, DIGITAL) ?? earliest(dates, TV);
    if (cinema || home) countries[country] = { cinema, home };
  }
  return countries;
}
````


- [ ] **Step 4: Check that everything passes**

Run: `pnpm vitest run src/lib/releases && pnpm test:db src/lib/releases`
Expected: all pass.

Run `pnpm typecheck` and `pnpm lint:ci`. Expected: no errors.

- [ ] **Step 5: Commit**

```bash
git add src/lib/releases
git commit -m "feat: fetch release dates from TMDB" -m "Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"
```

---

### Task 3: One rule for returning shows

Adds the single update that reopens returned shows and removes the old mechanism from three modules. Afterwards nothing reads or writes `next_episode_date`. The column stays in the schema for one release.

**Files:**
- Test: `src/lib/releases/progress.dbtest.ts`
- Test: `src/lib/releases/progress.test.ts`
- Create: `src/lib/releases/progress.ts`
- Test: `src/lib/releases/returning.dbtest.ts`
- Create: `src/lib/releases/returning.ts`
- Modify: `src/lib/activity/service.test.ts`
- Modify: `src/lib/activity/service.ts`
- Modify: `src/lib/content-status/enrichment.test.ts`
- Modify: `src/lib/content-status/service.test.ts`
- Modify: `src/lib/content-status/service.ts`
- Modify: `src/lib/content-status/types.ts`
- Modify: `src/lib/episodes/episodeUtils.test.ts`
- Modify: `src/lib/episodes/episodeUtils.ts`
- Modify: `src/lib/series-finale/aggregate.ts`

**Interfaces:**
- Consumes: Task 1's `episodeReleases` and fixtures.
- Produces:
  - `reopenReturnedShows(now?: Date): Promise<number>` from `@/lib/releases/returning`
  - `isCaughtUp(episodes, today): boolean` and `getEpisodeProgress(userId, showIds): Promise<Map<number, EpisodeProgress[]>>` from `@/lib/releases/progress`
  - `ContentStatusItem` no longer has `nextEpisodeDate`


- [ ] **Step 1: Write the failing tests**

Create `src/lib/releases/progress.dbtest.ts`:

````ts
import { beforeEach, describe, expect, it } from "vitest";

import { addEpisode, addUser, emptyDatabase, tick } from "@/test/db/fixtures";

import { getEpisodeProgress } from "./progress";

describe("getEpisodeProgress", () => {
  beforeEach(emptyDatabase);

  it("pairs each show's episodes with the user's own ticks", async () => {
    const user = await addUser();
    await addEpisode(1, 1, 1, "2027-01-01");
    await addEpisode(1, 1, 2, "2027-01-08");
    await addEpisode(1, 0, 1, "2027-01-08");
    await addEpisode(2, 1, 1, "2027-01-01");
    await tick(user, 1, 1, 1);
    await tick(await addUser(), 1, 1, 2);

    const progress = await getEpisodeProgress(user, [1]);

    expect([...progress.keys()]).toEqual([1]);
    expect(progress.get(1)).toHaveLength(2);
    expect(progress.get(1)).toEqual(
      expect.arrayContaining([
        { airDate: "2027-01-01", watched: true },
        { airDate: "2027-01-08", watched: false },
      ]),
    );
  });
});
````

Create `src/lib/releases/progress.test.ts`:

````ts
import { describe, expect, it, vi } from "vitest";

import { isCaughtUp } from "./progress";

vi.mock("../db", () => ({}));

const TODAY = "2027-01-10";
const episode = (airDate: string | null, watched = false) => ({
  airDate,
  watched,
});

describe("isCaughtUp", () => {
  it.each([
    ["every aired episode is ticked and another is due", [episode("2027-01-03", true), episode("2027-01-17")], true],
    ["an aired episode is not ticked", [episode("2027-01-03"), episode("2027-01-17")], false],
    ["one airs today", [episode("2027-01-10"), episode("2027-01-17")], false],
    ["nothing more is dated", [episode("2027-01-03", true), episode(null)], false],
    ["the show has yet to start", [episode("2027-01-17")], true],
    ["nothing is stored", [], false],
  ])("when %s", (_, episodes, caughtUp) => {
    expect(isCaughtUp(episodes, TODAY)).toBe(caughtUp);
  });
});
````

Create `src/lib/releases/returning.dbtest.ts`:

````ts
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";

import { db, userContentStatus, type WatchStatusEnum } from "@/lib/db";
import {
  addEpisode,
  addUser,
  emptyDatabase,
  follow,
  tick,
} from "@/test/db/fixtures";

import { reopenReturnedShows } from "./returning";

const SHOW = 100;
const COMPLETED = new Date("2027-01-01T12:00:00Z");
const NOW = new Date("2027-01-10T10:00:00Z");

async function statusOf(userId: string) {
  const [row] = await db
    .select()
    .from(userContentStatus)
    .where(eq(userContentStatus.userId, userId));
  return row!;
}

describe("reopenReturnedShows", () => {
  beforeEach(emptyDatabase);

  it("moves a completed show with a newly aired episode to Watching", async () => {
    const user = await addUser();
    await follow(user, SHOW, "tv", "completed", COMPLETED);
    await addEpisode(SHOW, 2, 1, "2027-01-10");

    expect(await reopenReturnedShows(NOW)).toBe(1);

    const row = await statusOf(user);
    expect(row.status).toBe("watching");
    expect(row.updatedAt).toEqual(NOW);
  });

  it.each([
    ["aired on the day it was completed", 2, "2027-01-01"],
    ["aired before it was completed", 2, "2026-12-31"],
    ["has not aired yet", 2, "2027-01-11"],
    ["has no date", 2, null],
    ["is a special", 0, "2027-01-10"],
  ])("leaves the show when the episode %s", async (_, season, airDate) => {
    const user = await addUser();
    await follow(user, SHOW, "tv", "completed", COMPLETED);
    await addEpisode(SHOW, season, 1, airDate);

    expect(await reopenReturnedShows(NOW)).toBe(0);
    expect((await statusOf(user)).status).toBe("completed");
  });

  it("ignores an episode the user has ticked, but not one they unticked", async () => {
    const ticked = await addUser();
    const unticked = await addUser();
    for (const user of [ticked, unticked])
      await follow(user, SHOW, "tv", "completed", COMPLETED);
    await addEpisode(SHOW, 2, 1, "2027-01-10");
    await tick(ticked, SHOW, 2, 1);
    await tick(unticked, SHOW, 2, 1, false);

    expect(await reopenReturnedShows(NOW)).toBe(1);
    expect((await statusOf(ticked)).status).toBe("completed");
    expect((await statusOf(unticked)).status).toBe("watching");
  });

  it.each<[WatchStatusEnum]>([["planning"], ["paused"], ["dropped"]])(
    "leaves a %s show alone",
    async (status) => {
      const user = await addUser();
      await follow(user, SHOW, "tv", status, COMPLETED);
      await addEpisode(SHOW, 2, 1, "2027-01-10");

      expect(await reopenReturnedShows(NOW)).toBe(0);
    },
  );

  it("leaves a film that shares the show's TMDB id", async () => {
    const user = await addUser();
    await follow(user, SHOW, "movie", "completed", COMPLETED);
    await addEpisode(SHOW, 2, 1, "2027-01-10");

    expect(await reopenReturnedShows(NOW)).toBe(0);
  });

  it("stays completed when completed again, until another episode airs", async () => {
    const user = await addUser();
    await follow(user, SHOW, "tv", "completed", new Date("2027-01-10T11:00Z"));
    await addEpisode(SHOW, 2, 1, "2027-01-10");
    await addEpisode(SHOW, 2, 2, "2027-01-17");

    expect(await reopenReturnedShows(new Date("2027-01-16T10:00Z"))).toBe(0);
    expect(await reopenReturnedShows(new Date("2027-01-17T10:00Z"))).toBe(1);
  });

  it("uses each user's own calendar day", async () => {
    // 23:30 UTC on the 9th: the 10th in Brisbane, still the 9th in New York.
    const now = new Date("2027-01-09T23:30:00Z");
    const brisbane = await addUser({ timezone: "Australia/Brisbane" });
    const newYork = await addUser({ timezone: "America/New_York" });
    for (const user of [brisbane, newYork])
      await follow(user, SHOW, "tv", "completed", COMPLETED);
    await addEpisode(SHOW, 2, 1, "2027-01-10");

    expect(await reopenReturnedShows(now)).toBe(1);
    expect((await statusOf(brisbane)).status).toBe("watching");
    expect((await statusOf(newYork)).status).toBe("completed");
  });

  it("treats an unknown time zone as UTC instead of failing for everyone", async () => {
    const user = await addUser({ timezone: "Mars/Olympus_Mons" });
    await follow(user, SHOW, "tv", "completed", COMPLETED);
    await addEpisode(SHOW, 2, 1, "2027-01-10");

    expect(await reopenReturnedShows(NOW)).toBe(1);
  });

  it("does nothing the second time", async () => {
    const user = await addUser();
    await follow(user, SHOW, "tv", "completed", COMPLETED);
    await addEpisode(SHOW, 2, 1, "2027-01-10");

    expect(await reopenReturnedShows(NOW)).toBe(1);
    expect(await reopenReturnedShows(NOW)).toBe(0);
  });
});
````

Apply:

````diff
diff --git a/src/lib/activity/service.test.ts b/src/lib/activity/service.test.ts
index 9af7478..3b59615 100644
--- a/src/lib/activity/service.test.ts
+++ b/src/lib/activity/service.test.ts
@@ -53,6 +53,7 @@ vi.mock("../db", () => {
   const showSchedules = {} as any;
   const userContentStatus = {} as any;
   const episodeWatchStatus = {} as any;
+  const episodeReleases = {} as any;
   const activityFeed = {} as any;
   const ContentType = { TV: "tv" } as any;
 
@@ -63,6 +64,7 @@ vi.mock("../db", () => {
     listCollaborators,
     showSchedules,
     userContentStatus,
+    episodeReleases,
     episodeWatchStatus,
     activityFeed,
     ContentType,
@@ -243,14 +245,16 @@ describe("activity service", () => {
 
   it("builds upcoming list and skips shows already watched today", async () => {
     const upcomingRows = [
-      { tmdbId: 300, scheduleId: "s1", status: "watching", nextEpisodeDate: null },
-      { tmdbId: 400, scheduleId: "s2", status: "planning", nextEpisodeDate: null },
+      { tmdbId: 300, scheduleId: "s1", status: "watching" },
+      { tmdbId: 400, scheduleId: "s2", status: "planning" },
     ];
     (db as any).__setMockResults([
       // activities
       [],
       // upcoming rows
       upcomingRows,
+      // stored episodes: none known for either show
+      [],
       // watchedToday rows -> skip tmdbId 300
       [{ tmdbId: 300 }],
     ]);
@@ -268,17 +272,13 @@ describe("activity service", () => {
     expect(getCachedContent as any).not.toHaveBeenCalled();
   });
 
-  it("skips upcoming suggestions when the next episode is known but not aired yet", async () => {
-    const futureDate = new Date("2999-01-01T00:00:00Z");
+  it("hides a scheduled show once the user is caught up with it", async () => {
     (db as any).__setMockResults([
       [],
+      [{ tmdbId: 500, scheduleId: "s3", status: "watching" }],
       [
-        {
-          tmdbId: 500,
-          scheduleId: "s3",
-          status: "watching",
-          nextEpisodeDate: futureDate,
-        },
+        { tmdbId: 500, airDate: "2020-01-01", watched: true },
+        { tmdbId: 500, airDate: "2999-01-01", watched: null },
       ],
     ]);
 
@@ -289,20 +289,14 @@ describe("activity service", () => {
     expect(getCachedContent as any).not.toHaveBeenCalled();
   });
 
-  it("treats next episode dates using the user's local calendar day", async () => {
+  it("shows a scheduled show on the day its episode airs where the user is", async () => {
     vi.useFakeTimers();
-    vi.setSystemTime(new Date("2025-01-01T12:00:00Z"));
+    vi.setSystemTime(new Date("2025-01-02T12:00:00Z"));
 
     (db as any).__setMockResults([
       [],
-      [
-        {
-          tmdbId: 600,
-          scheduleId: "s4",
-          status: "watching",
-          nextEpisodeDate: new Date("2025-01-02T00:00:00Z"),
-        },
-      ],
+      [{ tmdbId: 600, scheduleId: "s4", status: "watching" }],
+      [{ tmdbId: 600, airDate: "2025-01-02", watched: null }],
       [],
     ]);
 
@@ -311,9 +305,7 @@ describe("activity service", () => {
     });
 
     if (typeof res === "string") throw new Error("unexpected error");
-    expect(res.upcoming).toHaveLength(1);
-    expect(res.upcoming[0]!.tmdbId).toBe(600);
-    expect(getAllCachedContent as any).toHaveBeenCalledTimes(1);
+    expect(res.upcoming.map((show) => show.tmdbId)).toEqual([600]);
   });
 
   // LOGIC-12
diff --git a/src/lib/content-status/enrichment.test.ts b/src/lib/content-status/enrichment.test.ts
index 4c9b3f7..f8a41d5 100644
--- a/src/lib/content-status/enrichment.test.ts
+++ b/src/lib/content-status/enrichment.test.ts
@@ -1,46 +1,15 @@
 import { beforeEach, describe, expect, it, vi } from "vitest";
 
-// A COMPLETED TV show whose next episode has aired is promoted back to
-// `watching` by an UPDATE that runs *after* a TMDB round trip. If the user
-// clears their status during that round trip the UPDATE matches no rows, and
-// these tests pin what happens then. The mock therefore only needs to answer a
-// short, ordered queue of statements.
-vi.mock("@/lib/db", () => {
-  // CONSTRAINT: one shared FIFO, consumed at `await` time, plus one shared
-  // `chain` object across select/update/insert. That is only deterministic while
-  // at most ONE path in a given test actually touches the database. The batch
-  // test below satisfies this because its second show has status `watching` and
-  // returns before any query.
-  //
-  // If you add a second DB-touching show to a batch test, `Promise.all`
-  // interleaving will make queue consumption order-dependent and the failure
-  // will look like flake rather than a mock limitation. Key results by statement
-  // before doing that.
-  const resultsQueue: any[] = [];
+const rows = vi.hoisted(() => ({ statuses: [] as unknown[] }));
 
+vi.mock("@/lib/db", () => {
   const chain: any = {
     from: () => chain,
     where: () => chain,
-    limit: () => Promise.resolve(resultsQueue.shift() ?? []),
-    set: () => chain,
-    values: () => chain,
-    returning: () => Promise.resolve(resultsQueue.shift() ?? []),
-    then: (resolve: any) =>
-      Promise.resolve(resultsQueue.shift() ?? []).then(resolve),
-  };
-
-  const db: any = {
-    select: vi.fn(() => chain),
-    insert: vi.fn(() => chain),
-    update: vi.fn(() => chain),
-    delete: vi.fn(() => chain),
-  };
-  db.__setMockResults = (arr: any[]) => {
-    resultsQueue.length = 0;
-    resultsQueue.push(...arr);
+    limit: async () => rows.statuses,
+    then: (resolve: any) => Promise.resolve(rows.statuses).then(resolve),
   };
-
-  return { db };
+  return { db: { select: vi.fn(() => chain), update: vi.fn(() => chain) } };
 });
 
 vi.mock("@/lib/activity/activityUtils", () => ({
@@ -48,159 +17,53 @@ vi.mock("@/lib/activity/activityUtils", () => ({
 }));
 
 vi.mock("@/lib/tmdb/client", () => ({
-  tmdbClient: {
-    getMovieDetails: vi.fn(),
-    getTVShowDetails: vi.fn(),
-  },
-}));
-
-vi.mock("@/lib/db/schema", () => ({
-  userContentStatus: {
-    userId: "userContentStatus.userId",
-    tmdbId: "userContentStatus.tmdbId",
-    contentType: "userContentStatus.contentType",
-    status: "userContentStatus.status",
-    nextEpisodeDate: "userContentStatus.nextEpisodeDate",
-    updatedAt: "userContentStatus.updatedAt",
-  } as any,
-  episodeWatchStatus: {
-    userId: "episodeWatchStatus.userId",
-    tmdbId: "episodeWatchStatus.tmdbId",
-    seasonNumber: "episodeWatchStatus.seasonNumber",
-    episodeNumber: "episodeWatchStatus.episodeNumber",
-    watched: "episodeWatchStatus.watched",
-  } as any,
-  showSchedules: {} as any,
-  activityFeed: {} as any,
-  ActivityType: { STATUS_CHANGED: "status_changed" } as const,
-  ContentType: { MOVIE: "movie", TV: "tv" } as const,
-  WatchStatus: {
-    PLANNING: "planning",
-    WATCHING: "watching",
-    PAUSED: "paused",
-    COMPLETED: "completed",
-    DROPPED: "dropped",
-  } as const,
-  TVWatchStatus: {
-    PLANNING: "planning",
-    WATCHING: "watching",
-    PAUSED: "paused",
-    COMPLETED: "completed",
-    DROPPED: "dropped",
-  } as const,
+  tmdbClient: { getMovieDetails: vi.fn(), getTVShowDetails: vi.fn() },
 }));
 
 import { db } from "@/lib/db";
-import { userContentStatus } from "@/lib/db/schema";
 import { tmdbClient } from "@/lib/tmdb/client";
 
 import {
   enrichAllWithContentStatus,
   enrichWithContentStatus,
+  mapAllWithContentStatus,
 } from "./service";
 
-describe("status enrichment when the status row disappears mid-request", () => {
-  const userId = "u1";
-  const aired = new Date("2025-01-01T00:00:00Z");
-
-  const show = (tmdbId: number) =>
-    ({
-      tmdbId,
-      contentType: "tv",
-      title: `Show ${tmdbId}`,
-      overview: "",
-      posterPath: null,
-      backdropPath: null,
-      releaseDate: aired.toISOString(),
-      voteAverage: 0,
-      voteCount: 0,
-      popularity: 0,
-      genreIds: [],
-      adult: null,
-      watchStatus: null,
-      statusUpdatedAt: null,
-    }) as any;
-
-  // A completed show with a next-episode date already in the past: the shape
-  // that sends both enrich paths down the promote-to-watching branch.
-  const completedStatusRow = (tmdbId: number) => ({
-    id: `cs${tmdbId}`,
-    userId,
-    tmdbId,
-    contentType: "tv",
-    status: "completed",
-    nextEpisodeDate: new Date("2020-01-01T00:00:00Z"),
-    createdAt: aired,
-    updatedAt: aired,
-  });
-
+const updatedAt = new Date("2025-01-01T00:00:00Z");
+const completed = {
+  tmdbId: 1,
+  contentType: "tv",
+  status: "completed",
+  // Left over from the mechanism `reopenReturnedShows` replaced.
+  nextEpisodeDate: new Date("2020-01-01T00:00:00Z"),
+  updatedAt,
+};
+const content = { tmdbId: 1, contentType: "tv", watchStatus: null } as any;
+
+describe("adding statuses to titles", () => {
   beforeEach(() => {
-    (db as any).__setMockResults([]);
-    (tmdbClient.getTVShowDetails as any).mockReset();
-    (tmdbClient.getTVShowDetails as any).mockResolvedValue({
-      id: 1,
-      name: "Show",
-      poster_path: null,
-      last_episode_to_air: { season_number: 1, episode_number: 2 },
-    });
-  });
-
-  it("leaves the item unenriched instead of throwing", async () => {
-    (db as any).__setMockResults([
-      // status lookup for the batch
-      [completedStatusRow(1)],
-      // last aired episode is not marked watched
-      [],
-      // the promote-to-watching UPDATE matches nothing: status was cleared
-      [],
-    ]);
-
-    const result = await enrichAllWithContentStatus([show(1)], userId);
-
-    expect(result).toHaveLength(1);
-    expect(result[0]!.tmdbId).toBe(1);
-    expect(result[0]!.watchStatus).toBeNull();
-
-    // Without this, a refactor that stopped issuing the promote-to-watching
-    // UPDATE altogether would still satisfy the assertions above -- the test
-    // would be pinning "no status" rather than "the UPDATE ran and matched
-    // nothing", which is a different thing.
-    expect(db.update).toHaveBeenCalledWith(userContentStatus);
+    rows.statuses = [completed];
   });
 
-  it("still enriches the other items in the same batch", async () => {
-    // Regression guard for the real damage: enrichAllWithContentStatus awaits
-    // these inside a Promise.all, so one show throwing used to reject the whole
-    // batch and lose the statuses of every unrelated item in the response.
-    (db as any).__setMockResults([
-      [completedStatusRow(1), { ...completedStatusRow(2), status: "watching" }],
-      [],
-      [],
-    ]);
-
-    const result = await enrichAllWithContentStatus(
-      [show(1), show(2)],
-      userId
-    );
-
-    expect(result).toHaveLength(2);
-    const watching = result.find((item) => item.tmdbId === 2);
-    expect(watching?.watchStatus).toBe("watching");
+  it.each([
+    ["a list", async () => (await enrichAllWithContentStatus([content], "u1"))[0]],
+    ["one title", () => enrichWithContentStatus(content, "u1")],
+    [
+      "TMDB results",
+      async () =>
+        (await mapAllWithContentStatus([{ id: 1, name: "Show" } as any], "u1"))[0],
+    ],
+  ])("reads the stored status for %s, writing nothing", async (_, read) => {
+    expect(await read()).toMatchObject({
+      watchStatus: "completed",
+      statusUpdatedAt: updatedAt.toISOString(),
+    });
+    expect(tmdbClient.getTVShowDetails).not.toHaveBeenCalled();
+    expect(db.update).not.toHaveBeenCalled();
   });
 
-  it("returns the content untouched from the single-item path too", async () => {
-    (db as any).__setMockResults([
-      // enrichWithContentStatus' own status lookup (.limit(1))
-      [completedStatusRow(3)],
-      // last aired episode not watched
-      [],
-      // UPDATE matches nothing
-      [],
-    ]);
-
-    const result = await enrichWithContentStatus(show(3), userId);
-
-    expect(result.tmdbId).toBe(3);
-    expect(result.watchStatus).toBeNull();
+  it("leaves a title with no status as it was", async () => {
+    rows.statuses = [];
+    expect(await enrichAllWithContentStatus([content], "u1")).toEqual([content]);
   });
 });
diff --git a/src/lib/content-status/service.test.ts b/src/lib/content-status/service.test.ts
index 3b5d10b..a1b1417 100644
--- a/src/lib/content-status/service.test.ts
+++ b/src/lib/content-status/service.test.ts
@@ -180,7 +180,6 @@ describe("content-status service", () => {
         tmdbId: 10,
         contentType: "movie",
         status: "completed",
-        nextEpisodeDate: null,
         createdAt: now,
         updatedAt: now,
       },
@@ -246,7 +245,6 @@ describe("content-status service", () => {
         tmdbId: 20,
         contentType: "tv",
         status: "watching",
-        nextEpisodeDate: null,
         createdAt: now,
         updatedAt: now,
       },
@@ -268,14 +266,12 @@ describe("content-status service", () => {
         tmdbId: 21,
         contentType: "tv",
         status: "watching",
-        nextEpisodeDate: "2025-02-01T00:00:00.000Z",
         createdAt: "2025-01-01T00:00:00.000Z",
         updatedAt: "2025-01-02T00:00:00.000Z",
       },
     ];
     (db as any).__setMockResults([row]);
     const res = await getContentStatus(userId, 21, "tv");
-    expect(res.status?.nextEpisodeDate).toBe("2025-02-01T00:00:00.000Z");
     expect(res.status?.createdAt).toBe("2025-01-01T00:00:00.000Z");
     expect(res.status?.updatedAt).toBe("2025-01-02T00:00:00.000Z");
   });
@@ -288,14 +284,13 @@ describe("content-status service", () => {
         tmdbId: 22,
         contentType: "tv",
         status: "watching",
-        nextEpisodeDate: now,
         createdAt: now,
         updatedAt: now,
       },
     ];
     (db as any).__setMockResults([row]);
     const res = await getContentStatus(userId, 22, "tv");
-    expect(res.status?.nextEpisodeDate).toBe("2025-01-01T00:00:00.000Z");
+    expect(res.status?.updatedAt).toBe("2025-01-01T00:00:00.000Z");
   });
 
   it("updateContentStatus returns notFound when missing", async () => {
diff --git a/src/lib/episodes/episodeUtils.test.ts b/src/lib/episodes/episodeUtils.test.ts
index d80ede7..60a9035 100644
--- a/src/lib/episodes/episodeUtils.test.ts
+++ b/src/lib/episodes/episodeUtils.test.ts
@@ -146,7 +146,6 @@ vi.mock("../db", () => {
     tmdbId: "tmdbId",
     contentType: "contentType",
     status: "status",
-    nextEpisodeDate: "nextEpisodeDate",
   } as any;
   const users = {} as any;
   const WatchStatus = {
@@ -276,7 +275,7 @@ describe("episodeUtils.updateTVShowStatus", () => {
     nextEpisodeDate.setDate(nextEpisodeDate.getDate() + 7);
 
     (db as any).__setMockResults([
-      [{ status: WatchStatus.WATCHING, nextEpisodeDate: null }],
+      [{ status: WatchStatus.WATCHING }],
       TIMEZONE_ROW,
       [
         { seasonNumber: 1, episodeNumber: 1 },
@@ -305,23 +304,12 @@ describe("episodeUtils.updateTVShowStatus", () => {
 
     expect(result).toBeNull();
     expect((db as any).__getDeleteCalls()).toHaveLength(0);
-    expect((db as any).__getUpdateCalls()).toHaveLength(1);
-    expect((db as any).__getUpdateCalls()[0].payload).toEqual({
-      nextEpisodeDate,
-    });
+    expect((db as any).__getUpdateCalls()).toHaveLength(0);
   });
 
   it("does not mark a show completed when earlier aired episodes are still unwatched", async () => {
-    const existingNextEpisodeDate = new Date();
-    existingNextEpisodeDate.setDate(existingNextEpisodeDate.getDate() + 5);
-
     (db as any).__setMockResults([
-      [
-        {
-          status: WatchStatus.WATCHING,
-          nextEpisodeDate: existingNextEpisodeDate,
-        },
-      ],
+      [{ status: WatchStatus.WATCHING }],
       TIMEZONE_ROW,
       [{ seasonNumber: 1, episodeNumber: 2 }],
       undefined,
@@ -345,15 +333,12 @@ describe("episodeUtils.updateTVShowStatus", () => {
 
     expect(result).toBeNull();
     expect((db as any).__getDeleteCalls()).toHaveLength(0);
-    expect((db as any).__getUpdateCalls()).toHaveLength(1);
-    expect((db as any).__getUpdateCalls()[0].payload).toEqual({
-      nextEpisodeDate: null,
-    });
+    expect((db as any).__getUpdateCalls()).toHaveLength(0);
   });
 
   it("marks a show completed only when all aired episodes are watched and no near-term episode is known", async () => {
     (db as any).__setMockResults([
-      [{ status: WatchStatus.WATCHING, nextEpisodeDate: null }],
+      [{ status: WatchStatus.WATCHING }],
       TIMEZONE_ROW,
       [
         { seasonNumber: 1, episodeNumber: 1 },
@@ -384,14 +369,13 @@ describe("episodeUtils.updateTVShowStatus", () => {
     expect((db as any).__getUpdateCalls()).toHaveLength(1);
     expect((db as any).__getUpdateCalls()[0].payload).toMatchObject({
       status: WatchStatus.COMPLETED,
-      nextEpisodeDate: null,
     });
   });
 
   // LOGIC-01
   it("does not complete a season-0 show whose specials are unwatched", async () => {
     (db as any).__setMockResults([
-      [{ status: "planning", nextEpisodeDate: null }],
+      [{ status: "planning" }],
       TIMEZONE_ROW,
       // nothing watched at all
       [],
@@ -428,7 +412,7 @@ describe("episodeUtils.updateTVShowStatus", () => {
   // LOGIC-01
   it("clamps a negative last-aired season number instead of fetching it verbatim", async () => {
     (db as any).__setMockResults([
-      [{ status: "planning", nextEpisodeDate: null }],
+      [{ status: "planning" }],
       TIMEZONE_ROW,
       [],
       undefined,
@@ -457,7 +441,7 @@ describe("episodeUtils.updateTVShowStatus", () => {
   // LOGIC-01
   it("does not complete a show when TMDB returns no episodes for its seasons", async () => {
     (db as any).__setMockResults([
-      [{ status: "planning", nextEpisodeDate: null }],
+      [{ status: "planning" }],
       TIMEZONE_ROW,
       [],
       undefined,
@@ -481,7 +465,7 @@ describe("episodeUtils.updateTVShowStatus", () => {
   // LOGIC-02
   it("downgrades a completed show back to watching when an episode is un-marked", async () => {
     (db as any).__setMockResults([
-      [{ status: WatchStatus.COMPLETED, nextEpisodeDate: null }],
+      [{ status: WatchStatus.COMPLETED }],
       TIMEZONE_ROW,
       // The finale was just un-marked, so only episode 1 remains watched.
       [{ seasonNumber: 1, episodeNumber: 1 }],
@@ -519,7 +503,7 @@ describe("episodeUtils.updateTVShowStatus", () => {
     "leaves a %s show alone when an episode is un-marked",
     async (status) => {
       (db as any).__setMockResults([
-        [{ status, nextEpisodeDate: null }],
+        [{ status }],
         TIMEZONE_ROW,
         [{ seasonNumber: 1, episodeNumber: 1 }],
         undefined,
@@ -551,45 +535,34 @@ describe("episodeUtils.updateTVShowStatus", () => {
     },
   );
 
-  // LOGIC-02: only the status is pinned; the schedule hint still refreshes.
-  it("still refreshes nextEpisodeDate for a dropped show without re-opening it", async () => {
-    const staleNextEpisodeDate = new Date("2026-01-01T00:00:00Z");
-
+  // `reopenReturnedShows` brings these back once the next episode airs.
+  it("completes a show whose next episode is more than a month away", async () => {
+    const nextYear = new Date();
+    nextYear.setFullYear(nextYear.getFullYear() + 1);
     (db as any).__setMockResults([
-      [{ status: WatchStatus.DROPPED, nextEpisodeDate: staleNextEpisodeDate }],
+      [{ status: WatchStatus.WATCHING }],
       TIMEZONE_ROW,
       [{ seasonNumber: 1, episodeNumber: 1 }],
       undefined,
+      [],
     ]);
-
     (tmdbClient.getTVShowDetails as any).mockResolvedValue({
-      last_episode_to_air: {
-        season_number: 1,
-        episode_number: 2,
-      },
-      next_episode_to_air: null,
+      last_episode_to_air: { season_number: 1, episode_number: 1 },
+      next_episode_to_air: { air_date: nextYear.toISOString().slice(0, 10) },
     });
     (tmdbClient.getTVSeasonDetails as any).mockResolvedValue({
-      episodes: [
-        { episode_number: 1, air_date: "2024-01-01" },
-        { episode_number: 2, air_date: "2024-01-08" },
-      ],
+      episodes: [{ episode_number: 1, air_date: "2024-01-01" }],
     });
 
-    const result = await updateTVShowStatus("u1", 100, 1, 2, false);
-
-    expect(result).toBeNull();
-    expect((db as any).__getUpdateCalls()).toHaveLength(1);
-    expect((db as any).__getUpdateCalls()[0].payload).toEqual({
-      nextEpisodeDate: null,
-    });
-    expect(syncStatusToCollaborators as any).not.toHaveBeenCalled();
+    expect(await updateTVShowStatus("u1", 100, 1, 1, true)).toBe(
+      WatchStatus.COMPLETED,
+    );
   });
 
   // Pre-existing behaviour: actually watching something resumes a dropped show.
   it("resumes a dropped show when an episode is marked watched", async () => {
     (db as any).__setMockResults([
-      [{ status: WatchStatus.DROPPED, nextEpisodeDate: null }],
+      [{ status: WatchStatus.DROPPED }],
       TIMEZONE_ROW,
       [{ seasonNumber: 1, episodeNumber: 1 }],
       undefined,
@@ -639,7 +612,7 @@ describe("episodeUtils.updateTVShowStatus", () => {
 
     try {
       (db as any).__setMockResults([
-        [{ status: WatchStatus.WATCHING, nextEpisodeDate: null }],
+        [{ status: WatchStatus.WATCHING }],
         [{ timezone: "Pacific/Auckland" }],
         // only the first episode is watched
         [{ seasonNumber: 1, episodeNumber: 1 }],
@@ -681,7 +654,7 @@ describe("episodeUtils.updateTVShowStatus when TMDB fails", () => {
 
   it("leaves the show status alone when the season fetch fails", async () => {
     (db as any).__setMockResults([
-      [{ status: WatchStatus.WATCHING, nextEpisodeDate: null }],
+      [{ status: WatchStatus.WATCHING }],
       TIMEZONE_ROW,
       [{ seasonNumber: 1, episodeNumber: 1 }],
     ]);
@@ -722,7 +695,6 @@ describe("episodeUtils.updateTVShowStatus when TMDB fails", () => {
     expect(insertCalls).toHaveLength(1);
     expect(insertCalls[0].payload).toMatchObject({
       status: WatchStatus.WATCHING,
-      nextEpisodeDate: null,
     });
     expect((db as any).__getDeleteCalls()).toHaveLength(0);
   });
@@ -744,7 +716,7 @@ describe("episode writes when TMDB fails", () => {
       // collaborator sync: no sync-enabled lists
       [],
       // updateTVShowStatus: content status lookup
-      [{ status: WatchStatus.WATCHING, nextEpisodeDate: null }],
+      [{ status: WatchStatus.WATCHING }],
       TIMEZONE_ROW,
     ]);
 
@@ -774,7 +746,7 @@ describe("episode writes when TMDB fails", () => {
       // activity insert
       undefined,
       // updateTVShowStatus: content status lookup
-      [{ status: WatchStatus.WATCHING, nextEpisodeDate: null }],
+      [{ status: WatchStatus.WATCHING }],
       // progress state: watched episodes
       [
         { seasonNumber: 1, episodeNumber: 1 },
@@ -886,7 +858,7 @@ describe("episodeUtils.batchUpdateEpisodes", () => {
       // activity insert
       undefined,
       // updateTVShowStatus: content status lookup
-      [{ status: WatchStatus.WATCHING, nextEpisodeDate: null }],
+      [{ status: WatchStatus.WATCHING }],
       // progress state: watched episodes
       [
         { seasonNumber: 1, episodeNumber: 1 },
@@ -952,7 +924,7 @@ describe("episodeUtils.batchUpdateEpisodes", () => {
       [],
       undefined,
       // updateTVShowStatus: the show is currently completed
-      [{ status: WatchStatus.COMPLETED, nextEpisodeDate: null }],
+      [{ status: WatchStatus.COMPLETED }],
       // nothing is watched any more
       [],
       undefined,
@@ -995,7 +967,7 @@ describe("episodeUtils.batchUpdateEpisodes", () => {
       // a mixed batch emits one summary row per direction
       undefined,
       undefined,
-      [{ status: WatchStatus.WATCHING, nextEpisodeDate: null }],
+      [{ status: WatchStatus.WATCHING }],
       [
         { seasonNumber: 1, episodeNumber: 1 },
         { seasonNumber: 1, episodeNumber: 2 },
@@ -1038,7 +1010,7 @@ describe("episodeUtils.batchUpdateEpisodes", () => {
       [],
       undefined,
       undefined,
-      [{ status: WatchStatus.WATCHING, nextEpisodeDate: null }],
+      [{ status: WatchStatus.WATCHING }],
       [
         { seasonNumber: 1, episodeNumber: 1 },
         { seasonNumber: 1, episodeNumber: 2 },
@@ -1108,7 +1080,7 @@ describe("episodeUtils.batchUpdateEpisodes", () => {
         // activity insert
         undefined,
         // updateTVShowStatus: content status lookup
-        [{ status: WatchStatus.WATCHING, nextEpisodeDate: null }],
+        [{ status: WatchStatus.WATCHING }],
         // progress state: only one episode is actually watched, so nothing
         // else about the show changes
         [{ seasonNumber: 1, episodeNumber: 1 }],
````

- [ ] **Step 2: Check that they fail**

Run: `pnpm vitest run src/lib/releases src/lib/content-status src/lib/episodes src/lib/activity; pnpm test:db src/lib/releases`
Expected: the new files fail to import. In the existing suites, six tests fail: three about reading a stored status without writing, one about not storing a date, and two about today's scheduled shows.

- [ ] **Step 3: Write the code**

Create `src/lib/releases/progress.ts`:

````ts
import { and, eq, gte, inArray } from "drizzle-orm";

import { db, episodeReleases, episodeWatchStatus } from "../db";

export interface EpisodeProgress {
  airDate: string | null;
  watched: boolean;
}

/**
 * True when there is nothing to watch yet: every aired episode is ticked and
 * another is dated after today. With no dates, false.
 */
export function isCaughtUp(
  episodes: EpisodeProgress[],
  today: string,
): boolean {
  let hasNext = false;
  for (const { airDate, watched } of episodes) {
    if (!airDate) continue;
    if (airDate > today) hasNext = true;
    else if (!watched) return false;
  }
  return hasNext;
}

/** Each show's stored episodes and whether the user has ticked them. */
export async function getEpisodeProgress(
  userId: string,
  showIds: number[],
): Promise<Map<number, EpisodeProgress[]>> {
  const progress = new Map<number, EpisodeProgress[]>();
  if (showIds.length === 0) return progress;

  const rows = await db
    .select({
      tmdbId: episodeReleases.tmdbId,
      airDate: episodeReleases.airDate,
      watched: episodeWatchStatus.watched,
    })
    .from(episodeReleases)
    .leftJoin(
      episodeWatchStatus,
      and(
        eq(episodeWatchStatus.userId, userId),
        eq(episodeWatchStatus.tmdbId, episodeReleases.tmdbId),
        eq(episodeWatchStatus.seasonNumber, episodeReleases.seasonNumber),
        eq(episodeWatchStatus.episodeNumber, episodeReleases.episodeNumber),
      ),
    )
    .where(
      and(
        inArray(episodeReleases.tmdbId, showIds),
        gte(episodeReleases.seasonNumber, 1),
      ),
    );

  for (const { tmdbId, airDate, watched } of rows) {
    const episodes = progress.get(tmdbId) ?? [];
    episodes.push({ airDate, watched: watched ?? false });
    progress.set(tmdbId, episodes);
  }
  return progress;
}
````

Create `src/lib/releases/returning.ts`:

````ts
import { sql } from "drizzle-orm";

import { ContentType, db, WatchStatus } from "@/lib/db";

/**
 * Moves every completed show that has returned back to Watching: one with an
 * episode that aired after the day it was completed, on or before today, which
 * the user has not ticked. Days are the user's own.
 *
 * The only place a returning show is detected. Returns how many moved.
 */
export async function reopenReturnedShows(now = new Date()): Promise<number> {
  const instant = sql`${now.toISOString()}::timestamptz`;

  // Postgres rejects a zone it does not know, and one stale profile must not
  // fail the update for everyone.
  const reopened = await db.execute(sql`
    with viewers as materialized (
      select u.id, coalesce(z.name, 'UTC') as zone
      from users u
      left join pg_timezone_names z on z.name = u.timezone
    )
    update user_content_status s
    set status = ${WatchStatus.WATCHING}, updated_at = ${instant}
    from viewers v
    where v.id = s.user_id
      and s.content_type = ${ContentType.TV}
      and s.status = ${WatchStatus.COMPLETED}
      and exists (
        select 1
        from episode_releases e
        where e.tmdb_id = s.tmdb_id
          and e.season_number >= 1
          and e.air_date > (s.updated_at at time zone v.zone)::date
          and e.air_date <= (${instant} at time zone v.zone)::date
          and not exists (
            select 1
            from episode_watch_status w
            where w.user_id = s.user_id
              and w.tmdb_id = e.tmdb_id
              and w.season_number = e.season_number
              and w.episode_number = e.episode_number
              and w.watched
          )
      )
    returning s.id
  `);

  return reopened.length;
}
````

Apply:

````diff
diff --git a/src/lib/activity/service.ts b/src/lib/activity/service.ts
index e6b9760..0628b09 100644
--- a/src/lib/activity/service.ts
+++ b/src/lib/activity/service.ts
@@ -20,6 +20,7 @@ import {
   userContentStatus,
   users,
 } from "../db";
+import { getEpisodeProgress, isCaughtUp } from "../releases/progress";
 import { getTimezoneDateKey, resolveTimeZone } from "../time";
 import { getAllCachedContent, getCachedContent } from "../tmdb/cache-utils";
 import type {
@@ -209,7 +210,6 @@ export async function listActivityTimeline(
       scheduleId: showSchedules.id,
       status: userContentStatus.status,
       statusUpdatedAt: userContentStatus.updatedAt,
-      nextEpisodeDate: userContentStatus.nextEpisodeDate,
     })
     .from(showSchedules)
     .innerJoin(
@@ -225,10 +225,12 @@ export async function listActivityTimeline(
     );
 
   const todayKey = getTimezoneDateKey(new Date(), timeZone);
+  const progress = await getEpisodeProgress(
+    userId,
+    upcomingRows.map((row) => row.tmdbId)
+  );
   const candidateUpcomingRows = upcomingRows.filter(
-    (row) =>
-      !row.nextEpisodeDate ||
-      getTimezoneDateKey(row.nextEpisodeDate, timeZone) <= todayKey
+    (row) => !isCaughtUp(progress.get(row.tmdbId) ?? [], todayKey)
   );
 
   let watchedTodayTmdbIds = new Set<number>();
diff --git a/src/lib/content-status/service.ts b/src/lib/content-status/service.ts
index 5f5578a..aa4fe46 100644
--- a/src/lib/content-status/service.ts
+++ b/src/lib/content-status/service.ts
@@ -8,12 +8,10 @@ import {
   ActivityType,
   ContentType,
   ContentTypeEnum,
-  episodeWatchStatus,
   showSchedules,
   TVWatchStatus,
   UserContentStatus,
   userContentStatus,
-  WatchStatus,
   WatchStatusEnum,
 } from "@/lib/db/schema";
 import {
@@ -46,7 +44,6 @@ interface ContentStatusRow {
   tmdbId: number;
   contentType: string;
   status: string;
-  nextEpisodeDate?: Date | string | null;
   createdAt?: Date | string | null;
   updatedAt?: Date | string | null;
 }
@@ -63,9 +60,6 @@ function mapRow(row: ContentStatusRow): ContentStatusItem {
     // Both columns are varchars, so the row type cannot narrow them for us.
     contentType: row.contentType as ContentStatusItem["contentType"],
     status: row.status as ContentStatusItem["status"],
-    nextEpisodeDate: row.nextEpisodeDate
-      ? toIsoString(row.nextEpisodeDate)
-      : null,
     createdAt: row.createdAt ? toIsoString(row.createdAt) : undefined,
     updatedAt: row.updatedAt ? toIsoString(row.updatedAt) : undefined,
   };
@@ -385,50 +379,34 @@ export async function mapAllWithContentStatus(
     statusMap.set(`${status.tmdbId}-${status.contentType}`, status);
   }
 
-  return Promise.all(
-    contentsWithType.map(async ({ content, contentType }) => {
-      const statusData = statusMap.get(`${content.id}-${contentType}`);
-
-      if (!statusData) {
-        return mapContentToDomainModel(
-          content,
-          contentType as ContentTypeEnum,
-          null,
-          null
-        );
-      }
-
-      if (
-        contentType === ContentType.TV &&
-        statusData.status === WatchStatus.COMPLETED &&
-        statusData.nextEpisodeDate &&
-        new Date(statusData.nextEpisodeDate) < new Date()
-      ) {
-        return mapTVShowWithNewEpisode(
-          content as TMDBTVShow,
-          userId,
-          statusData.updatedAt
-        );
-      }
+  return contentsWithType.map(({ content, contentType }) => {
+    const statusData = statusMap.get(`${content.id}-${contentType}`);
 
+    if (!statusData) {
       return mapContentToDomainModel(
         content,
         contentType as ContentTypeEnum,
-        statusData.status as WatchStatusEnum,
-        statusData.updatedAt
+        null,
+        null
       );
-    })
-  );
+    }
+
+    return mapContentToDomainModel(
+      content,
+      contentType as ContentTypeEnum,
+      statusData.status as WatchStatusEnum,
+      statusData.updatedAt
+    );
+  });
 }
 
 export async function enrichWithContentStatus(
   content: TMDBContent,
   userId: string
 ): Promise<TMDBContent> {
-  let [statusData] = await db
+  const [statusData] = await db
     .select({
       status: userContentStatus.status,
-      nextEpisodeDate: userContentStatus.nextEpisodeDate,
       updatedAt: userContentStatus.updatedAt,
     })
     .from(userContentStatus)
@@ -445,14 +423,6 @@ export async function enrichWithContentStatus(
     return content;
   }
 
-  if (
-    content.contentType === ContentType.TV &&
-    statusData.status === WatchStatus.COMPLETED &&
-    statusData.nextEpisodeDate &&
-    statusData.nextEpisodeDate < new Date()
-  ) {
-    return enrichTVShowWithNewEpisode(content, userId, statusData.updatedAt);
-  }
   return {
     ...content,
     watchStatus: statusData.status as WatchStatusEnum,
@@ -507,193 +477,21 @@ export async function enrichAllWithContentStatus(
     statusMap.set(`${status.tmdbId}-${status.contentType}`, status);
   }
 
-  return Promise.all(
-    contents.map(async (content) => {
-      const statusData = statusMap.get(
-        `${content.tmdbId}-${content.contentType}`
-      );
-
-      if (!statusData) {
-        return content;
-      }
-
-      if (
-        content.contentType === ContentType.TV &&
-        statusData.status === WatchStatus.COMPLETED &&
-        statusData.nextEpisodeDate &&
-        new Date(statusData.nextEpisodeDate) < new Date()
-      ) {
-        return enrichTVShowWithNewEpisode(
-          content,
-          userId,
-          statusData.updatedAt
-        );
-      }
-
-      return {
-        ...content,
-        watchStatus: statusData.status as WatchStatusEnum,
-        statusUpdatedAt: statusData.updatedAt?.toISOString(),
-      };
-    })
-  );
-}
-
-async function mapTVShowWithNewEpisode(
-  content: TMDBTVShow,
-  userId: string,
-  statusUpdateDate: Date
-): Promise<TMDBContent> {
-  // Need to check if a new episode is available
-  const showDetails = await tmdbClient.getTVShowDetails(content.id);
-
-  if (showDetails.last_episode_to_air) {
-    const [episodeStatus] = await db
-      .select({
-        watched: episodeWatchStatus.watched,
-      })
-      .from(episodeWatchStatus)
-      .where(
-        and(
-          eq(episodeWatchStatus.userId, userId),
-          eq(episodeWatchStatus.tmdbId, content.id),
-          eq(
-            episodeWatchStatus.seasonNumber,
-            showDetails.last_episode_to_air.season_number
-          ),
-          eq(
-            episodeWatchStatus.episodeNumber,
-            showDetails.last_episode_to_air.episode_number
-          )
-        )
-      )
-      .limit(1);
-
-    if (!episodeStatus?.watched) {
-      // A new episode has been released since the show was completed
-      const [statusData] = await db
-        .update(userContentStatus)
-        .set({
-          status: WatchStatus.WATCHING,
-          nextEpisodeDate: null,
-        })
-        .where(
-          and(
-            eq(userContentStatus.userId, userId),
-            eq(userContentStatus.tmdbId, content.id),
-            eq(userContentStatus.contentType, ContentType.TV)
-          )
-        )
-        .returning({
-          status: userContentStatus.status,
-          nextEpisodeDate: userContentStatus.nextEpisodeDate,
-          updatedAt: userContentStatus.updatedAt,
-        });
-
-      // The caller read a COMPLETED status row before the `getTVShowDetails`
-      // call above, so this UPDATE normally matches it. If the user cleared
-      // their status during that network round trip the UPDATE matches nothing,
-      // and the content genuinely has no status any more -- the same shape
-      // `mapAllWithContentStatus`, the caller, returns when it finds no row at
-      // all. (Not `enrichWithContentStatus`, which returns `content` untouched.)
-      if (!statusData) {
-        return mapContentToDomainModel(content, ContentType.TV, null, null);
-      }
-
-      return mapContentToDomainModel(
-        content,
-        ContentType.TV,
-        statusData.status as WatchStatusEnum,
-        statusData.updatedAt
-      );
-    }
-  }
-
-  // No new episode released, keep status as completed
-  return mapContentToDomainModel(
-    content,
-    ContentType.TV,
-    WatchStatus.COMPLETED,
-    statusUpdateDate
-  );
-}
-
-async function enrichTVShowWithNewEpisode(
-  content: TMDBContent,
-  userId: string,
-  statusUpdateDate: Date
-): Promise<TMDBContent> {
-  // Need to check if a new episode is available
-  const showDetails = await tmdbClient.getTVShowDetails(content.tmdbId);
-
-  if (showDetails.last_episode_to_air) {
-    const [episodeStatus] = await db
-      .select({
-        watched: episodeWatchStatus.watched,
-      })
-      .from(episodeWatchStatus)
-      .where(
-        and(
-          eq(episodeWatchStatus.userId, userId),
-          eq(episodeWatchStatus.tmdbId, content.tmdbId),
-          eq(
-            episodeWatchStatus.seasonNumber,
-            showDetails.last_episode_to_air.season_number
-          ),
-          eq(
-            episodeWatchStatus.episodeNumber,
-            showDetails.last_episode_to_air.episode_number
-          )
-        )
-      )
-      .limit(1);
-
-    if (!episodeStatus?.watched) {
-      // A new episode has been released since the show was completed
-      const [statusData] = await db
-        .update(userContentStatus)
-        .set({
-          status: WatchStatus.WATCHING,
-          nextEpisodeDate: null,
-        })
-        .where(
-          and(
-            eq(userContentStatus.userId, userId),
-            eq(userContentStatus.tmdbId, content.tmdbId),
-            eq(userContentStatus.contentType, ContentType.TV)
-          )
-        )
-        .returning({
-          status: userContentStatus.status,
-          nextEpisodeDate: userContentStatus.nextEpisodeDate,
-          updatedAt: userContentStatus.updatedAt,
-        });
-
-      // As in mapTVShowWithNewEpisode: the status row was read before the
-      // `getTVShowDetails` call, so a status cleared during that round trip
-      // leaves this UPDATE matching nothing. Returning `content` untouched is
-      // what enrichWithContentStatus/enrichAllWithContentStatus already do when
-      // no status row exists. Previously this threw, and because
-      // enrichAllWithContentStatus awaits these in a Promise.all the throw took
-      // down the enrichment of every other item in the same request.
-      if (!statusData) {
-        return content;
-      }
+  return contents.map((content) => {
+    const statusData = statusMap.get(
+      `${content.tmdbId}-${content.contentType}`
+    );
 
-      return {
-        ...content,
-        watchStatus: statusData.status as WatchStatusEnum,
-        statusUpdatedAt: statusData.updatedAt?.toISOString(),
-      };
+    if (!statusData) {
+      return content;
     }
-  }
 
-  // No new episode released, keep status as completed
-  return {
-    ...content,
-    watchStatus: WatchStatus.COMPLETED,
-    statusUpdatedAt: statusUpdateDate.toISOString(),
-  };
+    return {
+      ...content,
+      watchStatus: statusData.status as WatchStatusEnum,
+      statusUpdatedAt: statusData.updatedAt?.toISOString(),
+    };
+  });
 }
 
 function mapContentToDomainModel(
diff --git a/src/lib/content-status/types.ts b/src/lib/content-status/types.ts
index 00e0192..1198993 100644
--- a/src/lib/content-status/types.ts
+++ b/src/lib/content-status/types.ts
@@ -11,7 +11,6 @@ export interface ContentStatusItem {
   tmdbId: number;
   contentType: ContentTypeEnum;
   status: MovieWatchStatusEnum | TVWatchStatusEnum;
-  nextEpisodeDate?: string | null;
   createdAt?: string;
   updatedAt?: string;
 }
diff --git a/src/lib/episodes/episodeUtils.ts b/src/lib/episodes/episodeUtils.ts
index c6433db..1024303 100644
--- a/src/lib/episodes/episodeUtils.ts
+++ b/src/lib/episodes/episodeUtils.ts
@@ -26,11 +26,6 @@ import { tmdbClient } from "@/lib/tmdb/client";
 
 import { syncStatusToCollaborators } from "../activity/activityUtils";
 
-type TVShowProgressState = {
-  nextEpisodeDate: Date | null;
-  shouldMarkCompleted: boolean;
-};
-
 export type EpisodeSelection = {
   seasonNumber: number;
   episodeNumber: number;
@@ -116,22 +111,16 @@ function parseNextEpisodeDate(
   return Number.isNaN(parsed.getTime()) ? null : parsed;
 }
 
-function areDatesEqual(
-  left: Date | null | undefined,
-  right: Date | null | undefined,
-): boolean {
-  if (!left && !right) return true;
-  if (!left || !right) return false;
-
-  return left.getTime() === right.getTime();
-}
-
-async function getTVShowProgressState(
+/**
+ * True when the user has watched everything that has aired and nothing more is
+ * due within a month. `reopenReturnedShows` brings the show back when it is.
+ */
+async function isShowComplete(
   userId: string,
   tmdbId: number,
   timeZone: string,
   preloadedShowDetails?: TMDBTVShowDetails,
-): Promise<TVShowProgressState> {
+): Promise<boolean> {
   const showDetails =
     preloadedShowDetails ?? (await tmdbClient.getTVShowDetails(tmdbId));
   const nextEpisodeDate = parseNextEpisodeDate(
@@ -139,12 +128,7 @@ async function getTVShowProgressState(
   );
   const lastEpisodeToAir = showDetails.last_episode_to_air;
 
-  if (!lastEpisodeToAir) {
-    return {
-      nextEpisodeDate,
-      shouldMarkCompleted: nextEpisodeDate === null,
-    };
-  }
+  if (!lastEpisodeToAir) return nextEpisodeDate === null;
 
   const watchedEpisodes = await db
     .select({
@@ -221,27 +205,12 @@ async function getTVShowProgressState(
   const allAvailableEpisodesWatched =
     airedEpisodeCount > 0 && unwatchedAiredEpisodeCount === 0;
 
-  if (!allAvailableEpisodesWatched) {
-    return {
-      nextEpisodeDate: null,
-      shouldMarkCompleted: false,
-    };
-  }
-
-  if (!nextEpisodeDate) {
-    return {
-      nextEpisodeDate: null,
-      shouldMarkCompleted: true,
-    };
-  }
+  if (!allAvailableEpisodesWatched) return false;
+  if (!nextEpisodeDate) return true;
 
   const inOneMonth = new Date();
   inOneMonth.setMonth(inOneMonth.getMonth() + 1);
-
-  return {
-    nextEpisodeDate,
-    shouldMarkCompleted: nextEpisodeDate > inOneMonth,
-  };
+  return nextEpisodeDate > inOneMonth;
 }
 
 /**
@@ -569,9 +538,9 @@ export async function updateTVShowStatus(
   let newStatus: WatchStatusEnum | null = null;
   // Best-effort: the episode rows are already saved, so a TMDB failure must
   // not fail the request.
-  let progressState: TVShowProgressState;
+  let shouldMarkCompleted: boolean;
   try {
-    progressState = await getTVShowProgressState(
+    shouldMarkCompleted = await isShowComplete(
       userId,
       tmdbId,
       timeZone,
@@ -584,10 +553,9 @@ export async function updateTVShowStatus(
     );
     if (contentStatus.length > 0) return null;
     // A new show being marked watched: `watching` is always a safe guess.
-    progressState = { nextEpisodeDate: null, shouldMarkCompleted: false };
+    shouldMarkCompleted = false;
   }
   const existingStatus = contentStatus[0] ?? null;
-  const shouldMarkCompleted = progressState.shouldMarkCompleted;
 
   // Branching on `existingStatus` rather than `contentStatus.length` keeps the
   // two in step for the compiler as well as the reader: `contentStatus[0] ?? null`
@@ -599,7 +567,6 @@ export async function updateTVShowStatus(
       tmdbId,
       contentType: ContentType.TV,
       status: shouldMarkCompleted ? WatchStatus.COMPLETED : WatchStatus.WATCHING,
-      nextEpisodeDate: progressState.nextEpisodeDate,
     });
     newStatus = shouldMarkCompleted
       ? WatchStatus.COMPLETED
@@ -611,7 +578,6 @@ export async function updateTVShowStatus(
         .set({
           status: WatchStatus.COMPLETED,
           updatedAt: new Date(),
-          nextEpisodeDate: progressState.nextEpisodeDate,
         })
         .where(
           and(
@@ -621,21 +587,6 @@ export async function updateTVShowStatus(
           ),
         );
       newStatus = WatchStatus.COMPLETED;
-    } else if (
-      !areDatesEqual(existingStatus.nextEpisodeDate, progressState.nextEpisodeDate)
-    ) {
-      await db
-        .update(userContentStatus)
-        .set({
-          nextEpisodeDate: progressState.nextEpisodeDate,
-        })
-        .where(
-          and(
-            eq(userContentStatus.userId, userId),
-            eq(userContentStatus.tmdbId, tmdbId),
-            eq(userContentStatus.contentType, ContentType.TV),
-          ),
-        );
     }
 
     // TODO(FOLLOW-UP): LOGIC-06 — completing a show hard-deletes its
@@ -671,23 +622,11 @@ export async function updateTVShowStatus(
     const needsWatchingStatus =
       existingStatus.status !== WatchStatus.WATCHING &&
       (watched || existingStatus.status === WatchStatus.COMPLETED);
-    const needsNextEpisodeDateUpdate = !areDatesEqual(
-      existingStatus.nextEpisodeDate,
-      progressState.nextEpisodeDate,
-    );
 
-    if (needsWatchingStatus || needsNextEpisodeDateUpdate) {
+    if (needsWatchingStatus) {
       await db
         .update(userContentStatus)
-        .set({
-          ...(needsWatchingStatus
-            ? {
-                status: WatchStatus.WATCHING,
-                updatedAt: new Date(),
-              }
-            : {}),
-          nextEpisodeDate: progressState.nextEpisodeDate,
-        })
+        .set({ status: WatchStatus.WATCHING, updatedAt: new Date() })
         .where(
           and(
             eq(userContentStatus.userId, userId),
@@ -695,9 +634,6 @@ export async function updateTVShowStatus(
             eq(userContentStatus.contentType, ContentType.TV),
           ),
         );
-    }
-
-    if (needsWatchingStatus) {
       newStatus = WatchStatus.WATCHING;
     }
   }
diff --git a/src/lib/series-finale/aggregate.ts b/src/lib/series-finale/aggregate.ts
index e790845..835f526 100644
--- a/src/lib/series-finale/aggregate.ts
+++ b/src/lib/series-finale/aggregate.ts
@@ -69,9 +69,8 @@ function resolveMetas(
  * Completed titles in the period, split by content type.
  *
  * Films carry no per-watch timestamp, so completion is dated by
- * `user_content_status.updated_at`. That column is only written when a writer
- * sets it explicitly -- the `nextEpisodeDate`-only update path does not touch
- * it -- so it survives as a completion date. A user who re-marks a title does
+ * `user_content_status.updated_at`. That column is only written along with the
+ * status, so it survives as a completion date. A user who re-marks a title does
  * move it into the later period; that is accepted and documented in the spec.
  */
 export function countFinished(
````

Then check that nothing uses the old date except the schema and tests that prove it is ignored:

```bash
grep -rn "nextEpisodeDate" src --include="*.ts" --include="*.tsx" | grep -v test
```

Expected: only `src/lib/db/schema.ts`, and local variables in `src/lib/episodes/episodeUtils.ts`.

- [ ] **Step 4: Check that everything passes**

Run: `pnpm vitest run src/lib && pnpm test:db src/lib/releases`
Expected: all pass.

Run `pnpm typecheck` and `pnpm lint:ci`. Expected: no errors.

- [ ] **Step 5: Commit**

```bash
git add src/lib
git commit -m "feat: reopen returned shows in one place" -m "Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"
```

---

### Task 4: Calendar building blocks

The API types and contract, date helpers, and every calendar component except the page. None of them fetch.

**Files:**
- Create: `src/components/calendar/CalendarAgenda.tsx`
- Create: `src/components/calendar/CalendarFilter.tsx`
- Create: `src/components/calendar/CalendarRow.tsx`
- Create: `src/components/calendar/CalendarSkeleton.tsx`
- Create: `src/components/calendar/JumpToDate.tsx`
- Test: `src/components/calendar/MonthGrid.test.tsx`
- Create: `src/components/calendar/MonthGrid.tsx`
- Create: `src/components/calendar/NoDateYet.tsx`
- Test: `src/components/calendar/days.test.ts`
- Create: `src/components/calendar/days.ts`
- Test: `src/hooks/useMonthInView.test.ts`
- Create: `src/hooks/useMonthInView.ts`
- Create: `src/lib/calendar/contract.ts`
- Create: `src/lib/calendar/types.ts`
- Modify: `src/hooks/useBackToClose.ts`

**Interfaces:**
- Consumes: existing UI components and `TMDBContent` only.
- Produces:
  - `@/lib/calendar/types`: `CalendarResponse`, `CalendarEntry`, `EpisodesEntry`, `MovieEntry`, `UndatedEntry`
  - `@/lib/calendar/contract`: `getCalendar`
  - `./days`: `addDays`, `addMonths`, `monthOf`, `monthWeeks`, `formatDay`, `formatMonth`, `groupByMonth`, `entryDetail`, `isHighlight`, `MonthGroup`
  - `CalendarAgenda` (and `dayId`), `CalendarRow`, `EntryTags`, `CalendarFilter` (and `CalendarFilterValue`), `CalendarSkeleton`, `MonthGrid`, `JumpToDate`, `NoDateYet`
  - `useMonthInView(ref, sections): string | null` and `afterBackToClose(callback)` in `src/hooks`


- [ ] **Step 1: Write the failing tests**

Create `src/components/calendar/MonthGrid.test.tsx`:

````tsx
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import type { MovieEntry } from "@/lib/calendar/types";

import { MonthGrid } from "./MonthGrid";

const movie: MovieEntry = {
  kind: "movie",
  tmdbId: 5,
  date: "2027-01-08",
  tags: [],
  watched: false,
};

function setup(props: Partial<React.ComponentProps<typeof MonthGrid>> = {}) {
  const onPick = vi.fn();
  const element = (
    <MonthGrid
      entries={[movie]}
      today="2027-01-10"
      firstMonth="2026-12"
      lastMonth="2027-02"
      month="2027-01"
      onPick={onPick}
      {...props}
    />
  );
  return { onPick, element, ...render(element) };
}

const day = (name: RegExp) => screen.getByRole("button", { name });

describe("MonthGrid", () => {
  it("names each day with what is out on it", async () => {
    const { onPick } = setup();
    expect(day(/January 9\b.*nothing out|\b9 January.*nothing out/)).toBeVisible();
    expect(day(/10.*nothing out/)).toHaveAttribute("aria-current", "date");

    await userEvent.click(day(/8.*, 1 release$/));
    expect(onPick).toHaveBeenCalledWith("2027-01-08");
  });

  it("stops at the first and last months", async () => {
    setup();
    const previous = screen.getByRole("button", { name: "Previous month" });
    const next = screen.getByRole("button", { name: "Next month" });

    await userEvent.click(previous);
    expect(screen.getByRole("grid")).toHaveAccessibleName(/December 2026/);
    expect(previous).toBeDisabled();
    await userEvent.click(next);
    await userEvent.click(next);
    expect(next).toBeDisabled();
  });

  it("has one tab stop, moved by the arrow keys across months", async () => {
    const { container } = setup();
    expect(container.querySelectorAll('[data-day][tabindex="0"]')).toHaveLength(1);

    day(/10.*nothing out/).focus();
    await userEvent.keyboard("{ArrowRight}");
    expect(document.activeElement).toHaveAttribute("data-day", "2027-01-11");
    await userEvent.keyboard("{ArrowUp}{ArrowUp}");
    expect(document.activeElement).toHaveAttribute("data-day", "2026-12-28");
    await userEvent.keyboard("{ArrowDown}{ArrowDown}{ArrowDown}{ArrowDown}");
    expect(document.activeElement).toHaveAttribute("data-day", "2027-01-25");
  });

  it("does not arrow past the range", async () => {
    setup({ firstMonth: "2027-01", today: "2027-01-01" });
    day(/\b1\b.*nothing out/).focus();
    await userEvent.keyboard("{ArrowLeft}");
    expect(document.activeElement).toHaveAttribute("data-day", "2027-01-01");
  });

  it("follows the month being read", () => {
    const { rerender, onPick } = setup();
    rerender(
      <MonthGrid
        entries={[movie]}
        today="2027-01-10"
        firstMonth="2026-12"
        lastMonth="2027-02"
        month="2027-02"
        onPick={onPick}
      />,
    );
    expect(screen.getByRole("grid")).toHaveAccessibleName(/February 2027/);
  });
});
````

Create `src/components/calendar/days.test.ts`:

````ts
import { describe, expect, it } from "vitest";

import type { EpisodesEntry, MovieEntry } from "@/lib/calendar/types";

import {
  addDays,
  addMonths,
  entryDetail,
  groupByMonth,
  isHighlight,
  monthWeeks,
} from "./days";

const episodes = (overrides: Partial<EpisodesEntry> = {}): EpisodesEntry => ({
  kind: "episodes",
  tmdbId: 1,
  date: "2027-01-05",
  season: 2,
  first: 2,
  last: 2,
  count: 1,
  name: null,
  wholeSeason: false,
  tag: null,
  watched: false,
  ...overrides,
});
const movie: MovieEntry = {
  kind: "movie",
  tmdbId: 5,
  date: "2027-02-01",
  tags: ["atHome"],
  watched: false,
};

describe("days and months", () => {
  it("steps across month and year ends", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2027-03-01", -1)).toBe("2027-02-28");
    expect(addMonths("2026-12", 1)).toBe("2027-01");
    expect(addMonths("2027-01", -2)).toBe("2026-11");
  });

  it("lays a month out in weeks from Monday", () => {
    const weeks = monthWeeks("2027-01");
    expect(weeks).toHaveLength(5);
    expect(weeks.every((week) => week.length === 7)).toBe(true);
    // 1 January 2027 is a Friday.
    expect(weeks[0]!.indexOf("2027-01-01")).toBe(4);
    expect(weeks.flat().filter(Boolean)).toHaveLength(31);
  });
});

describe("groupByMonth", () => {
  it("groups by day and month, always including today", () => {
    const groups = groupByMonth(
      [episodes(), episodes({ tmdbId: 2 }), movie],
      "2027-01-10",
    );
    expect(
      groups.map((g) => [g.month, g.days.map((d) => [d.day, d.entries.length])]),
    ).toEqual([
      ["2027-01", [["2027-01-05", 2], ["2027-01-10", 0]]],
      ["2027-02", [["2027-02-01", 1]]],
    ]);
  });
});

describe("entryDetail", () => {
  it.each([
    [episodes({ name: "Salt and Paper" }), "S2E2 · Salt and Paper"],
    [episodes(), "S2E2"],
    [episodes({ first: 1, last: 3, count: 3 }), "S2E1–3 · 3 episodes"],
    [episodes({ first: 1, last: 5, count: 2 }), "S2E1 · 2 episodes"],
    [
      episodes({ first: 1, last: 10, count: 10, wholeSeason: true }),
      "Season 2 · 10 episodes",
    ],
    [movie, "Movie"],
  ])("describes %o as %s", (entry, detail) => {
    expect(entryDetail(entry)).toBe(detail);
  });
});

describe("isHighlight", () => {
  it("picks out movies, premieres and finales", () => {
    expect(isHighlight(movie)).toBe(true);
    expect(isHighlight(episodes({ tag: "seasonFinale" }))).toBe(true);
    expect(isHighlight(episodes())).toBe(false);
  });
});
````

Create `src/hooks/useMonthInView.test.ts`:

````ts
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useMonthInView } from "./useMonthInView";

describe("useMonthInView", () => {
  let notify: (changes: Partial<IntersectionObserverEntry>[]) => void;
  const observe = vi.fn();
  const disconnect = vi.fn();

  beforeEach(() => {
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        observe = observe;
        disconnect = disconnect;
        constructor(callback: any) {
          notify = callback;
        }
      },
    );
  });
  afterEach(() => vi.unstubAllGlobals());

  it("reports the section crossing the band and re-observes new ones", () => {
    const root = document.createElement("div");
    root.innerHTML =
      '<section data-month="2027-01"></section><section data-month="2027-02"></section>';
    const [january, february] = root.children;
    const ref = { current: root };

    const { result, rerender } = renderHook(
      ({ sections }) => useMonthInView(ref, sections),
      { initialProps: { sections: 1 } },
    );
    expect(result.current).toBeNull();
    expect(observe).toHaveBeenCalledTimes(2);

    act(() =>
      notify([
        { isIntersecting: false, target: january },
        { isIntersecting: true, target: february },
      ]),
    );
    expect(result.current).toBe("2027-02");

    rerender({ sections: 2 });
    expect(disconnect).toHaveBeenCalled();
    expect(observe).toHaveBeenCalledTimes(4);
  });
});
````

- [ ] **Step 2: Check that they fail**

Run: `pnpm vitest run src/components/calendar src/hooks/useMonthInView.test.ts`
Expected: every file fails to import the module it tests.

- [ ] **Step 3: Write the code**

Create `src/components/calendar/CalendarAgenda.tsx`:

````tsx
import type { CalendarEntry } from "@/lib/calendar/types";
import type { TMDBContent } from "@/lib/content-status/types";
import { cn } from "@/lib/utils";

import { CalendarRow, EntryTags } from "./CalendarRow";
import {
  type DayGroup,
  entryDetail,
  formatDay,
  formatMonth,
  type MonthGroup,
} from "./days";

interface CalendarAgendaProps {
  months: MonthGroup[];
  today: string;
  titleFor: (entry: CalendarEntry) => TMDBContent | undefined;
  onOpen: (title: TMDBContent) => void;
}

export const dayId = (day: string) => `day-${day}`;

export function CalendarAgenda({
  months,
  today,
  titleFor,
  onOpen,
}: CalendarAgendaProps) {
  const renderDay = ({ day, entries }: DayGroup) => {
    const isToday = day === today;
    return (
      <li
        key={day}
        id={dayId(day)}
        // So a jump to this day can put focus here.
        tabIndex={-1}
        className="flex gap-5 border-t border-gray-800 py-3 outline-none lg:gap-14"
      >
        <h3
          aria-label={formatDay(day, {
            weekday: "long",
            day: "numeric",
            month: "long",
          })}
          className="flex w-10 flex-none flex-col items-center text-xs text-gray-400"
        >
          <span className={cn(isToday && "text-red-400")}>
            {isToday ? "Today" : formatDay(day, { weekday: "short" })}
          </span>
          <span
            className={cn(
              "mt-0.5 flex h-10 w-10 items-center justify-center text-xl font-semibold text-gray-100",
              isToday && "rounded-full bg-red-600 text-white",
            )}
          >
            {Number(day.slice(8))}
          </span>
        </h3>
        {entries.length === 0 ? (
          <p className="self-center text-sm text-gray-400">Nothing out today</p>
        ) : (
          <ul className="grid min-w-0 flex-1 grid-cols-1 gap-3 lg:grid-cols-2 lg:gap-x-8">
            {entries.map((entry) => {
              const title = titleFor(entry);
              const part =
                entry.kind === "movie"
                  ? entry.tags.join()
                  : `${entry.season}-${entry.first}`;
              return (
                title && (
                  <li key={`${entry.kind}-${entry.tmdbId}-${part}`}>
                    <CalendarRow
                      title={title}
                      detail={entryDetail(entry)}
                      watched={entry.watched}
                      onOpen={onOpen}
                    >
                      <EntryTags entry={entry} />
                    </CalendarRow>
                  </li>
                )
              );
            })}
          </ul>
        )}
      </li>
    );
  };

  return months.map(({ month, days }) => (
    <section key={month} data-month={month} className="mb-8">
      <h2 className="mb-3 text-xl font-semibold text-gray-100">
        {formatMonth(month)}
      </h2>
      <ul>{days.map(renderDay)}</ul>
    </section>
  ));
}
````

Create `src/components/calendar/CalendarFilter.tsx`:

````tsx
"use client";

import {
  SelectionIndicator,
  ToggleButton,
  ToggleButtonGroup,
} from "react-aria-components";

export type CalendarFilterValue = "all" | "tv" | "movie";

const OPTIONS: { value: CalendarFilterValue; label: string }[] = [
  { value: "all", label: "All" },
  { value: "tv", label: "Shows" },
  { value: "movie", label: "Movies" },
];

interface CalendarFilterProps {
  value: CalendarFilterValue;
  onChange: (value: CalendarFilterValue) => void;
}

export function CalendarFilter({ value, onChange }: CalendarFilterProps) {
  return (
    <ToggleButtonGroup
      aria-label="Show"
      selectionMode="single"
      disallowEmptySelection
      selectedKeys={[value]}
      onSelectionChange={(keys) => {
        const [key] = keys;
        if (key) onChange(key as CalendarFilterValue);
      }}
      className="flex w-full rounded-lg border border-gray-600 bg-gray-800 p-1 sm:w-auto"
    >
      {OPTIONS.map(({ value: id, label }) => (
        <ToggleButton
          key={id}
          id={id}
          className="relative flex-1 rounded-md px-3 py-1.5 text-sm font-medium text-gray-300 outline-none transition-colors hover:text-white data-[selected]:text-white data-[focus-visible]:ring-2 data-[focus-visible]:ring-red-500 sm:flex-none"
        >
          <SelectionIndicator className="absolute left-0 top-0 size-full rounded-md bg-red-600 transition-[translate,width,height] duration-200 ease-[var(--ease-enter)] motion-reduce:transition-none" />
          <span className="relative">{label}</span>
        </ToggleButton>
      ))}
    </ToggleButtonGroup>
  );
}
````

Create `src/components/calendar/CalendarRow.tsx`:

````tsx
import { Check, Play, Ticket, Tv } from "lucide-react";
import Image from "next/image";

import { Badge } from "@/components/ui/Badge";
import type { CalendarEntry } from "@/lib/calendar/types";
import type { TMDBContent } from "@/lib/content-status/types";
import { getImageUrl } from "@/lib/tmdb/client";
import { cn } from "@/lib/utils";

interface CalendarRowProps {
  title: TMDBContent;
  detail: string;
  onOpen: (title: TMDBContent) => void;
  watched?: boolean;
  children?: React.ReactNode;
}

/** A small poster, a title and one line about it, opening the details dialog. */
export function CalendarRow({
  title,
  detail,
  onOpen,
  watched = false,
  children,
}: CalendarRowProps) {
  const poster = getImageUrl(title.posterPath, "w154");

  return (
    <button
      type="button"
      onClick={() => onOpen(title)}
      className="group flex w-full min-w-0 items-center gap-3 rounded-lg text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500 focus-visible:ring-offset-2 focus-visible:ring-offset-gray-950"
    >
      <span
        className={cn(
          "relative h-[66px] w-11 flex-none overflow-hidden rounded-md bg-gray-700",
          watched && "opacity-60",
        )}
      >
        {poster ? (
          <Image
            src={poster}
            alt=""
            width={44}
            height={66}
            className="h-full w-full object-cover"
          />
        ) : (
          <Play className="absolute inset-0 m-auto h-5 w-5 text-gray-400" />
        )}
      </span>
      <span className="min-w-0 flex-1">
        <span
          className={cn(
            "line-clamp-2 font-semibold transition-colors group-hover:text-red-400",
            watched ? "text-gray-400" : "text-gray-100",
          )}
        >
          {title.title}
        </span>
        <span className="block truncate text-sm text-gray-400">{detail}</span>
      </span>
      {watched ? (
        <span className="flex flex-none items-center gap-1 text-sm text-green-400">
          <Check className="h-4 w-4" aria-hidden />
          Watched
        </span>
      ) : (
        children && (
          <span className="flex flex-none flex-col items-end gap-1">
            {children}
          </span>
        )
      )}
    </button>
  );
}

export function EntryTags({ entry }: { entry: CalendarEntry }) {
  const tagClass = "gap-1 whitespace-nowrap";
  const iconClass = "h-3 w-3";

  if (entry.kind === "movie") {
    return entry.tags.map((tag) => (
      <Badge key={tag} variant="outline" size="sm" className={tagClass}>
        {tag === "inCinemas" ? (
          <>
            <Ticket className={iconClass} aria-hidden /> In Cinemas
          </>
        ) : (
          <>
            <Play className={iconClass} aria-hidden /> At Home
          </>
        )}
      </Badge>
    ));
  }

  if (entry.tag === "newSeason") {
    return (
      <Badge
        size="sm"
        className={cn(
          tagClass,
          "bg-gray-100 text-gray-900 shadow-none hover:bg-gray-100",
        )}
      >
        <Tv className={iconClass} aria-hidden /> New Season
      </Badge>
    );
  }
  if (entry.tag === "seasonFinale") {
    return (
      <Badge variant="outline" size="sm" className={tagClass}>
        Season Finale
      </Badge>
    );
  }
  return null;
}
````

Create `src/components/calendar/CalendarSkeleton.tsx`:

````tsx
export function CalendarSkeleton() {
  return (
    <div role="status" aria-label="Loading calendar">
      <div className="mb-4 h-6 w-40 animate-pulse rounded bg-gray-800" />
      {Array.from({ length: 7 }, (_, row) => (
        <div
          key={row}
          className="flex animate-pulse gap-5 border-t border-gray-800 py-3 lg:gap-14"
        >
          <div className="h-10 w-10 flex-none rounded-full bg-gray-800" />
          <div className="h-[66px] w-11 flex-none rounded-md bg-gray-800" />
          <div className="flex-1 space-y-2 self-center">
            <div className="h-4 w-2/5 rounded bg-gray-800" />
            <div className="h-3 w-3/5 rounded bg-gray-800" />
          </div>
        </div>
      ))}
    </div>
  );
}
````

Create `src/components/calendar/JumpToDate.tsx`:

````tsx
"use client";

import { useEffect, useRef } from "react";

import { Modal } from "@/components/ui/Modal";

interface JumpToDateProps {
  isOpen: boolean;
  onClose: () => void;
  /** After the dialog has left the page and given scrolling back. */
  onClosed: () => void;
  children: React.ReactNode;
}

export function JumpToDate({
  isOpen,
  onClose,
  onClosed,
  children,
}: JumpToDateProps) {
  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Jump to a Date" size="sm">
      <OnUnmount run={onClosed} />
      {children}
    </Modal>
  );
}

function OnUnmount({ run }: { run: () => void }) {
  const latest = useRef(run);
  useEffect(() => {
    latest.current = run;
  });
  useEffect(() => () => latest.current(), []);
  return null;
}
````

Create `src/components/calendar/MonthGrid.tsx`:

````tsx
"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/Button";
import type { CalendarEntry } from "@/lib/calendar/types";
import { cn } from "@/lib/utils";

import {
  addDays,
  addMonths,
  formatDay,
  formatMonth,
  isHighlight,
  monthOf,
  monthWeeks,
} from "./days";

interface MonthGridProps {
  entries: CalendarEntry[];
  today: string;
  /** The first and last months that can be opened. */
  firstMonth: string;
  lastMonth: string;
  /** The month being read in the agenda. The grid follows it. */
  month: string;
  onPick: (day: string) => void;
}

const WEEKDAYS = Array.from({ length: 7 }, (_, i) => addDays("2024-01-01", i));

const KEY_STEPS: Record<string, number> = {
  ArrowLeft: -1,
  ArrowRight: 1,
  ArrowUp: -7,
  ArrowDown: 7,
};

const clamp = (value: string, low: string, high: string) =>
  value < low ? low : value > high ? high : value;

export function MonthGrid({
  entries,
  today,
  firstMonth,
  lastMonth,
  month: agendaMonth,
  onPick,
}: MonthGridProps) {
  const startDay = (month: string) =>
    month === monthOf(today) ? today : `${month}-01`;

  // The one day Tab reaches. Its month is the month shown.
  const [focusedDay, setFocusedDay] = useState(startDay(agendaMonth));
  const month = monthOf(focusedDay);

  const [followed, setFollowed] = useState(agendaMonth);
  if (agendaMonth !== followed) {
    setFollowed(agendaMonth);
    if (agendaMonth !== month) setFocusedDay(startDay(agendaMonth));
  }

  const gridRef = useRef<HTMLDivElement>(null);
  const moveFocus = useRef(false);
  useEffect(() => {
    if (!moveFocus.current) return;
    moveFocus.current = false;
    gridRef.current
      ?.querySelector<HTMLElement>(`[data-day="${focusedDay}"]`)
      ?.focus();
  }, [focusedDay]);

  const byDay = new Map<string, CalendarEntry[]>();
  for (const entry of entries) {
    if (monthOf(entry.date) !== month) continue;
    byDay.set(entry.date, [...(byDay.get(entry.date) ?? []), entry]);
  }

  const onKeyDown = (event: React.KeyboardEvent) => {
    const step = KEY_STEPS[event.key];
    if (!step) return;
    event.preventDefault();
    const day = addDays(focusedDay, step);
    if (monthOf(day) < firstMonth || monthOf(day) > lastMonth) return;
    moveFocus.current = true;
    setFocusedDay(day);
  };

  const turn = (count: number) =>
    setFocusedDay(
      startDay(clamp(addMonths(month, count), firstMonth, lastMonth)),
    );

  return (
    <div>
      <div className="mb-2 flex items-center justify-between">
        <h2 aria-live="polite" className="font-semibold text-gray-100">
          {formatMonth(month)}
        </h2>
        <div className="-mr-2 flex">
          <Button
            variant="ghost"
            size="icon"
            aria-label="Previous month"
            disabled={month <= firstMonth}
            onClick={() => turn(-1)}
          >
            <ChevronLeft className="h-5 w-5" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            aria-label="Next month"
            disabled={month >= lastMonth}
            onClick={() => turn(1)}
          >
            <ChevronRight className="h-5 w-5" />
          </Button>
        </div>
      </div>

      <div
        ref={gridRef}
        role="grid"
        aria-label={formatMonth(month)}
        onKeyDown={onKeyDown}
        className="text-sm"
      >
        <div role="row" className="grid grid-cols-7">
          {WEEKDAYS.map((day) => (
            <span
              key={day}
              role="columnheader"
              aria-label={formatDay(day, { weekday: "long" })}
              className="py-1 text-center text-xs text-gray-400"
            >
              {formatDay(day, { weekday: "narrow" })}
            </span>
          ))}
        </div>
        {monthWeeks(month).map((week, index) => (
          <div key={index} role="row" className="grid grid-cols-7">
            {week.map((day, column) => {
              if (!day) return <span key={column} role="gridcell" />;
              const onDay = byDay.get(day) ?? [];
              const count = onDay.length;
              return (
                <span key={day} role="gridcell" className="flex justify-center">
                  <button
                    type="button"
                    data-day={day}
                    tabIndex={day === focusedDay ? 0 : -1}
                    aria-current={day === today ? "date" : undefined}
                    aria-label={`${formatDay(day, {
                      weekday: "long",
                      day: "numeric",
                      month: "long",
                    })}, ${
                      count === 0
                        ? "nothing out"
                        : `${count} ${count === 1 ? "release" : "releases"}`
                    }`}
                    onClick={() => {
                      setFocusedDay(day);
                      onPick(day);
                    }}
                    className={cn(
                      "group flex h-11 w-full flex-col items-center rounded-md pt-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500",
                      count > 0 ? "text-gray-100" : "text-gray-400",
                    )}
                  >
                    <span
                      className={cn(
                        "flex h-8 w-8 items-center justify-center rounded-full",
                        day === today
                          ? "bg-red-600 font-semibold text-white"
                          : "group-hover:bg-gray-800",
                      )}
                    >
                      {Number(day.slice(8))}
                    </span>
                    {count > 0 && (
                      <Marker highlight={onDay.some(isHighlight)} />
                    )}
                  </button>
                </span>
              );
            })}
          </div>
        ))}
      </div>

      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 border-t border-gray-800 pt-3 text-xs text-gray-400">
        <span className="flex items-center gap-1.5">
          <Marker highlight={false} /> Episode
        </span>
        <span className="flex items-center gap-1.5">
          <Marker highlight /> New season, finale or movie
        </span>
      </div>
    </div>
  );
}

function Marker({ highlight }: { highlight: boolean }) {
  return (
    <span
      aria-hidden
      className={cn(
        "rounded-full",
        highlight ? "h-1 w-3.5 bg-gray-100" : "h-1 w-1 bg-gray-400",
      )}
    />
  );
}
````

Create `src/components/calendar/NoDateYet.tsx`:

````tsx
import type { UndatedEntry } from "@/lib/calendar/types";
import type { TMDBContent } from "@/lib/content-status/types";

import { CalendarRow } from "./CalendarRow";

interface NoDateYetProps {
  entries: UndatedEntry[];
  titleFor: (entry: UndatedEntry) => TMDBContent | undefined;
  onOpen: (title: TMDBContent) => void;
}

export function NoDateYet({ entries, titleFor, onOpen }: NoDateYetProps) {
  if (entries.length === 0) return null;

  return (
    <section className="rounded-xl border border-gray-800 bg-gray-900 p-4">
      <h2 className="mb-3 font-semibold text-gray-100">No Date Yet</h2>
      <ul className="grid grid-cols-1 gap-3">
        {entries.map((entry) => {
          const title = titleFor(entry);
          return (
            title && (
              <li key={`${entry.contentType}-${entry.tmdbId}`}>
                <CalendarRow
                  title={title}
                  detail={
                    entry.season === null
                      ? "Movie"
                      : `Season ${entry.season} announced`
                  }
                  onOpen={onOpen}
                />
              </li>
            )
          );
        })}
      </ul>
    </section>
  );
}
````

Create `src/components/calendar/days.ts`:

````ts
import type { CalendarEntry } from "@/lib/calendar/types";

// A day is "YYYY-MM-DD" and a month "YYYY-MM". Both are read as UTC, so the
// browser's own zone never moves a date.

const DAY_MS = 24 * 60 * 60 * 1000;

const asDate = (day: string) => new Date(`${day}T00:00:00Z`);
const toDay = (date: Date) => date.toISOString().slice(0, 10);

export const monthOf = (day: string) => day.slice(0, 7);

export function addDays(day: string, count: number): string {
  return toDay(new Date(asDate(day).getTime() + count * DAY_MS));
}

export function addMonths(month: string, count: number): string {
  const date = asDate(`${month}-01`);
  date.setUTCMonth(date.getUTCMonth() + count);
  return monthOf(toDay(date));
}

export function formatDay(
  day: string,
  options: Intl.DateTimeFormatOptions,
): string {
  return asDate(day).toLocaleDateString(undefined, {
    timeZone: "UTC",
    ...options,
  });
}

export const formatMonth = (month: string) =>
  formatDay(`${month}-01`, { month: "long", year: "numeric" });

/** The month's days in rows of seven from Monday, padded with null. */
export function monthWeeks(month: string): (string | null)[][] {
  const first = `${month}-01`;
  const blanks = (asDate(first).getUTCDay() + 6) % 7;
  const cells: (string | null)[] = Array<null>(blanks).fill(null);
  for (let day = first; monthOf(day) === month; day = addDays(day, 1))
    cells.push(day);
  while (cells.length % 7 !== 0) cells.push(null);

  return Array.from({ length: cells.length / 7 }, (_, week) =>
    cells.slice(week * 7, week * 7 + 7),
  );
}

export interface DayGroup {
  day: string;
  entries: CalendarEntry[];
}

export interface MonthGroup {
  month: string;
  days: DayGroup[];
}

/** Groups entries, already in date order, by day and then month. */
export function groupByMonth(
  entries: CalendarEntry[],
  /** Always given a row, even with nothing on it. */
  today: string,
): MonthGroup[] {
  const byDay = new Map<string, CalendarEntry[]>([[today, []]]);
  for (const entry of entries) {
    const day = byDay.get(entry.date);
    if (day) day.push(entry);
    else byDay.set(entry.date, [entry]);
  }

  const months = new Map<string, DayGroup[]>();
  for (const day of [...byDay.keys()].sort()) {
    const days = months.get(monthOf(day)) ?? [];
    days.push({ day, entries: byDay.get(day)! });
    months.set(monthOf(day), days);
  }
  return [...months].map(([month, days]) => ({ month, days }));
}

export function isHighlight(entry: CalendarEntry): boolean {
  return entry.kind === "movie" || entry.tag !== null;
}

export function entryDetail(entry: CalendarEntry): string {
  if (entry.kind === "movie") return "Movie";
  const { season, first, last, count, name, wholeSeason } = entry;
  if (wholeSeason) return `Season ${season} · ${count} episodes`;
  if (count > 1) {
    const range = last - first + 1 === count ? `–${last}` : "";
    return `S${season}E${first}${range} · ${count} episodes`;
  }
  return name ? `S${season}E${first} · ${name}` : `S${season}E${first}`;
}
````

Create `src/hooks/useMonthInView.ts`:

````ts
"use client";

import { type RefObject, useEffect, useState } from "react";

/** The `data-month` of the section being read inside `ref`, or null before any is. */
export function useMonthInView(
  ref: RefObject<HTMLElement | null>,
  /** Changes whenever the sections do. */
  sections: unknown,
): string | null {
  const [month, setMonth] = useState<string | null>(null);

  useEffect(() => {
    const observer = new IntersectionObserver(
      (changes) => {
        for (const { isIntersecting, target } of changes) {
          if (isIntersecting)
            setMonth((target as HTMLElement).dataset.month ?? null);
        }
      },
      // A thin band near the top, which one section crosses at a time.
      { rootMargin: "-20% 0px -79% 0px" },
    );
    ref.current
      ?.querySelectorAll("[data-month]")
      .forEach((section) => observer.observe(section));
    return () => observer.disconnect();
  }, [ref, sections]);

  return month;
}
````

Create `src/lib/calendar/contract.ts`:

````ts
import { defineContract, type } from "../api/contract";
import type { CalendarResponse } from "./types";

export const getCalendar = defineContract({
  method: "GET",
  path: "/api/calendar",
  label: "Get release calendar",
  response: type<CalendarResponse>(),
});
````

Create `src/lib/calendar/types.ts`:

````ts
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
````

Apply:

````diff
diff --git a/src/hooks/useBackToClose.ts b/src/hooks/useBackToClose.ts
index c266c1c..29abdc6 100644
--- a/src/hooks/useBackToClose.ts
+++ b/src/hooks/useBackToClose.ts
@@ -45,3 +45,14 @@ export function useBackToClose(isOpen: boolean, onClose: () => void) {
     };
   }, [isOpen, id]);
 }
+
+/**
+ * Runs `callback` once a closing modal's history entry is gone. The browser
+ * restores the scroll position on the way out, undoing any scroll made sooner.
+ */
+export function afterBackToClose(callback: () => void) {
+  requestAnimationFrame(() => {
+    if (window.history.state?.wtModal) afterBackToClose(callback);
+    else callback();
+  });
+}
````


- [ ] **Step 4: Check that everything passes**

Run: `pnpm vitest run src/components/calendar src/hooks`
Expected: all pass.

Run `pnpm typecheck` and `pnpm lint:ci`. Expected: no errors.

- [ ] **Step 5: Commit**

```bash
git add src/components/calendar src/hooks src/lib/calendar
git commit -m "feat: add the calendar components" -m "Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"
```

---

### Task 5: The daily job

Ties Tasks 2 and 3 together behind an endpoint only Vercel can call.

**Files:**
- Test: `src/app/api/cron/releases/route.test.ts`
- Create: `src/app/api/cron/releases/route.ts`
- Create: `src/lib/auth/secrets.ts`
- Create: `src/lib/releases/contract.ts`
- Test: `src/lib/releases/job.test.ts`
- Create: `src/lib/releases/job.ts`
- Create: `vercel.json`
- Modify: `src/app/api/admin/device-claim/route.ts`

**Interfaces:**
- Consumes: `listDueTitles`, `refreshTitles`, `RefreshSummary` (Task 2); `reopenReturnedShows` (Task 3).
- Produces: `runReleaseJob(): Promise<ReleaseJobSummary>`, `GET /api/cron/releases`, and `secretsMatch(provided, expected): boolean` in `@/lib/auth/secrets`.


- [ ] **Step 1: Write the failing tests**

Create `src/app/api/cron/releases/route.test.ts`:

````ts
// @vitest-environment node
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { runReleaseJob } from "@/lib/releases/job";

import { GET } from "./route";

vi.mock("@/lib/releases/job", () => ({ runReleaseJob: vi.fn() }));
vi.mock("@/lib/auth/api-middleware", async () => ({
  handleApiError: vi.fn(),
  withAuth: vi.fn(),
}));

const call = (authorization?: string) =>
  GET(
    new NextRequest("http://localhost/api/cron/releases", {
      headers: authorization ? { authorization } : {},
    }),
  );

describe("GET /api/cron/releases", () => {
  beforeEach(() => {
    vi.stubEnv("CRON_SECRET", "s3cret");
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(console, "info").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("runs the job for Vercel's bearer token", async () => {
    const summary = { refreshed: 3, failed: 0, leftOver: 0, reopened: 1 };
    vi.mocked(runReleaseJob).mockResolvedValue(summary);

    const response = await call("Bearer s3cret");
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(summary);
  });

  it.each([[undefined], ["Bearer wrong!"], ["s3cret"], ["Bearer "]])(
    "refuses %s",
    async (authorization) => {
      expect((await call(authorization)).status).toBe(401);
      expect(runReleaseJob).not.toHaveBeenCalled();
    },
  );

  it("refuses everyone when no secret is configured", async () => {
    vi.stubEnv("CRON_SECRET", "");
    expect((await call("Bearer ")).status).toBe(401);
    expect(runReleaseJob).not.toHaveBeenCalled();
  });
});
````

Create `src/lib/releases/job.test.ts`:

````ts
import { beforeEach, describe, expect, it, vi } from "vitest";

import { listDueTitles } from "./followed";
import { runReleaseJob } from "./job";
import { refreshTitles } from "./refresh";
import { reopenReturnedShows } from "./returning";

vi.mock("./followed", () => ({ listDueTitles: vi.fn() }));
vi.mock("./refresh", () => ({ refreshTitles: vi.fn() }));
vi.mock("./returning", () => ({ reopenReturnedShows: vi.fn() }));

describe("runReleaseJob", () => {
  const due = [{ tmdbId: 1, contentType: "tv" as const }];

  beforeEach(() => {
    vi.mocked(listDueTitles).mockResolvedValue(due);
    vi.mocked(reopenReturnedShows).mockResolvedValue(2);
  });

  it("refreshes what is due, then reopens returned shows", async () => {
    const counts = { refreshed: 1, failed: 0, leftOver: 0 };
    vi.mocked(refreshTitles).mockResolvedValue(counts);

    expect(await runReleaseJob()).toEqual({ ...counts, reopened: 2 });

    const [titles, options] = vi.mocked(refreshTitles).mock.calls[0]!;
    expect(titles).toBe(due);
    expect(options!.deadline! - Date.now()).toBeLessThanOrEqual(240_000);
  });

  it("still reopens returned shows when refreshing fails, and reports it", async () => {
    vi.mocked(listDueTitles).mockRejectedValue(new Error("database down"));

    await expect(runReleaseJob()).rejects.toThrow("database down");
    expect(reopenReturnedShows).toHaveBeenCalled();
  });
});
````

- [ ] **Step 2: Check that they fail**

Run: `pnpm vitest run src/lib/releases/job.test.ts src/app/api/cron`
Expected: both files fail to import the module they test.

- [ ] **Step 3: Write the code**

Create `src/app/api/cron/releases/route.ts`:

````ts
import { publicRoute } from "@/lib/api/route";
import { secretsMatch } from "@/lib/auth/secrets";
import { refreshReleases } from "@/lib/releases/contract";
import { runReleaseJob } from "@/lib/releases/job";

export const maxDuration = 300;

// GET /api/cron/releases - the daily job in vercel.json. Vercel sends
// CRON_SECRET as a bearer token. With no secret configured, nobody gets in.
export const GET = publicRoute(refreshReleases, {}, async ({ request }) => {
  const secret = process.env.CRON_SECRET;
  const authorization = request.headers.get("authorization") ?? "";
  if (!secret || !secretsMatch(authorization, `Bearer ${secret}`)) {
    console.warn("Release job: unauthorized attempt", {
      secretConfigured: !!secret,
    });
    return "unauthorized";
  }

  const summary = await runReleaseJob();
  console.info("Release job:", summary);
  return summary;
});
````

Create `src/lib/auth/secrets.ts`:

````ts
import { timingSafeEqual } from "node:crypto";

/**
 * Compares secrets in constant time. On a length mismatch it still runs a
 * comparison, so timing says nothing about where the two differ.
 */
export function secretsMatch(provided: string, expected: string): boolean {
  const providedBuf = Buffer.from(provided, "utf8");
  const expectedBuf = Buffer.from(expected, "utf8");
  if (providedBuf.length !== expectedBuf.length) {
    timingSafeEqual(expectedBuf, expectedBuf);
    return false;
  }
  return timingSafeEqual(providedBuf, expectedBuf);
}
````

Create `src/lib/releases/contract.ts`:

````ts
import { defineContract, type } from "../api/contract";
import type { ReleaseJobSummary } from "./job";

export const refreshReleases = defineContract({
  method: "GET",
  path: "/api/cron/releases",
  label: "Refresh release dates",
  response: type<ReleaseJobSummary>(),
  errors: {
    unauthorized: { status: 401, message: "Unauthorized" },
  },
});
````

Create `src/lib/releases/job.ts`:

````ts
import { listDueTitles } from "./followed";
import { type RefreshSummary,refreshTitles } from "./refresh";
import { reopenReturnedShows } from "./returning";

/** Leaves a minute of the function's 300 seconds for titles already started. */
const REFRESH_BUDGET_MS = 240_000;

export type ReleaseJobSummary = RefreshSummary & { reopened: number };

/** The daily run. Every step can be repeated, so running twice is harmless. */
export async function runReleaseJob(): Promise<ReleaseJobSummary> {
  const deadline = Date.now() + REFRESH_BUDGET_MS;
  const [refresh] = await Promise.allSettled([
    listDueTitles().then((titles) => refreshTitles(titles, { deadline })),
  ]);

  // Even if refreshing failed: the dates already stored still move on a day.
  const reopened = await reopenReturnedShows();

  if (refresh.status === "rejected") throw refresh.reason;
  return { ...refresh.value, reopened };
}
````

Create `vercel.json`:

````json
{
  "$schema": "https://openapi.vercel.sh/vercel.json",
  "crons": [{ "path": "/api/cron/releases", "schedule": "0 10 * * *" }]
}
````

Apply:

````diff
diff --git a/src/app/api/admin/device-claim/route.ts b/src/app/api/admin/device-claim/route.ts
index d8ad4e2..fddc63c 100644
--- a/src/app/api/admin/device-claim/route.ts
+++ b/src/app/api/admin/device-claim/route.ts
@@ -1,28 +1,13 @@
-import { timingSafeEqual } from "node:crypto";
-
 import { eq } from "drizzle-orm";
 
 import { invalidInput, publicRoute } from "@/lib/api/route";
 import * as authApi from "@/lib/auth/contract";
 import { adminDeviceClaimBody } from "@/lib/auth/schemas";
+import { secretsMatch } from "@/lib/auth/secrets";
 import { db, users } from "@/lib/db";
 import { getClientIp } from "@/lib/net/client-ip";
 import { initiateClaim } from "@/lib/profile/devices/service";
 
-// Constant-time secret comparison that does not leak via early return or via
-// timing correlated with how many leading characters match. When lengths
-// differ we still run a fixed comparison so timing stays independent of the
-// mismatch position, then fail.
-function secretsMatch(provided: string, expected: string): boolean {
-  const providedBuf = Buffer.from(provided, "utf8");
-  const expectedBuf = Buffer.from(expected, "utf8");
-  if (providedBuf.length !== expectedBuf.length) {
-    timingSafeEqual(expectedBuf, expectedBuf);
-    return false;
-  }
-  return timingSafeEqual(providedBuf, expectedBuf);
-}
-
 // POST /api/admin/device-claim - issue a passkey claim for a user, authorized
 // by the `x-admin-secret` header. The secret is checked before the body is
 // read, so an unauthorized caller learns nothing about the expected input and
````


- [ ] **Step 4: Check that everything passes**

Run: `pnpm vitest run src/lib/releases src/app/api/cron src/app/api/admin`
Expected: all pass.

Run `pnpm typecheck` and `pnpm lint:ci`. Expected: no errors.

- [ ] **Step 5: Commit**

```bash
git add src/lib/releases src/lib/auth src/app/api vercel.json
git commit -m "feat: refresh release dates daily" -m "Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"
```

---

### Task 6: Calendar API

Turns stored dates into calendar entries for one user.

**Files:**
- Test: `src/app/api/calendar/route.test.ts`
- Create: `src/app/api/calendar/route.ts`
- Test: `src/lib/calendar/entries.test.ts`
- Create: `src/lib/calendar/entries.ts`
- Test: `src/lib/calendar/service.dbtest.ts`
- Create: `src/lib/calendar/service.ts`

**Interfaces:**
- Consumes: `refreshTitles`, `listMissingTitles`, `calendarStart` (Task 2); `cacheColumns`, `mapToContent` (Task 1); the types and contract (Task 4).
- Produces: `getCalendar(user: Pick<User, "id" | "timezone" | "country">): Promise<CalendarResponse>` and `GET /api/calendar`.


- [ ] **Step 1: Write the failing tests**

Create `src/app/api/calendar/route.test.ts`:

````ts
// @vitest-environment node
import { NextRequest } from "next/server";
import { describe, expect, it, vi } from "vitest";

import { getCalendar } from "@/lib/calendar/service";

import { GET } from "./route";

const user = { id: "user-1", timezone: "UTC", country: "AU" };

vi.mock("@/lib/auth/webauthn", () => ({
  getCurrentUser: vi.fn(async (token?: string) =>
    token === "valid" ? user : null,
  ),
}));
vi.mock("@/lib/calendar/service", () => ({ getCalendar: vi.fn() }));

const get = (cookie = "") =>
  GET(
    new NextRequest("http://localhost/api/calendar", { headers: { cookie } }),
  );

describe("GET /api/calendar", () => {
  it("returns the signed-in user's calendar", async () => {
    vi.mocked(getCalendar).mockResolvedValue({ pending: 0 } as any);

    const response = await get("session=valid");
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ pending: 0 });
    expect(getCalendar).toHaveBeenCalledWith(user);
  });

  it("returns 401 without a session", async () => {
    expect((await get()).status).toBe(401);
    expect(getCalendar).not.toHaveBeenCalled();
  });
});
````

Create `src/lib/calendar/entries.test.ts`:

````ts
import { describe, expect, it } from "vitest";

import {
  type EpisodeRow,
  sortEntries,
  toEpisodeEntries,
  toMovieEntries,
} from "./entries";
import type { MovieEntry } from "./types";

const row = (episode: number, overrides: Partial<EpisodeRow> = {}) => ({
  tmdbId: 1,
  season: 2,
  episode,
  name: null,
  airDate: "2027-01-05",
  isFinale: false,
  watched: false,
  seasonSize: 10,
  completedOn: null,
  ...overrides,
});

describe("toEpisodeEntries", () => {
  it("joins one season's episodes on one day", () => {
    const entries = toEpisodeEntries([
      row(3, { name: "Third" }),
      row(2, { name: "Second" }),
      row(4, { airDate: "2027-01-12" }),
      row(5, { season: 3 }),
    ]);

    expect(entries).toHaveLength(3);
    expect(entries[0]).toMatchObject({ first: 2, last: 3, count: 2, name: null });
  });

  it("names a single episode, but not with a placeholder", () => {
    const nameOf = (name: string | null) =>
      toEpisodeEntries([row(5, { name })])[0]!.name;

    expect(nameOf("Salt and Paper")).toBe("Salt and Paper");
    expect(nameOf("Episode 5")).toBeNull();
    expect(nameOf("Episode 5: The Return")).toBe("Episode 5: The Return");
    expect(nameOf(null)).toBeNull();
  });

  it("knows a season released all at once", () => {
    const all = [1, 2, 3].map((n) => row(n, { seasonSize: 3 }));
    expect(toEpisodeEntries(all)[0]!.wholeSeason).toBe(true);
    expect(toEpisodeEntries(all.slice(0, 2))[0]!.wholeSeason).toBe(false);
    expect(toEpisodeEntries([row(1, { seasonSize: 1 })])[0]!.wholeSeason).toBe(
      false,
    );
  });

  it("tags a premiere before a finale", () => {
    const tagOf = (...rows: EpisodeRow[]) => toEpisodeEntries(rows)[0]!.tag;
    expect(tagOf(row(1), row(2, { isFinale: true }))).toBe("newSeason");
    expect(tagOf(row(9), row(10, { isFinale: true }))).toBe("seasonFinale");
    expect(tagOf(row(4))).toBeNull();
  });

  it("counts a day as watched when all of it is, or the show was completed by then", () => {
    const watchedOf = (...rows: EpisodeRow[]) =>
      toEpisodeEntries(rows)[0]!.watched;
    expect(watchedOf(row(1, { watched: true }), row(2))).toBe(false);
    expect(
      watchedOf(row(1, { watched: true }), row(2, { watched: true })),
    ).toBe(true);
    expect(watchedOf(row(1, { completedOn: "2027-01-05" }))).toBe(true);
    expect(watchedOf(row(1, { completedOn: "2027-01-04" }))).toBe(false);
  });
});

describe("toMovieEntries", () => {
  const datesOf = (
    countryDates: { cinema: string | null; home: string | null } | null,
    primaryDate: string | null = "2026-12-16",
  ) =>
    toMovieEntries({ tmdbId: 5, primaryDate, countryDates, watched: false }).map(
      (entry) => [entry.date, entry.tags],
    );

  it("gives cinema and home their own days", () => {
    expect(datesOf({ cinema: "2026-12-18", home: "2027-02-01" })).toEqual([
      ["2026-12-18", ["inCinemas"]],
      ["2027-02-01", ["atHome"]],
    ]);
  });

  it("shares a day between both", () => {
    expect(datesOf({ cinema: "2026-12-18", home: "2026-12-18" })).toEqual([
      ["2026-12-18", ["inCinemas", "atHome"]],
    ]);
  });

  it("uses the main date, untagged, only without the country's", () => {
    expect(datesOf(null)).toEqual([["2026-12-16", []]]);
    expect(datesOf({ cinema: null, home: "2027-02-01" })).toEqual([
      ["2027-02-01", ["atHome"]],
    ]);
    expect(datesOf(null, null)).toEqual([]);
  });
});

describe("sortEntries", () => {
  it("orders by day, then title", () => {
    const movie = (tmdbId: number, date: string): MovieEntry => ({
      kind: "movie",
      tmdbId,
      date,
      tags: [],
      watched: false,
    });
    const names: Record<number, string> = { 1: "Zodiac", 2: "Alien", 3: "Heat" };

    expect(
      sortEntries(
        [movie(3, "2027-02-01"), movie(1, "2027-01-01"), movie(2, "2027-01-01")],
        (entry) => names[entry.tmdbId]!,
      ).map((entry) => entry.tmdbId),
    ).toEqual([2, 1, 3]);
  });
});
````

Create `src/lib/calendar/service.dbtest.ts`:

````ts
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { refreshTitles } from "@/lib/releases/refresh";
import {
  addEpisode,
  addTitle,
  addUser,
  emptyDatabase,
  follow,
  tick,
} from "@/test/db/fixtures";

import { getCalendar } from "./service";

vi.mock("@/lib/releases/refresh", () => ({ refreshTitles: vi.fn() }));

const refreshed = (count: number) =>
  vi
    .mocked(refreshTitles)
    .mockResolvedValue({ refreshed: count, failed: 0, leftOver: 0 });

async function viewer(country: string | null = "US", timezone = "UTC") {
  return { id: await addUser({ country, timezone }), country, timezone };
}

describe("getCalendar", () => {
  beforeEach(async () => {
    await emptyDatabase();
    vi.useFakeTimers({ now: new Date("2027-01-10T12:00:00Z"), toFake: ["Date"] });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("lists a followed show's episodes with what the user has ticked", async () => {
    const user = await viewer();
    await addTitle(1, "tv", "Shōgun", { tmdbStatus: "Returning Series" });
    await follow(user.id, 1, "tv", "watching");
    await addEpisode(1, 2, 1, "2027-01-05", { name: "The Return" });
    await addEpisode(1, 2, 2, "2027-01-12", { name: "Episode 2" });
    await addEpisode(1, 0, 1, "2027-01-12", { name: "A special" });
    await tick(user.id, 1, 2, 1);

    const calendar = await getCalendar(user);

    expect(calendar).toMatchObject({
      today: "2027-01-10",
      from: "2026-07-01",
      country: "US",
      pending: 0,
      undated: [],
    });
    expect(calendar.titles.map((t) => [t.title, t.watchStatus])).toEqual([
      ["Shōgun", "watching"],
    ]);
    expect(calendar.entries).toMatchObject([
      { date: "2027-01-05", name: "The Return", tag: "newSeason", watched: true },
      { date: "2027-01-12", name: null, tag: null, watched: false },
    ]);
  });

  it("leaves out dropped titles, other people's titles and old episodes", async () => {
    const user = await viewer();
    for (const [id, title] of [
      [1, "Dropped"],
      [2, "Someone else's"],
      [3, "Old"],
    ] as const)
      await addTitle(id, "tv", title, { tmdbStatus: "Returning Series" });
    await follow(user.id, 1, "tv", "dropped");
    await follow(await addUser(), 2, "tv", "watching");
    await follow(user.id, 3, "tv", "watching");
    await addEpisode(1, 1, 1, "2027-01-12");
    await addEpisode(2, 1, 1, "2027-01-12");
    await addEpisode(3, 1, 1, "2026-06-30");

    const calendar = await getCalendar(user);
    expect(calendar.entries).toEqual([]);
    expect(calendar.titles).toEqual([]);
  });

  it("uses the user's country for films, and the main date without one", async () => {
    const dates = {
      tmdbStatus: "Released",
      primaryDate: "2026-12-16",
      countryDates: { US: { cinema: "2026-12-18", home: "2027-02-01" } },
    };
    await addTitle(5, "movie", "Dune: Part Three", dates);

    const american = await viewer("US");
    const elsewhere = await viewer("NZ");
    const unset = await viewer(null);
    const entriesFor = async (user: Awaited<ReturnType<typeof viewer>>) => {
      await follow(user.id, 5, "movie", "planning");
      const { entries } = await getCalendar(user);
      return entries.map((e) => [e.date, e.kind === "movie" && e.tags]);
    };

    expect(await entriesFor(american)).toEqual([
      ["2026-12-18", ["inCinemas"]],
      ["2027-02-01", ["atHome"]],
    ]);
    expect(await entriesFor(elsewhere)).toEqual([["2026-12-16", []]]);
    expect(await entriesFor(unset)).toEqual([["2026-12-16", []]]);
  });

  it("lists announced seasons and undated films, but not finished ones", async () => {
    const user = await viewer();
    await addTitle(1, "tv", "Severance", {
      tmdbStatus: "Returning Series",
      announcedSeason: 3,
    });
    await addTitle(2, "tv", "Cancelled show", {
      tmdbStatus: "Canceled",
      announcedSeason: 2,
    });
    await addTitle(3, "movie", "A film", { tmdbStatus: "Planned" });
    await addTitle(4, "movie", "Lost film", { tmdbStatus: "Released" });
    await follow(user.id, 1, "tv", "completed");
    await follow(user.id, 2, "tv", "completed");
    await follow(user.id, 3, "movie", "planning");
    await follow(user.id, 4, "movie", "planning");

    expect((await getCalendar(user)).undated).toEqual([
      { tmdbId: 3, contentType: "movie", season: null },
      { tmdbId: 1, contentType: "tv", season: 3 },
    ]);
  });

  it("works out today in the user's time zone", async () => {
    vi.setSystemTime(new Date("2027-01-10T23:30:00Z"));
    const dayIn = async (zone: string) =>
      (await getCalendar(await viewer("US", zone))).today;

    expect(await dayIn("Australia/Brisbane")).toBe("2027-01-11");
    expect(await dayIn("America/New_York")).toBe("2027-01-10");
  });

  it("fetches missing titles in batches and reports what is left", async () => {
    const user = await viewer();
    for (let id = 1; id <= 25; id++) await follow(user.id, id, "tv", "planning");

    refreshed(19);
    expect((await getCalendar(user)).pending).toBe(6);
    expect(vi.mocked(refreshTitles).mock.calls[0]![0]).toHaveLength(20);
  });

  it("reports nothing pending when no title could be fetched", async () => {
    const user = await viewer();
    await follow(user.id, 1, "tv", "planning");

    refreshed(0);
    expect((await getCalendar(user)).pending).toBe(0);
  });
});
````

- [ ] **Step 2: Check that they fail**

Run: `pnpm vitest run src/lib/calendar src/app/api/calendar; pnpm test:db src/lib/calendar`
Expected: every file fails to import the module it tests.

- [ ] **Step 3: Write the code**

Create `src/app/api/calendar/route.ts`:

````ts
import { authedRoute } from "@/lib/api/route";
import * as calendarApi from "@/lib/calendar/contract";
import { getCalendar } from "@/lib/calendar/service";

// GET /api/calendar - Release dates for everything the user follows
export const GET = authedRoute(calendarApi.getCalendar, {}, ({ user }) =>
  getCalendar(user),
);
````

Create `src/lib/calendar/entries.ts`:

````ts
import type { CountryReleaseDates } from "@/lib/db/schema";

import type { CalendarEntry, EpisodesEntry, MovieEntry } from "./types";

export interface EpisodeRow {
  tmdbId: number;
  season: number;
  episode: number;
  name: string | null;
  airDate: string;
  isFinale: boolean;
  watched: boolean;
  /** Episodes stored for this season, dated or not. */
  seasonSize: number;
  /** The day the user completed the show, or null if they have not. */
  completedOn: string | null;
}

export interface MovieRow {
  tmdbId: number;
  primaryDate: string | null;
  countryDates: CountryReleaseDates | null;
  watched: boolean;
}

function realName(name: string | null): string | null {
  return name && !/^Episode \d+$/i.test(name) ? name : null;
}

/** One entry per show, season and day. */
export function toEpisodeEntries(rows: EpisodeRow[]): EpisodesEntry[] {
  const days = new Map<string, EpisodeRow[]>();
  for (const row of rows) {
    const key = `${row.tmdbId}:${row.season}:${row.airDate}`;
    const day = days.get(key);
    if (day) day.push(row);
    else days.set(key, [row]);
  }

  return [...days.values()].map((day) => {
    day.sort((a, b) => a.episode - b.episode);
    const first = day[0]!;
    const last = day[day.length - 1]!;
    return {
      kind: "episodes",
      tmdbId: first.tmdbId,
      date: first.airDate,
      season: first.season,
      first: first.episode,
      last: last.episode,
      count: day.length,
      name: day.length === 1 ? realName(first.name) : null,
      wholeSeason: day.length > 1 && day.length === first.seasonSize,
      tag:
        first.episode === 1
          ? "newSeason"
          : day.some((row) => row.isFinale)
            ? "seasonFinale"
            : null,
      watched:
        day.every((row) => row.watched) ||
        (first.completedOn !== null && first.airDate <= first.completedOn),
    };
  });
}

/** A film's cinema and home releases, or its main date when neither is known. */
export function toMovieEntries({
  tmdbId,
  primaryDate,
  countryDates,
  watched,
}: MovieRow): MovieEntry[] {
  const entry = (date: string, tags: MovieEntry["tags"]): MovieEntry => ({
    kind: "movie",
    tmdbId,
    date,
    tags,
    watched,
  });

  const { cinema = null, home = null } = countryDates ?? {};
  if (cinema && cinema === home) return [entry(cinema, ["inCinemas", "atHome"])];

  const entries: MovieEntry[] = [];
  if (cinema) entries.push(entry(cinema, ["inCinemas"]));
  if (home) entries.push(entry(home, ["atHome"]));
  if (entries.length === 0 && primaryDate) entries.push(entry(primaryDate, []));
  return entries;
}

/** By day, then title, then season. */
export function sortEntries(
  entries: CalendarEntry[],
  titleOf: (entry: CalendarEntry) => string,
): CalendarEntry[] {
  const season = (entry: CalendarEntry) =>
    entry.kind === "episodes" ? entry.season : 0;
  return [...entries].sort(
    (a, b) =>
      a.date.localeCompare(b.date) ||
      titleOf(a).localeCompare(titleOf(b)) ||
      season(a) - season(b),
  );
}
````

Create `src/lib/calendar/service.ts`:

````ts
import { and, eq, gte, ne, sql } from "drizzle-orm";

import {
  ContentType,
  type CountryReleaseDates,
  db,
  episodeReleases,
  episodeWatchStatus,
  titleReleases,
  tmdbCache,
  type User,
  userContentStatus,
  WatchStatus,
  type WatchStatusEnum,
} from "@/lib/db";
import { listMissingTitles } from "@/lib/releases/followed";
import { refreshTitles } from "@/lib/releases/refresh";
import { calendarStart } from "@/lib/releases/tmdb";
import { getTimezoneDateKey } from "@/lib/time";
import { cacheColumns, mapToContent } from "@/lib/tmdb/cache-utils";

import { sortEntries, toEpisodeEntries, toMovieEntries } from "./entries";
import type { CalendarEntry, CalendarResponse, UndatedEntry } from "./types";

const FETCH_PER_REQUEST = 20;
const OVER_STATUSES = ["Ended", "Canceled", "Released"];

/** Fetches a batch of never-fetched titles and says how many are left. */
async function fetchMissing(userId: string): Promise<number> {
  const missing = await listMissingTitles(userId);
  if (missing.length === 0) return 0;
  const { refreshed } = await refreshTitles(
    missing.slice(0, FETCH_PER_REQUEST),
  );
  // Without progress, asking again would only repeat the failures.
  return refreshed > 0 ? missing.length - refreshed : 0;
}

function loadTitles(userId: string, country: string | null) {
  return db
    .select({
      cache: cacheColumns,
      status: userContentStatus.status,
      statusUpdatedAt: userContentStatus.updatedAt,
      tmdbStatus: titleReleases.tmdbStatus,
      primaryDate: titleReleases.primaryDate,
      announcedSeason: titleReleases.announcedSeason,
      countryDates: sql<CountryReleaseDates | null>`${titleReleases.countryDates} -> ${country ?? ""}::text`,
    })
    .from(userContentStatus)
    .innerJoin(
      titleReleases,
      and(
        eq(titleReleases.tmdbId, userContentStatus.tmdbId),
        eq(titleReleases.contentType, userContentStatus.contentType),
      ),
    )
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

function loadEpisodes(userId: string, from: string) {
  return db
    .select({
      tmdbId: episodeReleases.tmdbId,
      season: episodeReleases.seasonNumber,
      episode: episodeReleases.episodeNumber,
      name: episodeReleases.name,
      airDate: sql<string>`${episodeReleases.airDate}`,
      isFinale: episodeReleases.isFinale,
      watched: sql<boolean>`coalesce(${episodeWatchStatus.watched}, false)`,
      seasonSize: sql<number>`(
        select count(*)::int from episode_releases s
        where s.tmdb_id = ${episodeReleases.tmdbId}
          and s.season_number = ${episodeReleases.seasonNumber}
      )`,
    })
    .from(episodeReleases)
    .innerJoin(
      userContentStatus,
      and(
        eq(userContentStatus.userId, userId),
        eq(userContentStatus.tmdbId, episodeReleases.tmdbId),
        eq(userContentStatus.contentType, ContentType.TV),
        ne(userContentStatus.status, WatchStatus.DROPPED),
      ),
    )
    .leftJoin(
      episodeWatchStatus,
      and(
        eq(episodeWatchStatus.userId, userId),
        eq(episodeWatchStatus.tmdbId, episodeReleases.tmdbId),
        eq(episodeWatchStatus.seasonNumber, episodeReleases.seasonNumber),
        eq(episodeWatchStatus.episodeNumber, episodeReleases.episodeNumber),
      ),
    )
    .where(
      and(
        gte(episodeReleases.airDate, from),
        gte(episodeReleases.seasonNumber, 1),
      ),
    );
}

export async function getCalendar(
  user: Pick<User, "id" | "timezone" | "country">,
): Promise<CalendarResponse> {
  const pending = await fetchMissing(user.id);

  const today = getTimezoneDateKey(new Date(), user.timezone);
  const from = calendarStart(today);
  const [titleRows, episodeRows] = await Promise.all([
    loadTitles(user.id, user.country),
    loadEpisodes(user.id, from),
  ]);

  const completedOn = new Map<number, string>();
  const entries: CalendarEntry[] = [];
  const undated: UndatedEntry[] = [];

  for (const row of titleRows) {
    const { tmdbId, contentType } = row.cache;
    const completed = row.status === WatchStatus.COMPLETED;
    const over = OVER_STATUSES.includes(row.tmdbStatus ?? "");

    if (contentType === ContentType.MOVIE) {
      const dates = toMovieEntries({ tmdbId, ...row, watched: completed });
      entries.push(...dates.filter((entry) => entry.date >= from));
      if (dates.length === 0 && !over)
        undated.push({ tmdbId, contentType: ContentType.MOVIE, season: null });
      continue;
    }

    if (completed)
      completedOn.set(
        tmdbId,
        getTimezoneDateKey(row.statusUpdatedAt, user.timezone),
      );
    if (row.announcedSeason !== null && !over)
      undated.push({
        tmdbId,
        contentType: ContentType.TV,
        season: row.announcedSeason,
      });
  }

  entries.push(
    ...toEpisodeEntries(
      episodeRows.map((row) => ({
        ...row,
        completedOn: completedOn.get(row.tmdbId) ?? null,
      })),
    ),
  );

  const key = (contentType: string, tmdbId: number) =>
    `${contentType}:${tmdbId}`;
  const entryKey = (entry: CalendarEntry) =>
    key(entry.kind === "movie" ? "movie" : "tv", entry.tmdbId);
  const titles = new Map(
    titleRows.map((row) => [
      key(row.cache.contentType, row.cache.tmdbId),
      {
        ...mapToContent(row.cache),
        watchStatus: row.status as WatchStatusEnum,
        statusUpdatedAt: row.statusUpdatedAt.toISOString(),
      },
    ]),
  );
  const titleOf = (id: string) => titles.get(id)?.title ?? "";

  // The two queries are separate statements, so a title can vanish in between.
  const known = entries.filter((entry) => titles.has(entryKey(entry)));
  const used = new Set([
    ...known.map(entryKey),
    ...undated.map((entry) => key(entry.contentType, entry.tmdbId)),
  ]);

  return {
    today,
    from,
    country: user.country,
    pending,
    titles: [...titles].flatMap(([id, title]) => (used.has(id) ? title : [])),
    entries: sortEntries(known, (entry) => titleOf(entryKey(entry))),
    undated: undated.sort((a, b) =>
      titleOf(key(a.contentType, a.tmdbId)).localeCompare(
        titleOf(key(b.contentType, b.tmdbId)),
      ),
    ),
  };
}
````


- [ ] **Step 4: Check that everything passes**

Run: `pnpm vitest run src/lib/calendar src/app/api/calendar && pnpm test:db src/lib/calendar`
Expected: all pass.

Run `pnpm typecheck` and `pnpm lint:ci`. Expected: no errors.

- [ ] **Step 5: Commit**

```bash
git add src/lib/calendar src/app/api/calendar
git commit -m "feat: serve the release calendar" -m "Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"
```

---

### Task 7: Calendar page and navigation

The page itself, and its place in both navigation bars.

**Files:**
- Create: `src/app/(authenticated)/(shell)/calendar/page.tsx`
- Test: `src/components/calendar/CalendarClient.test.tsx`
- Create: `src/components/calendar/CalendarClient.tsx`
- Modify: `src/app/(authenticated)/requireUser.test.tsx`
- Modify: `src/app/robots.ts`
- Modify: `src/components/shell/AppShell.test.tsx`
- Modify: `src/components/shell/nav.test.ts`
- Modify: `src/components/shell/nav.ts`

**Interfaces:**
- Consumes: everything Task 4 produces.
- Produces: `/calendar`, and `"calendar"` as a `NavKey`.


- [ ] **Step 1: Write the failing tests**

Create `src/components/calendar/CalendarClient.test.tsx`:

````tsx
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { CalendarResponse, EpisodesEntry } from "@/lib/calendar/types";

import { CalendarClient } from "./CalendarClient";

vi.mock("@/components/content/ContentDetailsModal", () => ({
  ContentDetailsModal: ({ content, isOpen, onClose }: any) =>
    isOpen ? (
      <div role="dialog" aria-label={content.title}>
        <button onClick={onClose}>Close dialog</button>
      </div>
    ) : null,
}));
vi.mock("@/hooks/useMonthInView", () => ({ useMonthInView: () => null }));

const TODAY = "2027-01-10";

const title = (tmdbId: number, contentType: "tv" | "movie", name: string) =>
  ({ tmdbId, contentType, title: name, posterPath: null }) as any;

const episode = (
  date: string,
  overrides: Partial<EpisodesEntry> = {},
): EpisodesEntry => ({
  kind: "episodes",
  tmdbId: 1,
  date,
  season: 2,
  first: 1,
  last: 1,
  count: 1,
  name: null,
  wholeSeason: false,
  tag: null,
  watched: false,
  ...overrides,
});

const calendar = (
  overrides: Partial<CalendarResponse> = {},
): CalendarResponse => ({
  today: TODAY,
  from: "2026-07-01",
  country: "US",
  pending: 0,
  titles: [title(1, "tv", "Shōgun"), title(5, "movie", "Dune: Part Three")],
  entries: [
    episode("2026-11-10", { name: "November episode" }),
    episode("2026-12-29", { name: "The Return", watched: true }),
    episode("2027-01-12", { name: "Salt and Paper", tag: "seasonFinale" }),
    {
      kind: "movie",
      tmdbId: 5,
      date: "2027-02-01",
      tags: ["atHome"],
      watched: false,
    },
  ],
  undated: [],
  ...overrides,
});

const fetchMock = vi.fn();
const respond = (...responses: CalendarResponse[]) => {
  for (const body of responses)
    fetchMock.mockResolvedValueOnce({ ok: true, json: async () => body });
};

function renderCalendar() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <CalendarClient />
    </QueryClientProvider>,
  );
}

describe("CalendarClient", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
    Element.prototype.scrollIntoView = vi.fn();
    window.scrollBy = vi.fn() as any;
  });

  it("opens at today, with nothing earlier", async () => {
    respond(calendar());
    renderCalendar();
    expect(screen.getByRole("status")).toHaveAccessibleName("Loading calendar");

    expect(await screen.findByText("Nothing out today")).toBeVisible();
    expect(screen.getByText("S2E1 · Salt and Paper")).toBeVisible();
    expect(screen.getByText("Season Finale")).toBeVisible();
    expect(screen.getByText("At Home")).toBeVisible();
    expect(screen.queryByText(/The Return/)).not.toBeInTheDocument();
  });

  it("shows one earlier month at a time, skipping none that has something", async () => {
    respond(calendar());
    renderCalendar();
    const button = await screen.findByRole("button", { name: "Show Earlier" });

    await userEvent.click(button);
    expect(screen.getByText("S2E1 · The Return")).toBeVisible();
    expect(screen.getByText("Watched")).toBeVisible();
    expect(screen.queryByText(/November episode/)).not.toBeInTheDocument();

    await userEvent.click(button);
    expect(screen.getByText(/November episode/)).toBeVisible();
    expect(button).not.toBeInTheDocument();
  });

  it("filters by type", async () => {
    respond(calendar());
    renderCalendar();
    const [filter] = await screen.findAllByRole("radiogroup", { name: "Show" });

    await userEvent.click(within(filter!).getByRole("radio", { name: "Movies" }));
    expect(screen.queryByText(/Salt and Paper/)).not.toBeInTheDocument();
    expect(screen.getByText("Dune: Part Three")).toBeVisible();
  });

  it("jumps to the next day with something, revealing earlier months", async () => {
    respond(calendar());
    renderCalendar();
    await userEvent.click(
      await screen.findByRole("button", { name: "Jump to a date" }),
    );
    const dialog = await screen.findByRole("dialog");
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Previous month" }),
    );
    await userEvent.click(
      within(dialog).getByRole("button", { name: /\b20\b.*nothing out/ }),
    );

    expect(await screen.findByText("S2E1 · The Return")).toBeInTheDocument();
    await waitFor(() =>
      expect(document.activeElement).toHaveAttribute("id", "day-2026-12-29"),
    );
    expect(Element.prototype.scrollIntoView).toHaveBeenCalledTimes(1);
  });

  it("opens a title's details and refreshes when they close", async () => {
    respond(calendar(), calendar({ entries: [] }));
    renderCalendar();
    await userEvent.click(
      await screen.findByRole("button", { name: /Salt and Paper/ }),
    );
    expect(screen.getByRole("dialog", { name: "Shōgun" })).toBeVisible();

    await userEvent.click(screen.getByText("Close dialog"));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
  });

  it("keeps asking while titles are being added, then stops", async () => {
    respond(calendar({ pending: 22 }), calendar({ pending: 0 }));
    renderCalendar();

    expect(
      await screen.findByText("Adding dates for 22 more titles…"),
    ).toBeVisible();
    await waitFor(() =>
      expect(screen.queryByText(/Adding dates/)).not.toBeInTheDocument(),
    );
    await new Promise((resolve) => setTimeout(resolve, 700));
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("lists titles with no date", async () => {
    respond(
      calendar({
        undated: [
          { tmdbId: 1, contentType: "tv", season: 3 },
          { tmdbId: 5, contentType: "movie", season: null },
        ],
      }),
    );
    renderCalendar();
    expect(
      await screen.findByRole("heading", { name: "No Date Yet" }),
    ).toBeVisible();
    expect(screen.getByText("Season 3 announced")).toBeVisible();
  });

  it("asks for a country only when it would change a movie's date", async () => {
    respond(calendar({ country: null }));
    renderCalendar();
    expect(
      await screen.findByRole("link", { name: "Set your country" }),
    ).toHaveAttribute("href", "/profile#streaming");

    const [filter] = screen.getAllByRole("radiogroup", { name: "Show" });
    await userEvent.click(within(filter!).getByRole("radio", { name: "Shows" }));
    expect(
      screen.queryByRole("link", { name: "Set your country" }),
    ).not.toBeInTheDocument();
  });

  it("says what to do when nothing is followed, or no movies are coming", async () => {
    respond(calendar({ titles: [], entries: [] }));
    const { unmount } = renderCalendar();
    expect(await screen.findByText("Nothing to look forward to")).toBeVisible();
    expect(
      screen.getByRole("link", { name: "Discover Content" }),
    ).toHaveAttribute("href", "/search");
    unmount();

    respond(calendar({ entries: [episode("2027-01-12")] }));
    renderCalendar();
    const [filter] = await screen.findAllByRole("radiogroup", { name: "Show" });
    await userEvent.click(within(filter!).getByRole("radio", { name: "Movies" }));
    expect(screen.getByText("No movies coming up")).toBeVisible();
  });

  it("offers another try when loading fails", async () => {
    fetchMock.mockResolvedValueOnce({ ok: false, status: 500, json: async () => ({}) });
    respond(calendar());
    renderCalendar();

    expect(
      await screen.findByText("Couldn't load your calendar"),
    ).toBeVisible();
    await userEvent.click(screen.getByRole("button", { name: "Try Again" }));
    expect(await screen.findByText("Nothing out today")).toBeVisible();
  });
});
````

Apply:

````diff
diff --git a/src/app/(authenticated)/requireUser.test.tsx b/src/app/(authenticated)/requireUser.test.tsx
index 23fb821..a4d13ce 100644
--- a/src/app/(authenticated)/requireUser.test.tsx
+++ b/src/app/(authenticated)/requireUser.test.tsx
@@ -202,6 +202,7 @@ describe("authenticated pages with no session", () => {
 
     const covered = [
       "/activity",
+      "/calendar",
       "/dashboard",
       "/lists",
       "/lists/[id]",
diff --git a/src/components/shell/AppShell.test.tsx b/src/components/shell/AppShell.test.tsx
index dcd0cb5..46bf7fc 100644
--- a/src/components/shell/AppShell.test.tsx
+++ b/src/components/shell/AppShell.test.tsx
@@ -63,6 +63,7 @@ describe("AppShell", () => {
       const link = (name: string) => within(nav).getByRole("link", { name });
       expect(link("Home")).toHaveAttribute("href", "/dashboard");
       expect(link("Lists")).toHaveAttribute("href", "/lists");
+      expect(link("Calendar")).toHaveAttribute("href", "/calendar");
       expect(link("Discover")).toHaveAttribute("href", "/search");
     }
     expect(screen.getByText("Page")).toBeInTheDocument();
diff --git a/src/components/shell/nav.test.ts b/src/components/shell/nav.test.ts
index 18423c0..2360d3e 100644
--- a/src/components/shell/nav.test.ts
+++ b/src/components/shell/nav.test.ts
@@ -9,6 +9,7 @@ describe("navKeyFor", () => {
     ["/lists", "lists"],
     ["/lists/archived", "lists"],
     ["/lists/abc", "lists"],
+    ["/calendar", "calendar"],
     ["/search", "discover"],
     ["/profile", "profile"],
     ["/series-finale/2026", "profile"],
````

- [ ] **Step 2: Check that they fail**

Run: `pnpm vitest run src/components/calendar src/components/shell 'src/app/(authenticated)'`
Expected: `CalendarClient` cannot be imported, both navs have no Calendar link, and the list of guarded pages does not match.

- [ ] **Step 3: Write the code**

Create `src/app/(authenticated)/(shell)/calendar/page.tsx`:

````tsx
import { CalendarClient } from "@/components/calendar/CalendarClient";

import { requireUser } from "../../requireUser";

export default async function CalendarPage() {
  await requireUser("/calendar");

  return <CalendarClient />;
}
````

Create `src/components/calendar/CalendarClient.tsx`:

````tsx
"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowUp,
  Calendar,
  ChevronDown,
  type LucideIcon,
  Search,
  Ticket,
  Tv,
} from "lucide-react";
import Link from "next/link";
import {
  useCallback,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import { ContentDetailsModal } from "@/components/content/ContentDetailsModal";
import { PageHeading } from "@/components/shell/PageHeading";
import { Button } from "@/components/ui/Button";
import { afterBackToClose } from "@/hooks/useBackToClose";
import { useMonthInView } from "@/hooks/useMonthInView";
import { api } from "@/lib/api/client";
import * as calendarApi from "@/lib/calendar/contract";
import type {
  CalendarEntry,
  CalendarResponse,
  UndatedEntry,
} from "@/lib/calendar/types";
import type { TMDBContent } from "@/lib/content-status/types";
import { refetchOnResume } from "@/lib/refetch-on-resume";

import { CalendarAgenda, dayId } from "./CalendarAgenda";
import { CalendarFilter, type CalendarFilterValue } from "./CalendarFilter";
import { CalendarSkeleton } from "./CalendarSkeleton";
import { formatDay, groupByMonth, monthOf } from "./days";
import { JumpToDate } from "./JumpToDate";
import { MonthGrid } from "./MonthGrid";
import { NoDateYet } from "./NoDateYet";

const QUERY_KEY = ["calendar"];
/** Between batches while the server fetches titles it has never seen. */
const PENDING_REFETCH_MS = 500;

export function CalendarClient() {
  const [filter, setFilter] = useState<CalendarFilterValue>("all");
  const { data, isError, isFetching, refetch } = useQuery({
    queryKey: QUERY_KEY,
    queryFn: ({ signal }) =>
      api(calendarApi.getCalendar, undefined, { signal }),
    refetchInterval: ({ state }) =>
      state.status === "success" && state.data?.pending
        ? PENDING_REFETCH_MS
        : false,
    refetchOnWindowFocus: refetchOnResume,
  });

  if (data) {
    return <CalendarPage data={data} filter={filter} onFilter={setFilter} />;
  }

  return (
    <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <PageHeading title="Calendar" />
      {isError ? (
        <div className="py-12 text-center">
          <p className="mb-4 text-gray-300">Couldn&apos;t load your calendar</p>
          <Button
            variant="outline"
            loading={isFetching}
            onClick={() => refetch()}
          >
            Try Again
          </Button>
        </div>
      ) : (
        <CalendarSkeleton />
      )}
    </main>
  );
}

const typeOf = (entry: CalendarEntry | UndatedEntry) =>
  "contentType" in entry
    ? entry.contentType
    : entry.kind === "movie"
      ? "movie"
      : "tv";

interface CalendarPageProps {
  data: CalendarResponse;
  filter: CalendarFilterValue;
  onFilter: (filter: CalendarFilterValue) => void;
}

function CalendarPage({ data, filter, onFilter }: CalendarPageProps) {
  const { today, from, country, pending } = data;
  const queryClient = useQueryClient();
  const [shownFrom, setShownFrom] = useState(today);
  const [jumpOpen, setJumpOpen] = useState(false);
  const [opened, setOpened] = useState<TMDBContent | null>(null);
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const agendaRef = useRef<HTMLDivElement>(null);

  const titles = useMemo(
    () => new Map(data.titles.map((t) => [`${t.contentType}:${t.tmdbId}`, t])),
    [data.titles],
  );
  const titleFor = useCallback(
    (entry: CalendarEntry | UndatedEntry) =>
      titles.get(`${typeOf(entry)}:${entry.tmdbId}`),
    [titles],
  );

  const { entries, undated } = useMemo(() => {
    const matches = (entry: CalendarEntry | UndatedEntry) =>
      filter === "all" || typeOf(entry) === filter;
    return {
      entries: data.entries.filter(matches),
      undated: data.undated.filter(matches),
    };
  }, [data, filter]);

  // `today` can move on while the page is open; never hide it.
  const start = shownFrom < today ? shownFrom : today;
  const earlier = entries.findLast((entry) => entry.date < start);
  const months = useMemo(
    () => groupByMonth(entries.filter((e) => e.date >= start), today),
    [entries, start, today],
  );

  const monthInView = useMonthInView(agendaRef, months) ?? monthOf(today);
  const lastEntryDay = entries.at(-1)?.date ?? today;
  const lastMonth = monthOf(lastEntryDay > today ? lastEntryDay : today);

  // Earlier months go in above what is being read, so hold it still.
  const held = useRef<{ day: string; top: number } | null>(null);
  const jumpTo = useRef<string | null>(null);
  const jumpAfterClose = useRef<string | null>(null);
  useLayoutEffect(() => {
    if (jumpTo.current) {
      const row = document.getElementById(dayId(jumpTo.current));
      jumpTo.current = null;
      held.current = null;
      row?.scrollIntoView();
    } else if (held.current) {
      const { day, top } = held.current;
      held.current = null;
      const row = document.getElementById(dayId(day));
      if (row) window.scrollBy(0, row.getBoundingClientRect().top - top);
    }
  });

  const showEarlier = () => {
    if (!earlier) return;
    const day = months[0]!.days[0]!.day;
    const row = document.getElementById(dayId(day));
    if (row) held.current = { day, top: row.getBoundingClientRect().top };
    setShownFrom(`${monthOf(earlier.date)}-01`);
  };

  const [, rerender] = useState(0);
  const pickDay = (day: string) => {
    const days = [...entries.map((entry) => entry.date), today].sort();
    const target = days.find((d) => d >= day) ?? days.at(-1)!;
    if (target < start) setShownFrom(`${monthOf(target)}-01`);
    if (jumpOpen) {
      jumpAfterClose.current = target;
      setJumpOpen(false);
    } else {
      jumpTo.current = target;
      rerender((count) => count + 1);
    }
  };

  const onJumpClosed = () => {
    const day = jumpAfterClose.current;
    if (!day) return;
    jumpAfterClose.current = null;
    afterBackToClose(() => {
      const row = document.getElementById(dayId(day));
      row?.scrollIntoView();
      row?.focus({ preventScroll: true });
    });
  };

  const open = useCallback((title: TMDBContent) => {
    setOpened(title);
    setIsDialogOpen(true);
  }, []);

  const hasUpcoming = entries.some((entry) => entry.date >= today);
  const isEmpty = entries.length === 0 && undated.length === 0;
  const followsMovie = data.titles.some((t) => t.contentType === "movie");

  const monthGrid = (
    <MonthGrid
      entries={entries}
      today={today}
      firstMonth={monthOf(from)}
      lastMonth={lastMonth}
      month={monthInView}
      onPick={pickDay}
    />
  );

  return (
    <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 [overflow-anchor:none]">
      <PageHeading
        title="Calendar"
        actions={
          <>
            <Button
              variant="outline"
              className="lg:hidden"
              aria-label="Jump to a date"
              onClick={() => setJumpOpen(true)}
            >
              <Calendar className="mr-2 h-4 w-4" />
              {formatDay(`${monthInView}-01`, { month: "long" })}
              <ChevronDown className="ml-2 h-4 w-4" />
            </Button>
            <div className="hidden sm:block">
              <CalendarFilter value={filter} onChange={onFilter} />
            </div>
          </>
        }
      />
      <div className="mb-6 sm:hidden">
        <CalendarFilter value={filter} onChange={onFilter} />
      </div>

      {pending > 0 && (
        <p role="status" className="mb-4 text-sm text-gray-400">
          Adding dates for {pending} more {pending === 1 ? "title" : "titles"}…
        </p>
      )}
      {country === null && followsMovie && filter !== "tv" && (
        <p className="mb-4 text-sm text-gray-400">
          <Link
            href="/profile#streaming"
            className="text-red-400 underline underline-offset-4 hover:text-red-300"
          >
            Set your country
          </Link>{" "}
          to see local movie dates.
        </p>
      )}

      {isEmpty ? (
        pending === 0 && (
          <EmptyState kind={data.titles.length === 0 ? "all" : filter} />
        )
      ) : (
        <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_320px] lg:gap-10">
          <div ref={agendaRef}>
            {earlier && (
              <div className="mb-4 flex justify-center">
                <Button variant="ghost" onClick={showEarlier}>
                  <ArrowUp className="mr-2 h-4 w-4" />
                  Show Earlier
                </Button>
              </div>
            )}
            {(hasUpcoming || start < today) && (
              <CalendarAgenda
                months={months}
                today={today}
                titleFor={titleFor}
                onOpen={open}
              />
            )}
            {!hasUpcoming && <EmptyState kind={filter} />}
          </div>
          <aside className="space-y-4 lg:sticky lg:top-24 lg:max-h-[calc(100dvh-7rem)] lg:self-start lg:overflow-y-auto">
            <div className="hidden rounded-xl border border-gray-800 bg-gray-900 p-4 lg:block">
              {monthGrid}
            </div>
            <NoDateYet entries={undated} titleFor={titleFor} onOpen={open} />
          </aside>
        </div>
      )}

      <JumpToDate
        isOpen={jumpOpen}
        onClose={() => setJumpOpen(false)}
        onClosed={onJumpClosed}
      >
        {monthGrid}
      </JumpToDate>

      {opened && (
        <ContentDetailsModal
          key={`${opened.contentType}:${opened.tmdbId}`}
          content={opened}
          isOpen={isDialogOpen}
          onClose={() => {
            setIsDialogOpen(false);
            void queryClient.invalidateQueries({ queryKey: QUERY_KEY });
          }}
        />
      )}
    </main>
  );
}

const EMPTY: Record<
  CalendarFilterValue,
  { icon: LucideIcon; heading: string; hint: string }
> = {
  all: {
    icon: Calendar,
    heading: "Nothing to look forward to",
    hint: "Give a show or movie a watch status and its release dates will appear here.",
  },
  tv: {
    icon: Tv,
    heading: "No episodes coming up",
    hint: "Give a show a watch status to see when its next episode airs.",
  },
  movie: {
    icon: Ticket,
    heading: "No movies coming up",
    hint: "Mark an unreleased movie as Planning to see when it arrives in cinemas and at home.",
  },
};

function EmptyState({ kind }: { kind: CalendarFilterValue }) {
  const { icon: Icon, heading, hint } = EMPTY[kind];
  return (
    <div className="flex flex-col items-center py-12 text-center">
      <span className="mb-5 flex h-16 w-16 items-center justify-center rounded-full bg-gray-800">
        <Icon className="h-7 w-7 text-gray-400" aria-hidden />
      </span>
      <h2 className="mb-2 text-xl font-medium text-gray-100">{heading}</h2>
      <p className="mb-6 max-w-sm text-gray-400">{hint}</p>
      <Button asChild>
        <Link href="/search">
          <Search className="mr-2 h-4 w-4" />
          Discover Content
        </Link>
      </Button>
    </div>
  );
}
````

Apply:

````diff
diff --git a/src/app/robots.ts b/src/app/robots.ts
index 34e576c..04ed892 100644
--- a/src/app/robots.ts
+++ b/src/app/robots.ts
@@ -12,6 +12,7 @@ export default function robots(): MetadataRoute.Robots {
           "/api/",
           "/auth",
           "/auth/",
+          "/calendar",
           "/dashboard",
           "/lists",
           "/profile",
diff --git a/src/components/shell/nav.ts b/src/components/shell/nav.ts
index b95eaa5..7cd01df 100644
--- a/src/components/shell/nav.ts
+++ b/src/components/shell/nav.ts
@@ -1,6 +1,6 @@
-import { House, List, type LucideIcon, Search } from "lucide-react";
+import { Calendar, House, List, type LucideIcon, Search } from "lucide-react";
 
-export type NavKey = "home" | "lists" | "discover" | "profile";
+export type NavKey = "home" | "lists" | "calendar" | "discover" | "profile";
 
 export const NAV_ITEMS: Array<{
   key: NavKey;
@@ -10,6 +10,7 @@ export const NAV_ITEMS: Array<{
 }> = [
   { key: "home", label: "Home", href: "/dashboard", icon: House },
   { key: "lists", label: "Lists", href: "/lists", icon: List },
+  { key: "calendar", label: "Calendar", href: "/calendar", icon: Calendar },
   { key: "discover", label: "Discover", href: "/search", icon: Search },
 ];
 
@@ -17,6 +18,7 @@ const SECTIONS: Array<[path: string, key: NavKey]> = [
   ["/dashboard", "home"],
   ["/activity", "home"],
   ["/lists", "lists"],
+  ["/calendar", "calendar"],
   ["/search", "discover"],
   ["/profile", "profile"],
   ["/series-finale", "profile"],
````


- [ ] **Step 4: Check that everything passes**

Run: `pnpm vitest run src/components src/hooks 'src/app/(authenticated)'`
Expected: all pass.

Run `pnpm typecheck` and `pnpm lint:ci`. Expected: no errors.

- [ ] **Step 5: Commit**

```bash
git add src/components 'src/app/(authenticated)' src/app/robots.ts
git commit -m "feat: add the Calendar page" -m "Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"
```

---

### Task 8: Documentation and help

Rewrites the passages that describe the old mechanism, and adds the calendar and the job.

**Files:**
- Create: `content/help/tracking/release-calendar.md`
- Create: `docs/domain/releases.md`
- Modify: `.design-sync/conventions.md`
- Modify: `.env.example`
- Modify: `README.md`
- Modify: `content/help/tracking/index.md`
- Modify: `content/help/tracking/track-tv-episodes.md`
- Modify: `content/help/tracking/watch-status-explained.md`
- Modify: `content/help/tracking/weekly-tv-schedule.md`
- Modify: `docs/README.md`
- Modify: `docs/api/openapi.yaml`
- Modify: `docs/database/schema.md`
- Modify: `docs/domain/activity.md`
- Modify: `docs/domain/content-status.md`
- Modify: `docs/domain/episodes.md`
- Modify: `docs/domain/schedules.md`
- Modify: `docs/integrations/tmdb.md`
- Modify: `docs/testing/overview.md`

**Interfaces:** none.

- [ ] **Step 1: Write the documentation**

Existing help files start with a byte order mark. Keep it, and start `release-calendar.md` with one too.

Create `content/help/tracking/release-calendar.md`:

````markdown
---
title: "Release Calendar: See What’s Coming"
description: See when new episodes, seasons and movies come out for everything you follow.
order: 5
lastUpdated: 2026-12-30
---

The calendar lists when everything you follow comes out. Open **Calendar** in the navigation.

## What Appears

Every show and movie you’ve given a watch status, except **Dropped**.

- **Episodes** show their number and, once it’s known, their name.
- **New Season** and **Season Finale** mark the first and last episodes of a season. Finales are sometimes only confirmed close to the date.
- **In Cinemas** and **At Home** mark a movie’s two releases. At Home can mean streaming, renting or buying.
- **No Date Yet** lists seasons and movies that have been announced without a date.

Anything you’ve watched is dimmed and marked **Watched**.

## Get Around

- Choose **All**, **Shows** or **Movies** to filter.
- Pick a day in the month view to jump to it. On a phone or tablet, open the month view with the button at the top.
- Select **Show Earlier** to go back, up to about six months.
- Select a title to open its details, change its status or mark episodes watched.

If you’ve just followed a lot of titles, their dates are added over the next few moments.

## Good to Know

- **Movie dates depend on your country.** Without one, you’ll see the movie’s main release date. Read: [Set Your Region and Streaming Providers](/help/getting-started/set-your-region-and-streaming-providers).
- **Episode dates are usually those of the show’s home country.** Air times aren’t available, so an evening show from the US can appear a day early in places like Australia.
- **Dates update once a day**, so a change can take a day to appear.
- **Finished shows come back.** When a completed show returns, it moves back to **Watching**. Read: [Watch Status Explained](/help/tracking/watch-status-explained).

## Related Articles

- [Weekly TV Schedule](/help/tracking/weekly-tv-schedule)
- [Track TV Episodes](/help/tracking/track-tv-episodes)
````

Create `docs/domain/releases.md`:

````markdown
# Releases Domain

When things come out: the data behind the release calendar, and the one place that notices a finished show has returned.

## Primary References

- Reading TMDB's answers (pure): [tmdb.ts](../../src/lib/releases/tmdb.ts)
- Fetching and storing: [refresh.ts](../../src/lib/releases/refresh.ts)
- Which titles are due: [followed.ts](../../src/lib/releases/followed.ts)
- Returning shows: [returning.ts](../../src/lib/releases/returning.ts)
- The daily job: [job.ts](../../src/lib/releases/job.ts), [cron/releases/route.ts](../../src/app/api/cron/releases/route.ts), [vercel.json](../../vercel.json)
- The calendar: [calendar/service.ts](../../src/lib/calendar/service.ts), [entries.ts](../../src/lib/calendar/entries.ts), [CalendarClient.tsx](../../src/components/calendar/CalendarClient.tsx)

## Data

`title_releases` and `episode_releases` are global. A title is fetched once however many people follow it. See [schema.md](../database/schema.md#title_releases).

- Dates are calendar days. TMDB gives no time, and an episode's date is usually its home country's.
- Only seasons that can hold an episode in the calendar's range are fetched. Specials never are.
- A film has a cinema and a home date per country. Home is TMDB's "digital" date, which covers renting and buying as well as streaming.
- A 404 stores a row with no dates, so the title is not asked about daily. Any other failure stores nothing and keeps the old dates.

## The Daily Job

Vercel calls `GET /api/cron/releases` once a day, at some point between 10:00 and 10:59 UTC, with `Authorization: Bearer $CRON_SECRET`. At that hour UTC-10 to UTC+13 share one calendar date, so a single run lands on the right day almost everywhere.

1. List every followed title that is due: daily for shows still running and films not yet out or less than a year old, monthly for the rest. Dropped titles do not count.
2. Refresh them four at a time, never-fetched first and then oldest, for up to 240 seconds. The rest are first in line the next day.
3. Reopen returned shows, even if step 2 failed.

Vercel does not retry a failed run and may run one twice. Both are harmless.

To run it by hand, use Run on the project's Cron Jobs page in Vercel, or:

```bash
curl -H "Authorization: Bearer $CRON_SECRET" http://localhost:3000/api/cron/releases
```

The response counts what happened: `{ refreshed, failed, leftOver, reopened }`. If it answers 401, `CRON_SECRET` is missing or wrong. The calendar still works, but dates go stale and returned shows are not noticed.

Titles nobody has fetched yet are also fetched on demand, 20 per calendar request.

## Returning Shows

`reopenReturnedShows()` is the only place a returning show is detected. It moves a show from `completed` to `watching` when it has an episode that:

- is in season 1 or later
- aired after the day the user completed the show, and on or before today, both in the user's time zone
- the user has not ticked

The completion day is `user_content_status.updated_at`. Marking the show completed again therefore sticks until another episode airs. Paused, planning and dropped shows never move, and the change is not synced to list members.

## Tests

The SQL is tested against a real Postgres with `pnpm test:db`. See [testing](../testing/overview.md#database-tests).
````

Apply:

````diff
diff --git a/.design-sync/conventions.md b/.design-sync/conventions.md
index 6fccba5..815504d 100644
--- a/.design-sync/conventions.md
+++ b/.design-sync/conventions.md
@@ -67,7 +67,7 @@ shell, which is not in this bundle because it needs the router. Draw it as:
 - A sticky 64px bar, `border-b border-gray-800 bg-gray-900/80 backdrop-blur-md`:
   the wordmark on the left, and on the right the user's picture, joined from `sm`
   by their username. Links in the bar have no background, so it shows through.
-- From 768px, Home, Lists and Discover centred in the bar, icon beside label.
+- From 768px, Home, Lists, Calendar and Discover centred in the bar, icon beside label.
   Below that they are a fixed 68px bar along the bottom, icon above label, with
   the same background and blur. There the top bar hides while scrolling down.
 - The selected item is `bg-red-500/20 border-red-500/30 text-red-400`.
diff --git a/.env.example b/.env.example
index 039f71b..edaa76d 100644
--- a/.env.example
+++ b/.env.example
@@ -26,3 +26,9 @@ WEBAUTHN_SECRET="your_webauthn_secret_here"
 # claim for a user who has locked themselves out. Leave unset to disable the
 # endpoint entirely.
 ADMIN_API_SECRET="your_admin_api_secret_here"
+
+# Daily release job
+# Vercel sends this to GET /api/cron/releases, which refuses every call without
+# it. Leave unset to disable the job: release dates then go stale and returned
+# shows stay completed.
+CRON_SECRET="your_cron_secret_here"
diff --git a/README.md b/README.md
index b818e94..49cc7eb 100644
--- a/README.md
+++ b/README.md
@@ -94,6 +94,7 @@ See [.env.example](.env.example) for the full list. Common variables:
 | `WEBAUTHN_ORIGIN`    | WebAuthn origin, e.g. `http://localhost:3000`                       |
 | `WEBAUTHN_SECRET`    | Secret for session/signing (do not commit)                          |
 | `ADMIN_API_SECRET`   | Gates `POST /api/admin/device-claim`; unset disables the endpoint    |
+| `CRON_SECRET`        | Lets Vercel run the daily release job; unset disables it            |
 
 `WEBAUTHN_RP_ID` and `WEBAUTHN_ORIGIN` fall back to localhost only outside
 production. A production deploy without them fails loudly rather than
@@ -109,6 +110,7 @@ validating passkey ceremonies against `localhost`.
 | `pnpm lint`          | Run ESLint                   |
 | `pnpm test`          | Run tests once (CI-friendly) |
 | `pnpm test:coverage` | Run tests with a v8 coverage report and thresholds |
+| `pnpm test:db`       | Run the tests that need Postgres (see [testing](docs/testing/overview.md#database-tests)) |
 | `pnpm test:watch`    | Run tests in watch mode      |
 | `pnpm test:ui`       | Run tests with Vitest UI     |
 | `pnpm db:generate`   | Generate Drizzle migrations  |
@@ -128,6 +130,7 @@ Completed highlights:
 - TV show scheduling, episode tracking, and watch status
 - Shared lists, watch-status sync, and list archiving
 - Activity feed and recommendations
+- Release calendar, and shows that reopen when they return
 - JustWatch integration + per-user streaming preferences
 - Import/export of user data for easy transfer
 - Public splash page
@@ -135,6 +138,6 @@ Completed highlights:
 Planned:
 
 - Trial accounts with no initial passkeys (7-day window)
-- Recently-returned section & home page recommendations
+- Home page recommendations
 - “Wrapped”-style stats for seasons/years
 - Optional \*arr stack integration when content is unavailable
diff --git a/content/help/tracking/index.md b/content/help/tracking/index.md
index 98c881b..cc61e1c 100644
--- a/content/help/tracking/index.md
+++ b/content/help/tracking/index.md
@@ -2,7 +2,7 @@
 title: "Watch Status & Tracking"
 description: Track watch status, episode progress, and weekly schedules for TV.
 order: 5
-lastUpdated: 2026-02-04
+lastUpdated: 2026-12-30
 ---
 
 Use tracking to keep your progress accurate and stay consistent with TV shows.
@@ -11,4 +11,5 @@ Use tracking to keep your progress accurate and stay consistent with TV shows.
 - [Track TV Episodes: Mark Watched/Unwatched](/help/tracking/track-tv-episodes)
 - [Mark the Next Episode Watched](/help/tracking/mark-the-next-episode-watched)
 - [Weekly TV Schedule: Plan What to Watch](/help/tracking/weekly-tv-schedule)
+- [Release Calendar: See What’s Coming](/help/tracking/release-calendar)
 
diff --git a/content/help/tracking/track-tv-episodes.md b/content/help/tracking/track-tv-episodes.md
index e017c99..b4e1bb3 100644
--- a/content/help/tracking/track-tv-episodes.md
+++ b/content/help/tracking/track-tv-episodes.md
@@ -2,7 +2,7 @@
 title: "Track TV Episodes: Mark Watched/Unwatched"
 description: Track your progress episode-by-episode, including “mark all” and season resets.
 order: 2
-lastUpdated: 2026-02-04
+lastUpdated: 2026-12-30
 ---
 
 For TV shows, WatchThis lets you mark individual episodes watched or unwatched so your progress is always accurate.
@@ -19,7 +19,7 @@ For TV shows, WatchThis lets you mark individual episodes watched or unwatched s
 
 Notes:
 
-- Episodes that haven’t aired yet are disabled.
+- Episodes that haven’t aired yet, or have no air date, are disabled.
 - When available, WatchThis shows the episode’s air date and the date you marked it watched.
 
 ## Mark a Whole Season
diff --git a/content/help/tracking/watch-status-explained.md b/content/help/tracking/watch-status-explained.md
index f64fd7e..ad46425 100644
--- a/content/help/tracking/watch-status-explained.md
+++ b/content/help/tracking/watch-status-explained.md
@@ -2,7 +2,7 @@
 title: "Watch Status Explained (Movies vs TV)"
 description: Learn what each watch status means and when to use it for movies and TV shows.
 order: 1
-lastUpdated: 2026-02-04
+lastUpdated: 2026-12-30
 ---
 
 Watch status is how WatchThis tracks your progress. It’s separate from lists, so you can reorganize your lists without losing your progress.
@@ -39,6 +39,14 @@ When you mark TV episodes watched, WatchThis may automatically move a show to **
 
 Read: [Track TV Episodes](/help/tracking/track-tv-episodes).
 
+### Completed shows come back when they return
+
+When a new episode airs for a show you’ve marked **Completed**, WatchThis moves it back to **Watching** that day. Only episodes that air after you completed the show count, and specials don’t. If you mark it **Completed** again, it stays that way until another episode airs.
+
+Its weekly schedule isn’t restored, so add it again if you want one.
+
+Read: [Release Calendar](/help/tracking/release-calendar).
+
 ### Completed and dropped shows can’t be scheduled
 
 Shows marked **Completed** or **Dropped** aren’t eligible for the weekly schedule. If you finish a show (or mark it dropped), it may disappear from scheduled prompts.
diff --git a/content/help/tracking/weekly-tv-schedule.md b/content/help/tracking/weekly-tv-schedule.md
index 68c91f8..7395269 100644
--- a/content/help/tracking/weekly-tv-schedule.md
+++ b/content/help/tracking/weekly-tv-schedule.md
@@ -2,7 +2,7 @@
 title: "Weekly TV Schedule: Plan What to Watch"
 description: Schedule TV shows on specific days and get “next episode” prompts.
 order: 4
-lastUpdated: 2026-02-04
+lastUpdated: 2026-12-30
 ---
 
 The weekly schedule helps you build a consistent watch routine. Schedule a TV show on certain days, and WatchThis will surface reminders and one-click “next episode” actions on those days.
@@ -35,7 +35,7 @@ Read: [Watch Status Explained](/help/tracking/watch-status-explained).
 
 ## What Scheduling Does (and Doesn’t Do)
 
-- Scheduling is a weekly pattern. It doesn’t track specific calendar dates.
+- Scheduling is a weekly pattern. For release dates, see the [Release Calendar](/help/tracking/release-calendar).
 - You can schedule the same show on multiple days.
 - You can schedule multiple shows on the same day.
 - Scheduling doesn’t automatically mark anything watched; it just helps you stay on track.
diff --git a/docs/README.md b/docs/README.md
index 5f18e6e..8bab15b 100644
--- a/docs/README.md
+++ b/docs/README.md
@@ -30,6 +30,7 @@ This directory contains implementation-focused documentation for the WatchThis c
 - [Content Status](domain/content-status.md)
 - [Episodes](domain/episodes.md)
 - [Schedules](domain/schedules.md)
+- [Releases and the Calendar](domain/releases.md)
 - [Profile](domain/profile.md)
 - [Series Finale](domain/series-finale.md)
 
diff --git a/docs/api/openapi.yaml b/docs/api/openapi.yaml
index c90cae9..2e33e77 100644
--- a/docs/api/openapi.yaml
+++ b/docs/api/openapi.yaml
@@ -17,12 +17,16 @@ tags:
   - name: Activity
   - name: Status
   - name: Schedules
+  - name: Calendar
+    description: Release dates of followed titles. See docs/domain/releases.md.
   - name: Profile
   - name: TMDB
   - name: Watch
   - name: SeriesFinale
     description: The annual Series Finale recap. See docs/domain/series-finale.md.
   - name: Admin
+  - name: Cron
+    description: Called by Vercel on the schedule in vercel.json.
 components:
   securitySchemes:
     cookieAuth:
@@ -35,6 +39,10 @@ components:
       in: header
       name: x-admin-secret
       description: Shared secret for admin-only endpoints.
+    cronSecret:
+      type: http
+      scheme: bearer
+      description: The CRON_SECRET environment variable.
   schemas:
     ErrorResponse:
       type: object
@@ -337,6 +345,109 @@ components:
     TVWatchStatus:
       type: string
       enum: [planning, watching, paused, completed, dropped]
+    CalendarEpisodesEntry:
+      type: object
+      description: One season's episodes on one day.
+      required: [kind, tmdbId, date, season, first, last, count, name, wholeSeason, tag, watched]
+      properties:
+        kind:
+          const: episodes
+        tmdbId:
+          type: integer
+        date:
+          type: string
+          format: date
+        season:
+          type: integer
+        first:
+          type: integer
+          description: First episode number.
+        last:
+          type: integer
+          description: Last episode number.
+        count:
+          type: integer
+        name:
+          type: [string, "null"]
+          description: Set for a single episode with a real name.
+        wholeSeason:
+          type: boolean
+        tag:
+          enum: [newSeason, seasonFinale, null]
+        watched:
+          type: boolean
+    CalendarMovieEntry:
+      type: object
+      required: [kind, tmdbId, date, tags, watched]
+      properties:
+        kind:
+          const: movie
+        tmdbId:
+          type: integer
+        date:
+          type: string
+          format: date
+        tags:
+          type: array
+          description: Empty when the date is TMDB's main one rather than the user's country's.
+          items:
+            type: string
+            enum: [inCinemas, atHome]
+        watched:
+          type: boolean
+    CalendarResponse:
+      type: object
+      required: [today, from, country, pending, titles, entries, undated]
+      properties:
+        today:
+          type: string
+          format: date
+          description: In the user's time zone.
+        from:
+          type: string
+          format: date
+        country:
+          type: [string, "null"]
+        pending:
+          type: integer
+          description: Titles still to fetch. Ask again while it is above 0.
+        titles:
+          type: array
+          items:
+            $ref: "#/components/schemas/TMDBContent"
+        entries:
+          type: array
+          description: By date, then title.
+          items:
+            oneOf:
+              - $ref: "#/components/schemas/CalendarEpisodesEntry"
+              - $ref: "#/components/schemas/CalendarMovieEntry"
+        undated:
+          type: array
+          items:
+            type: object
+            required: [tmdbId, contentType, season]
+            properties:
+              tmdbId:
+                type: integer
+              contentType:
+                $ref: "#/components/schemas/ContentType"
+              season:
+                type: [integer, "null"]
+    ReleaseJobSummary:
+      type: object
+      required: [refreshed, failed, leftOver, reopened]
+      properties:
+        refreshed:
+          type: integer
+        failed:
+          type: integer
+        leftOver:
+          type: integer
+          description: Due titles the run had no time for.
+        reopened:
+          type: integer
+          description: Completed shows moved back to watching.
     TMDBContent:
       type: object
       required:
@@ -433,8 +544,6 @@ components:
           $ref: "#/components/schemas/ContentType"
         status:
           $ref: "#/components/schemas/WatchStatus"
-        nextEpisodeDate:
-          type: [string, "null"]
     GetContentStatusResponse:
       type: object
       required: [status]
@@ -2440,6 +2549,56 @@ paths:
             application/json:
               schema:
                 $ref: "#/components/schemas/ErrorResponse"
+  /api/calendar:
+    get:
+      tags: [Calendar]
+      summary: Get release dates for every followed title
+      security:
+        - cookieAuth: []
+      responses:
+        "200":
+          description: The calendar
+          content:
+            application/json:
+              schema:
+                $ref: "#/components/schemas/CalendarResponse"
+        "401":
+          description: Authentication required
+          content:
+            application/json:
+              schema:
+                $ref: "#/components/schemas/ErrorResponse"
+        "500":
+          description: Server error
+          content:
+            application/json:
+              schema:
+                $ref: "#/components/schemas/ErrorResponse"
+  /api/cron/releases:
+    get:
+      tags: [Cron]
+      summary: Refresh release dates and reopen returned shows
+      security:
+        - cronSecret: []
+      responses:
+        "200":
+          description: What the run did
+          content:
+            application/json:
+              schema:
+                $ref: "#/components/schemas/ReleaseJobSummary"
+        "401":
+          description: Missing or wrong secret, or none configured
+          content:
+            application/json:
+              schema:
+                $ref: "#/components/schemas/ErrorResponse"
+        "500":
+          description: Server error
+          content:
+            application/json:
+              schema:
+                $ref: "#/components/schemas/ErrorResponse"
   /api/schedules:
     get:
       tags: [Schedules]
diff --git a/docs/database/schema.md b/docs/database/schema.md
index e78ea52..40f5d9f 100644
--- a/docs/database/schema.md
+++ b/docs/database/schema.md
@@ -41,7 +41,7 @@ erDiagram
   users ||--o{ series_finale : recaps
 ```
 
-`tmdb_cache`, `tmdb_episode_runtime` and `tmdb_season_fetch` are global caches with no foreign keys.
+`tmdb_cache`, `tmdb_episode_runtime`, `tmdb_season_fetch`, `title_releases` and `episode_releases` are global caches with no foreign keys.
 
 ## Table Reference
 
@@ -153,7 +153,7 @@ Per-user watch status for a piece of content.
   - `tmdb_id` (int, required)
   - `content_type` (varchar(10), required)
   - `status` (varchar(20), required, defaults to `planning`)
-  - `next_episode_date` (timestamptz, optional)
+  - `next_episode_date` (timestamptz, optional; unused, to be dropped)
   - `updated_at`, `created_at` (timestamptz, required)
 - Constraints:
   - Unique: (`user_id`, `tmdb_id`, `content_type`)
@@ -264,6 +264,32 @@ Records which (show, season) pairs have been fetched from TMDB. A season whose e
 - Notes:
   - The runtime backfill re-asks about seasons fetched more than 30 days ago. Recap generation never refetches a recorded season. See [tools/README.md](../../tools/README.md#series-finale-runtime-backfill).
 
+### title_releases
+
+When a title comes out, shared by everyone who follows it. No row means TMDB has never been asked. See [releases.md](../domain/releases.md).
+
+- Columns:
+  - `tmdb_id` (int, required), `content_type` (varchar(10), required)
+  - `tmdb_status` (varchar(50), optional): TMDB's status; null after a 404
+  - `primary_date` (date, optional): films only
+  - `country_dates` (jsonb, optional): films only, `{ "US": { "cinema": "2026-12-18", "home": null } }`
+  - `announced_season` (int, optional): the next season listed with no dates
+  - `fetched_at` (timestamptz, required)
+- Constraints:
+  - Unique: (`tmdb_id`, `content_type`)
+
+### episode_releases
+
+Air dates of a show's recent and coming episodes. Dates are calendar days, because TMDB gives no time or zone.
+
+- Columns:
+  - `tmdb_id`, `season_number`, `episode_number` (int, required)
+  - `name` (text, optional), `air_date` (date, optional), `is_finale` (boolean, default `false`)
+  - `updated_at` (timestamptz, required)
+- Constraints:
+  - Unique: (`tmdb_id`, `season_number`, `episode_number`)
+- Indexes: (`tmdb_id`, `air_date`)
+
 ### series_finale
 
 One frozen Series Finale recap per user per period. It is written at generation and never recomputed on read. See [series-finale.md](../domain/series-finale.md).
diff --git a/docs/domain/activity.md b/docs/domain/activity.md
index 2adbe80..51d6796 100644
--- a/docs/domain/activity.md
+++ b/docs/domain/activity.md
@@ -154,7 +154,7 @@ The `upcoming` field is not stored in `activity_feed`. It is computed during tim
 
 - Determines “today” as a day-of-week (`0..6`) using the requesting user’s timezone, falling back to the server’s `getDay()` only if the formatted weekday name is unrecognised.
 - Loads rows from `show_schedules` for that day, inner-joined to `user_content_status` for `contentType="tv"` — a scheduled show with no status row does not appear.
-- **Excludes shows whose `nextEpisodeDate` is still in the future**: a row survives only when `nextEpisodeDate` is `null` or its date, in the user’s timezone, is on or before today. This is the core of the caught-up preservation behaviour. A show the user has finished every aired episode of carries a real future air date in `nextEpisodeDate` (see [content-status.md](./content-status.md)), so it stays out of “upcoming” until that episode actually airs, instead of nagging every scheduled day with an episode that does not exist yet. Shows the user is mid-run on have `nextEpisodeDate = null` and always qualify.
+- **Excludes shows the user is caught up on**: `isCaughtUp` ([progress.ts](../../src/lib/releases/progress.ts)) reads the show’s stored episodes. When every aired one is ticked and the next is dated after today, the show stays out of “upcoming” until that episode airs, instead of nagging every scheduled day about an episode that does not exist yet. A show with no stored dates always qualifies.
 - Excludes shows that already had an episode watched “today”, compared in the user’s timezone (`DATE(watched_at AT TIME ZONE tz) = DATE(now() AT TIME ZONE tz)`). This query only runs when at least one candidate survived the filter above.
 - Hydrates content details using cached TMDB data, with a per-show `getCachedContent` fallback if the bulk fetch throws.
 
diff --git a/docs/domain/content-status.md b/docs/domain/content-status.md
index e8960e6..0b64aee 100644
--- a/docs/domain/content-status.md
+++ b/docs/domain/content-status.md
@@ -44,18 +44,8 @@ The main table is `user_content_status` ([schema.ts](../../src/lib/db/schema.ts)
   - `tmdbId` (TMDB numeric ID)
   - `contentType` (`"movie"` | `"tv"`)
   - `status` (watch status string)
-  - `nextEpisodeDate` (timestamp, TV-oriented; see below)
   - `createdAt`, `updatedAt`
 
-`nextEpisodeDate` is a hint maintained by the episode-progress path ([episodeUtils.ts](../../src/lib/episodes/episodeUtils.ts)). It only ever holds one of two things:
-
-- TMDB’s `next_episode_to_air.air_date`, parsed, for a show the user is caught up on; or
-- `null` — when TMDB knows of no next episode, or when the user is not caught up (a stale hint would suppress the show from the activity feed’s “upcoming”). The exception is a show with no `last_episode_to_air` at all: the air date is passed through without consulting watch progress, so an unaired series can hold a future date here regardless. See [episodes.md](./episodes.md).
-
-**No placeholder date is ever written.** A “one month out” figure does appear in the episode logic, but purely as a comparison threshold deciding whether a known future episode is near enough to keep the show `watching`; it never becomes a stored value. See [episodes.md](./episodes.md) for the rule.
-
-`nextEpisodeDate` is not part of the profile export model ([profile/data/types.ts](../../src/lib/profile/data/types.ts)), so it does not survive an export/import round trip — it is recomputed from TMDB on the next episode write.
-
 ### `episode_watch_status` (TV only)
 
 Episode progress is persisted in `episode_watch_status` and can update the show-level status. See [episodeUtils.ts](../../src/lib/episodes/episodeUtils.ts) for the workflow.
@@ -102,15 +92,7 @@ Enrichment attaches watch status to content in the `TMDBContent` domain model ([
 - `enrichWithContentStatus(content, userId)` / `enrichAllWithContentStatus(contents, userId)`:
   - Attach status onto already-mapped `TMDBContent` items (used by cache/list flows)
 
-#### TV “completed → watching” regression when new episodes appear
-
-For TV content only, enrichment includes a guard against stale “completed” states:
-
-- If a show is `completed` and `nextEpisodeDate` is set but is now in the past:
-  - Fetch show details from TMDB and check the latest aired episode.
-  - If that episode is not marked watched in `episode_watch_status`, update `user_content_status` back to `watching` and clear `nextEpisodeDate`.
-
-This prevents “completed” from sticking when a new episode has aired since the user finished the previous last episode.
+Reading a status never changes it and never calls TMDB. A completed show that returns is moved to `watching` by the daily release job alone. See [releases.md](./releases.md#returning-shows).
 
 ## API: `/api/status/content`
 
@@ -205,10 +187,9 @@ sequenceDiagram
   Episodes->>Episodes_DB: read all watched episodes
   Note over Episodes: complete = every aired episode watched<br/>AND (no next air date OR it is more than a month away)
   alt complete
-    Episodes->>Status: set "completed" + real nextEpisodeDate (or null)
+    Episodes->>Status: set "completed"
     Episodes->>Schedules: delete schedules for show
   else not complete
     Episodes->>Status: set "watching" if marked watched, or if it was "completed"
-    Episodes->>Status: refresh nextEpisodeDate when it changed
   end
 ```
diff --git a/docs/domain/episodes.md b/docs/domain/episodes.md
index 7c37a6f..b8b9948 100644
--- a/docs/domain/episodes.md
+++ b/docs/domain/episodes.md
@@ -129,7 +129,7 @@ Episode writes recompute the show-level watch status via `updateTVShowStatus(...
 
 ### Completion test: aired/unwatched counters
 
-Completion is decided first, by `getTVShowProgressState(...)`, before any status transition is chosen. That means a show can go straight from “no status row” or “not watching” to `completed` in one write; there is no requirement to pass through `watching`.
+Completion is decided first, by `isShowComplete(...)`, before any status transition is chosen. That means a show can go straight from “no status row” or “not watching” to `completed` in one write; there is no requirement to pass through `watching`.
 
 The test is a pair of counters, not an identity check against a single episode:
 
@@ -143,26 +143,18 @@ The test is a pair of counters, not an identity check against a single episode:
 
 `last_episode_to_air` is therefore used for **season targeting and as the upper bound on which episodes count** — not as an exact-match completion rule. There is no longer any “did the user watch exactly `last_episode_to_air`?” check. Season targeting is also clamped: TMDB files previews and pilot specials under season 0, so `last_episode_to_air.season_number` can legitimately be `0` (or, defensively, negative). `1..0` is an empty season list, so the code falls back to fetching the single season that actually contains the last aired episode, using the clamped number.
 
-### The one-month figure is a threshold, never a stored value
+### The one-month threshold
 
-`nextEpisodeDate` is only ever written as TMDB’s real `next_episode_to_air.air_date` or as `null`. **No placeholder date is ever stored.** The one-month figure appears exactly once, as a comparison inside `getTVShowProgressState`:
+Once every aired episode is watched and TMDB knows when the next one airs, the show is `completed` only if that episode is more than a month away. A gap that long is a break between seasons, so the user is finished for now and their schedules are cleared. A nearer episode means they are mid-run and the show stays `watching`.
 
-```
-shouldMarkCompleted: nextEpisodeDate > inOneMonth
-```
-
-Read: once every aired episode is watched and TMDB *does* know when the next one airs, the show is marked `completed` only if that episode is more than a month out. A gap that large is a between-seasons hiatus, so the user is finished for now and their schedules should be cleaned up; a nearer episode means they are mid-run and the show stays `watching`. Either way the value persisted in `nextEpisodeDate` is the real air date, which is what the content-status enrichment guard later re-checks (see [content-status.md](./content-status.md)).
-
-While the show is *not* fully watched, `getTVShowProgressState` returns `nextEpisodeDate: null` — the hint is only meaningful for a caught-up show, and a stale value would suppress the show from “upcoming” (see [activity.md](./activity.md)).
-
-There is one exception, and it is worth knowing because the “upcoming” filter leans on the rule above. When TMDB reports **no `last_episode_to_air`** — an announced series that has not started airing — `getTVShowProgressState` returns the parsed `next_episode_to_air.air_date` immediately, before any watched-episode counting happens. So an unaired show can carry a real future `nextEpisodeDate` on a `watching` row no matter what the user has watched, and “upcoming” will suppress it until that first episode airs.
+The date is compared and then forgotten. When the next episode airs, the daily release job finds it in `episode_releases` and moves the show back to `watching`. See [releases.md](./releases.md#returning-shows).
 
 ### Applying the result
 
-- **No `user_content_status` row**: insert one, with `completed` if the completion test passed and `watching` otherwise, plus the computed `nextEpisodeDate`.
-- **Row exists and the show is complete**: set `completed` (skipped if it already is), then delete the user’s `show_schedules` rows for the show (best-effort; failures are logged only). If the show was already `completed`, only a changed `nextEpisodeDate` is written — but the schedule cleanup still runs, because the `delete` sits outside that check.
+- **No `user_content_status` row**: insert one, with `completed` if the completion test passed and `watching` otherwise.
+- **Row exists and the show is complete**: set `completed` (skipped if it already is), then delete the user’s `show_schedules` rows for the show (best-effort; failures are logged only). The cleanup runs even if the show was already `completed`, because the `delete` sits outside that check.
 - **Row exists and the show is not complete**: see below.
-- Whenever the status actually changed, it is synced to collaborators via `syncStatusToCollaborators(...)` ([activityUtils.ts](../../src/lib/activity/activityUtils.ts)). `nextEpisodeDate`-only refreshes are not synced.
+- Whenever the status actually changed, it is synced to collaborators via `syncStatusToCollaborators(...)` ([activityUtils.ts](../../src/lib/activity/activityUtils.ts)).
 
 ### Unwatching: `completed` is reverted, `dropped`/`paused` are not
 
@@ -179,10 +171,9 @@ needsWatchingStatus =
 - `watched=false` on a `completed` show → downgraded to `watching`.
 - `watched=false` on a `planning`, `paused` or `dropped` show → status untouched, `null` returned, no collaborator sync. `status !== WATCHING` is true for those statuses too, so without the second clause un-ticking an episode of a show the user had deliberately dropped silently re-opened it — and pushed that resurrection out to everyone on a sync-enabled shared list.
 - `watched=true` on a `dropped` (or `paused`/`planning`) show → resumed as `watching`. Actually watching something is an explicit signal; un-ticking is not.
-- A `nextEpisodeDate` that no longer matches is refreshed **regardless**, including for a dropped show. Only the *status* is pinned; the schedule hint is still allowed to refresh.
 - The single case an unwatch does not act on at all is a show with no `user_content_status` row: there is nothing to downgrade and no reason to start tracking it. This is checked before the timezone lookup, so the common no-op path costs exactly one query.
 
-These distinctions are covered by `episodeUtils.test.ts` (“downgrades a completed show back to watching when an episode is un-marked”, “leaves a %s show alone when an episode is un-marked”, “still refreshes nextEpisodeDate for a dropped show without re-opening it”, “resumes a dropped show when an episode is marked watched”).
+These distinctions are covered by `episodeUtils.test.ts` (“downgrades a completed show back to watching when an episode is un-marked”, “leaves a %s show alone when an episode is un-marked”, “resumes a dropped show when an episode is marked watched”).
 
 ## HTTP API
 
diff --git a/docs/domain/schedules.md b/docs/domain/schedules.md
index 554cd7e..26e335f 100644
--- a/docs/domain/schedules.md
+++ b/docs/domain/schedules.md
@@ -149,11 +149,11 @@ Schedules feed the “upcoming” section of the activity feed. The activity ser
 
 - Computes “today” based on the user’s configured timezone (not the server timezone)
 - Selects the user’s scheduled shows for the computed day-of-week, inner-joined to `user_content_status` for `contentType="tv"`
-- Filters out any show whose `nextEpisodeDate` is still in the future in that timezone — a show the user is caught up on stays out of “upcoming” until its next episode actually airs
+- Filters out any show the user is caught up on — every aired episode ticked and the next one dated after today — until that episode airs
 - Filters out any show where the user has already watched an episode “today” in that timezone
 - Hydrates show details from the TMDB cache and returns `UpcomingActivity[]`
 
-See [activity.md](./activity.md) for the exact filter order and why the `nextEpisodeDate` check exists.
+See [activity.md](./activity.md) for the exact filter order.
 
 In the UI, upcoming suggestions render as cards at the top of the activity feed and typically offer a one-click action to mark the “next episode” watched.
 
diff --git a/docs/integrations/tmdb.md b/docs/integrations/tmdb.md
index 1402139..f0125fe 100644
--- a/docs/integrations/tmdb.md
+++ b/docs/integrations/tmdb.md
@@ -36,6 +36,8 @@ flowchart LR
   TMDB --> Cache
 ```
 
+Release dates are stored separately and refreshed by a daily job. See [releases.md](../domain/releases.md).
+
 ## Error Handling
 
 Integration endpoints typically use the shared helper that maps TMDB failures into stable HTTP responses.
diff --git a/docs/testing/overview.md b/docs/testing/overview.md
index 6187604..567120a 100644
--- a/docs/testing/overview.md
+++ b/docs/testing/overview.md
@@ -33,6 +33,19 @@ Scripts are defined in [package.json](../../package.json):
   implementation; Vitest builds the mock from the shape of what you pass, and an
   arrow function is not constructible.
 
+## Database Tests
+
+Files named `*.dbtest.ts` run against a real Postgres, for queries a mock cannot vouch for. `pnpm test` skips them; CI runs them in their own job.
+
+```bash
+podman run -d --name watchthis-test-pg -e POSTGRES_PASSWORD=test \
+  -e POSTGRES_DB=watchthis_test -p 127.0.0.1:5440:5432 docker.io/library/postgres:17
+export TEST_DATABASE_URL="postgresql://postgres:test@localhost:5440/watchthis_test?sslmode=disable"
+pnpm test:db
+```
+
+Migrations are applied first. Each test empties its tables, so the run refuses any database that is not local with a name ending in `_test`.
+
 ## End-to-End (Series Finale)
 
 Series Finale has a Playwright suite in [e2e/series-finale/](../../e2e/series-finale/README.md). It is the only end-to-end suite in the repo. It runs a **production build** on port 3100 against a **throwaway Postgres 17 container** (podman, `127.0.0.1:5433/watchthis_e2e`), and refuses to run if `DATABASE_URL` points anywhere else.
````

- [ ] **Step 2: Check the links and that nothing describes the old mechanism**

```bash
pnpm vitest run src/lib/help src/components/help
grep -rnE "nextEpisodeDate|getTVShowProgressState" docs --include="*.md" --include="*.yaml" | grep -v superpowers
```

Expected: tests pass. The search finds only the two steps in `docs/domain/episodes.md` about TMDB's own date.

- [ ] **Step 3: Commit**

```bash
git add .design-sync .env.example README.md content docs
git commit -m "docs: describe the release calendar and returning shows" -m "Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"
```

---

### Task 9: Check the whole thing

**Files:** none expected. Fix what the checks find, each fix with a test.

**Interfaces:** Consumes everything above.

- [ ] **Step 1: Run every suite, side by side**

```bash
pnpm typecheck & pnpm lint:ci & pnpm vitest run --shard=1/2 & pnpm vitest run --shard=2/2 & pnpm test:db & wait
```

Then `DATABASE_URL="postgresql://ci:ci@localhost:5432/ci" pnpm build`. Expected: all pass, and the build lists `/calendar`, `/api/calendar` and `/api/cron/releases`.

- [ ] **Step 2: Run the end-to-end suite**

First check that nothing listens on 3100 and nobody else is using the container on 5433. Then run `pnpm e2e:all`, passing `TMDB_API_KEY` from a file without printing it.

The suite refuses to start after 31 December 2026, because its cast is dated for that year. If that date has passed, do not change the guard as part of this work: say plainly that the suite was not run, and ask whether to roll the cast forward first.

- [ ] **Step 3: Run the job for real**

Use a database of your own whose name ends in `_test`. Migrate it, and add a user who follows about 30 titles with a few shows completed in mid-2026 (House of the Dragon 94997 and The Bear 136315 have aired since; Severance 95396 has not). Start the built app with `CRON_SECRET` set and call:

```bash
curl -s -H "Authorization: Bearer $CRON_SECRET" http://localhost:<port>/api/cron/releases
```

Expected: `failed` and `leftOver` are 0, and `reopened` is 2. Run it again: `refreshed` and `reopened` are both 0. Without the header: 401.

- [ ] **Step 4: Check the page by eye**

At 390, 820 and 1280px, signed in as that user, compare with the mockups:

- opening at today, Show Earlier, jumping to a date, each filter, No Date Yet, the title dialog
- a new user with nothing followed, and one with 45 unfetched titles, who should see "Adding dates…" count down and disappear
- keyboard only: reach a day in the month grid, move by arrows, pick it
- no sideways scroll, and no new errors in the console

- [ ] **Step 5: Tidy up**

Stop only the app and container this work started (`podman rm -f watchthis-calendar-pg`), and remove its track worktrees.

## Before release (for Ben)

1. Add `CRON_SECRET` to the Production environment in Vercel. A long random value works.
2. Apply the migration before the deploy. It only adds tables, so the running version is unaffected.
3. After the deploy, run the job once from the project's Cron Jobs page, and again until `leftOver` is 0.
4. Later, in its own change: remove `nextEpisodeDate` from the schema and generate the migration that drops the column.
