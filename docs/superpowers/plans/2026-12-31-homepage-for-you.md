# Homepage For You Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. Tasks run in the waves below, with 2-3 agents at once.

**Goal:** Open the homepage with one grid of what to watch: today's scheduled shows, new seasons, then recommendations.

**Architecture:** `GET /api/for-you` puts the grid together from stored data only. Recommendations come from the engine lists already use, are stored per user, and are recalculated by a separate request the page makes after it has loaded. The grid is a client component using the existing content card, which gains a strip and a tick.

**Tech Stack:** Next.js 16 (app router), React 19.2, Drizzle and Postgres, TanStack Query, Tailwind 4, Vitest and Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-31-homepage-for-you-design.md`

## Global Constraints

- No new dependencies.
- "Today" is always the date in the user's own time zone. An unknown zone counts as UTC.
- What list recommendations suggest must not change. `src/lib/lists/recommendations.test.ts` passes unedited.
- Loading the homepage never waits for a recommendation calculation.
- Watching, Completed, Planning and Paused count as taste. Dropped does not. Nothing with any status is suggested.
- Today's shows are Watching or Planning only.
- Strip text: "Today · S6E4", "Today", "Watched", "Season 3 out now", "Like Severance", "Recommended". Buttons: "Show All 12" with the real number, "Show Less".
- The migration only adds a table.
- Do not touch list membership, sharing or invites. Another branch is changing them.
- Comments are concise, add something the code does not say, and do not describe state that goes stale.
- Commit messages end with `Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>`.

## Running the tasks in parallel

| Wave | Track A | Track B | Track C |
| --- | --- | --- | --- |
| 1 | Task 2, then Task 3 | Task 4, then Task 5 | Task 1 |
| 2 | Task 6 | | |
| 3 | Task 7 | Task 8 | |
| 4 | Task 9 | | |

- Tracks in a wave change no common files and need nothing from each other. A wave starts when the one before it is merged and passing.
- Task 1 has its own branch and pull request, and only Task 9 waits for it.
- Give each other track its own worktree and branch, made from the current tip of `homepage-for-you`, and run `pnpm install` there.
- After a wave, cherry-pick each track onto `homepage-for-you` in the order A, B. Then run `pnpm typecheck`, `pnpm lint:ci`, `pnpm test` and `pnpm test:db` once on the result, side by side.
- Only Tasks 1 and 9 start the app or use the end-to-end database.

This work builds on the release calendar (PR #71). Merge that first, or keep this branch on top of `release-calendar`.

### Databases

Database tests empty their tables, so two agents must not share one. Use one container for this work, with a database per track:

```bash
podman run -d --name watchthis-homepage-pg -e POSTGRES_USER=test -e POSTGRES_PASSWORD=test \
  -e POSTGRES_DB=watchthis_test -p 127.0.0.1:5440:5432 docker.io/library/postgres:17   # once
podman exec watchthis-homepage-pg createdb -U test track_b_test                         # per track
export TEST_DATABASE_URL="postgresql://test:test@localhost:5440/track_b_test?sslmode=disable"
```

Leave every other container alone. If port 5440 is taken, find out by what before choosing another.

### Migration number

The list sharing work has migrations too. If it reaches `master` first, rebase, then drop this branch's migration and generate it again rather than merging the journal by hand:

```bash
git checkout origin/master -- drizzle
rm -f drizzle/*_user_recommendations.sql
DATABASE_URL="postgresql://x:x@localhost/x" pnpm exec drizzle-kit generate --name user_recommendations
```

## How this plan was checked

The code below was written and run in a throwaway copy of the repo, then copied here by script.

- **Checked:** each task type-checks and passes its tests on top of the ones before it. The finished code passes 2,137 unit tests, 81 database tests, lint, types and a production build. Three rules were broken on purpose (the claim, the next episode, Paused shows) and the tests caught each one. The page was driven in Chromium at 390, 640, 820 and 1280px with real posters. It matches the mockups, shows 4, 6, 8 and 12 cards, and does not scroll sideways. A tick by keyboard moved the card and kept focus. Three first calculations at once against real TMDB data each finished in 13 seconds.
- **Not checked:** the end-to-end suite in 2027 (Task 1), Safari or a real phone, and a calculation on Vercel.

## Applying the diffs

Each diff is against the task's starting point. Save it to a file outside the repo and run `git apply <file>`, or make the edit by hand. If one does not apply, the file has changed since this was written: read it and make the same change.

---

### Task 1: Roll the end-to-end suite forward to 2027

The suite refuses to run from 1 January 2027, Brisbane time, because its cast is dated for 2026. This moves every year on by one. It is its own change: give it its own branch from `master` and its own pull request, and rebase the rest on it once merged.

**Files:**
- Modify: `e2e/series-finale/README.md`, and the `.ts` files in `env/`, `seed/`, `support/`, `report/` and `specs/` beside it

**Interfaces:**
- Consumes: nothing.
- Produces: a suite that runs during 2027. Task 9 needs it.

- [ ] **Step 1: Move every year on by one**

Save as a script outside the repo and run it from the repo root with `bash`. The exceptions are facts about the past.

````bash
cd e2e/series-finale
perl -pi -e 's/(?<!\d)(202[3-7])(?!\d)(?!-08-31-series|-09-26)/$1+1/ge unless /[Jj]uly[ -]2026|^\/\/   2026\) and one/' \
  README.md env/*.ts seed/*.ts support/*.ts report/*.ts specs/*.ts
````

- [ ] **Step 2: Run the suite's unit tests and see what the new weekdays break**

Run: `pnpm vitest run e2e`
Expected: FAIL with "e2e_gus 2026: no show left to deal". The generator spreads episodes by weekday, and 2026's fall differently.

- [ ] **Step 3: Adjust two personas**

In `e2e/series-finale/seed/personas.ts`, in the `e2e_gus` collaborator, change one line:

````diff
-      { key: "slow-horses", episodes: 30 },
+      { key: "slow-horses", episodes: 28 },
````

In the `e2e_ivy` collaborator, add one line:

````diff
       { key: "fleabag", episodes: 12, outcome: "completed" },
+      { key: "rehearsal", episodes: 2 },
````

- [ ] **Step 4: Correct the instructions for next year**

In `e2e/series-finale/README.md`, in "Dated for 2027", replace everything from "To run again," to the end of the section with:

````markdown
To run again, add one to every year in this README and in the `.ts` files of
`env/`, `seed/`, `support/`, `report/` and `specs/`, except three facts about the
past: the `2026-08-31-series-finale-design.md` path, "Today is 2026-09-26" and
"July 2026" in `seed/generate.ts`. Then run `pnpm vitest run e2e`. The dates fall
on other weekdays, so the seeder can fail with "no show left to deal": change that
persona's episode counts by one or two in `seed/personas.ts` until it passes.
````

In `e2e/series-finale/env/test-env.ts`, replace the three lines of the error from "Move the cast forward" on with:

````ts
        "Move the cast forward a year before running: see README, \"Dated for 2027\".",
````

- [ ] **Step 5: Run the unit tests again**

Run: `pnpm vitest run e2e`
Expected: PASS, 95 tests. Then `pnpm typecheck` and `pnpm lint:ci`. Expected: no errors.

- [ ] **Step 6: Run the whole suite**

Only from 1 January 2027, Brisbane time: before that the app has no completed 2026 to show. Check that nothing listens on 3100 and nobody else uses the container on 5433, then run `pnpm e2e:all` in the background, with `TMDB_API_KEY` read from a file and never printed. It takes about six minutes.

Expected: 172 passed (157 read-only and 15 that write). **This has not been tried**, so expect some repair. A persona's type can change with the weekdays, which shows up as a mismatch with `SEEDED_ARCHETYPES` in `support/archetype.ts`. Prefer changing the persona's numbers over changing what a check expects, and never loosen a check.

- [ ] **Step 7: Commit**

```bash
git add -A && git commit -m "test: roll the end-to-end cast forward to 2027" -m "Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"
```

---

### Task 2: Share the recommendation engine

Moves the calculation out of the list code so that both can use it. What lists suggest must not change, so the existing `src/lib/lists/recommendations.test.ts` must pass **without being edited**.

**Files:**
- Modify: `src/lib/lists/recommendations.ts`
- Test: `src/lib/recommendations/engine.test.ts`
- Create: `src/lib/recommendations/engine.ts`
- Modify: `src/lib/tmdb/client.test.ts`
- Modify: `src/lib/tmdb/client.ts`

**Interfaces:**
- Consumes: nothing.
- Produces, from `@/lib/recommendations/engine`:
  - `interface TitleKey { tmdbId: number; contentType: ContentTypeEnum }` and `titleKey(title): string`, e.g. `"tv:123"`
  - `TitleTraits` (`tmdbId`, `contentType`, `genreIds`, `castIds`, `keywordIds`) and `FetchedTitle`
  - `recommend(sources: TitleTraits[], options: RecommendOptions): Promise<FetchedTitle[]>`, best first. `RecommendOptions` is `{ types, exclude, match: "all" | "any", pages, skipFailures?, request? }`
  - `saveTitles(titles: FetchedTitle[]): Promise<void>`
  - `discoverMovies` and `discoverTVShows` accept `match`

- [ ] **Step 1: Write the failing tests**

Create `src/lib/recommendations/engine.test.ts`:

````ts
import { beforeEach, describe, expect, it, vi } from "vitest";

import { tmdbClient } from "@/lib/tmdb/client";

import { recommend, type RecommendOptions, type TitleTraits } from "./engine";

// Only the constants are needed, and the real module wants a database.
vi.mock("@/lib/db", () => import("@/lib/db/schema"));
vi.mock("@/lib/tmdb/client", () => ({
  tmdbClient: {
    discoverMovies: vi.fn(),
    discoverTVShows: vi.fn(),
    getExtendedMovieDetails: vi.fn(),
    getExtendedTVShowDetails: vi.fn(),
  },
}));

const details = (id: number, genres: number[] = [18]) => ({
  id,
  title: `Film ${id}`,
  name: `Show ${id}`,
  genres: genres.map((genre) => ({ id: genre })),
  release_date: "2020-01-01",
  first_air_date: "2020-01-01",
  vote_average: 7,
  vote_count: 500,
  popularity: 10,
});

const source = (
  tmdbId: number,
  contentType: "movie" | "tv",
  traits: Partial<TitleTraits> = {},
): TitleTraits => ({
  tmdbId,
  contentType,
  genreIds: [18],
  castIds: [],
  keywordIds: [],
  ...traits,
});

const options = (over: Partial<RecommendOptions> = {}): RecommendOptions => ({
  types: ["movie", "tv"],
  exclude: new Set(),
  match: "any",
  pages: 2,
  ...over,
});

const found = (...ids: number[]) =>
  ({ results: ids.map((id) => ({ id })) }) as any;

describe("recommend", () => {
  beforeEach(() => {
    vi.mocked(tmdbClient.discoverMovies).mockResolvedValue(found());
    vi.mocked(tmdbClient.discoverTVShows).mockResolvedValue(found());
    vi.mocked(tmdbClient.getExtendedMovieDetails).mockImplementation(
      async (id) => details(id) as any,
    );
    vi.mocked(tmdbClient.getExtendedTVShowDetails).mockImplementation(
      async (id) => details(id) as any,
    );
  });

  it("searches with the match and number of pages it is given", async () => {
    await recommend([source(1, "movie", { castIds: [7] })], options());

    const searches = vi
      .mocked(tmdbClient.discoverMovies)
      .mock.calls.map(([params]) => params);
    expect(searches).toEqual([
      { page: 1, sortBy: "popularity.desc", match: "any", withCast: [7] },
      { page: 2, sortBy: "popularity.desc", match: "any", withCast: [7] },
      { page: 1, sortBy: "popularity.desc", match: "any", withGenres: [18] },
      { page: 2, sortBy: "popularity.desc", match: "any", withGenres: [18] },
    ]);
    expect(tmdbClient.discoverTVShows).not.toHaveBeenCalled();
  });

  it("puts what shares more first, and leaves out what it is told to", async () => {
    vi.mocked(tmdbClient.discoverTVShows).mockResolvedValue(found(10, 11, 12));
    vi.mocked(tmdbClient.getExtendedTVShowDetails).mockImplementation(
      async (id) => details(id, id === 11 ? [18, 80] : [18]) as any,
    );

    const ranked = await recommend(
      [source(1, "tv", { genreIds: [18, 80] })],
      options({ exclude: new Set(["tv:12", "movie:10"]) }),
    );

    expect(ranked.map((title) => title.tmdbId)).toEqual([11, 10]);
  });

  it("fails on a candidate it cannot fetch, unless told to skip it", async () => {
    vi.mocked(tmdbClient.discoverTVShows).mockResolvedValue(found(10, 11));
    vi.mocked(tmdbClient.getExtendedTVShowDetails).mockImplementation(
      async (id) => {
        if (id === 10) throw new Error("TMDB 500");
        return details(id) as any;
      },
    );
    const sources = [source(1, "tv")];

    await expect(recommend(sources, options())).rejects.toThrow("TMDB 500");
    const ranked = await recommend(sources, options({ skipFailures: true }));
    expect(ranked.map((title) => title.tmdbId)).toEqual([11]);
  });
});
````

Change `src/lib/tmdb/client.test.ts`:

````diff
diff --git a/src/lib/tmdb/client.test.ts b/src/lib/tmdb/client.test.ts
index 70efd60..f883bc0 100644
--- a/src/lib/tmdb/client.test.ts
+++ b/src/lib/tmdb/client.test.ts
@@ -98,3 +98,31 @@ describe("isTMDBHttpError", () => {
     },
   );
 });
+
+describe("discover", () => {
+  afterEach(() => {
+    vi.unstubAllEnvs();
+    vi.unstubAllGlobals();
+    vi.resetModules();
+  });
+
+  it.each([
+    ["all", "1,2"],
+    ["any", "1|2"],
+    [undefined, "1,2"],
+  ] as const)("asks for %s of the ids as %s", async (match, expected) => {
+    vi.stubEnv("TMDB_API_KEY", "test-key");
+    const fetchMock = vi.fn(async (_url: string) => Response.json({ results: [] }));
+    vi.stubGlobal("fetch", fetchMock);
+    vi.resetModules();
+    const { tmdbClient } = await import("./client");
+
+    await tmdbClient.discoverMovies({ withGenres: [1, 2], match });
+    await tmdbClient.discoverTVShows({ withGenres: [1, 2], match });
+
+    const asked = fetchMock.mock.calls.map(([url]) =>
+      new URL(url).searchParams.get("with_genres"),
+    );
+    expect(asked).toEqual([expected, expected]);
+  });
+});
````

- [ ] **Step 2: Run them and watch them fail**

Run: `pnpm vitest run src/lib/recommendations src/lib/lists/recommendations.test.ts src/lib/tmdb/client.test.ts`
Expected: FAIL. `./engine` does not exist, and asking for any of the ids still sends "1,2". The list tests pass.

- [ ] **Step 3: Write the code**

Change `src/lib/lists/recommendations.ts`:

````diff
diff --git a/src/lib/lists/recommendations.ts b/src/lib/lists/recommendations.ts
index 4787cec..9bb60f1 100644
--- a/src/lib/lists/recommendations.ts
+++ b/src/lib/lists/recommendations.ts
@@ -1,7 +1,12 @@
 import { and, eq, inArray, or, sql } from "drizzle-orm";
 
+import {
+  recommend,
+  saveTitles,
+  type TitleKey,
+  titleKey,
+} from "@/lib/recommendations/engine";
 import { getAllCachedContent } from "@/lib/tmdb/cache-utils";
-import { tmdbClient } from "@/lib/tmdb/client";
 
 import type { TMDBCache } from "../db";
 import {
@@ -15,108 +20,15 @@ import {
 } from "../db";
 import { getList } from "./service";
 
-// `runtime` is deliberately optional here. The recommendations writer has no
-// reason to know a film's length, and the Series Finale runtime cache is
-// warmed by its own backfill, which looks for exactly these null rows.
-type CacheEquivalent = Omit<
-  TMDBCache,
-  "id" | "createdAt" | "updatedAt" | "runtime"
-> & { runtime?: number | null };
-type RecommendationKey = { tmdbId: number; contentType: ContentTypeEnum };
-
-function pickTopIdsByCount(tally: Map<number, number>): number[] {
-  /* Suggested improvements:
- - Be smarter about the "top matches" than just picking the best 3
- - Ideally, look for matches which are _above_ the rest
- - That may mean picking only 2 if the 3rd best and beyond all have relatively low tallies
- - Or it may mean picking the top 5 if they're all above the average
- - Also, it makes sense to scale this based on the "commonality" of the input factor (ie only return 2 or 3 genres but maybe return 5+ keywords or cast members where matches are common)
- */
-
-  const sorted = Array.from(tally.entries())
-    .sort((a, b) => b[1] - a[1])
-    .map(([id]) => id);
-
-  const take = Math.min(3, sorted.length);
-  return sorted.slice(0, take);
-}
-
-async function mapWithConcurrency<T, R>(
-  items: T[],
-  concurrency: number,
-  fn: (item: T) => Promise<R>,
-): Promise<R[]> {
-  const results: R[] = new Array(items.length);
-  let nextIndex = 0;
-
-  async function worker() {
-    while (nextIndex < items.length) {
-      const i = nextIndex;
-      nextIndex += 1;
-      results[i] = await fn(items[i]!);
-    }
-  }
-
-  await Promise.all(
-    Array.from({ length: Math.min(concurrency, items.length) }).map(() =>
-      worker(),
-    ),
-  );
-
-  return results;
-}
-
-function getYearCutoffDate(years: number): Date {
-  const d = new Date();
-  d.setFullYear(d.getFullYear() - years);
-  return d;
-}
-
-async function upsertTMDBCacheRows(items: CacheEquivalent[]): Promise<void> {
-  for (const item of items) {
-    await db
-      .insert(tmdbCache)
-      .values({
-        tmdbId: item.tmdbId,
-        contentType: item.contentType,
-        title: item.title,
-        overview: item.overview,
-        posterPath: item.posterPath,
-        backdropPath: item.backdropPath,
-        releaseDate: item.releaseDate,
-        voteAverage: item.voteAverage,
-        voteCount: item.voteCount ?? 0,
-        popularity: item.popularity,
-        genreIds: item.genreIds ?? [],
-        castIds: item.castIds ?? [],
-        keywordIds: item.keywordIds ?? [],
-        adult: item.adult ?? null,
-        updatedAt: new Date(),
-      })
-      .onConflictDoUpdate({
-        target: [tmdbCache.tmdbId, tmdbCache.contentType],
-        set: {
-          title: item.title,
-          overview: item.overview,
-          posterPath: item.posterPath,
-          backdropPath: item.backdropPath,
-          releaseDate: item.releaseDate,
-          voteAverage: item.voteAverage,
-          voteCount: item.voteCount ?? 0,
-          popularity: item.popularity,
-          genreIds: item.genreIds ?? [],
-          castIds: item.castIds ?? [],
-          keywordIds: item.keywordIds ?? [],
-          adult: item.adult ?? null,
-          updatedAt: new Date(),
-        },
-      });
-  }
-}
+const TYPES_IN_LIST: Record<string, ContentTypeEnum[]> = {
+  [ListType.MOVIE]: [ContentType.MOVIE],
+  [ListType.TV]: [ContentType.TV],
+  [ListType.MIXED]: [ContentType.MOVIE, ContentType.TV],
+};
 
 async function saveRecommendationsCache(
   listId: string,
-  recommendations: RecommendationKey[],
+  recommendations: TitleKey[],
   itemsUpdatedAt: Date,
 ): Promise<void> {
   await db
@@ -173,56 +85,6 @@ async function fetchCacheRowsByIds(
     .where(or(...conditions));
 }
 
-function scoreCandidate(
-  candidate: CacheEquivalent,
-  tallies: {
-    cast: Map<number, number>;
-    genres: Map<number, number>;
-    keywords: Map<number, number>;
-  },
-): number {
-  let score = 0;
-
-  /* Suggested improvements:
-  - Rebalance core factors below based on number of typical matches
-  - Scale "bonus score" elements based on the average base score so they don't get washed out
-  */
-
-  // highest sampled genre count: 9 (3.39 avg)
-
-  for (const genreId of candidate.genreIds ?? []) {
-    const count = tallies.genres.get(genreId);
-    if (count) score += 3 * count;
-  }
-
-  // highest sampled keyword count: 35 (14.09 avg)
-
-  for (const keywordId of candidate.keywordIds ?? []) {
-    const count = tallies.keywords.get(keywordId);
-    if (count) score += 2 * count;
-  }
-
-  // highest sampled cast count: 50 (max - 37.35 avg)
-
-  for (const castId of candidate.castIds ?? []) {
-    const count = tallies.cast.get(castId);
-    if (count) score += 0.5 * count;
-  }
-
-  const voteAverage = Number(candidate.voteAverage);
-  const voteCount = candidate.voteCount ?? 0;
-  const voteWeight = Math.min(1, Math.max(0, voteCount / 100));
-  score += voteAverage * voteWeight;
-
-  const popularity = Number(candidate.popularity);
-  score += Math.min(5, popularity * 0.01);
-
-  const cutoff = getYearCutoffDate(5);
-  if (candidate.releaseDate >= cutoff) score += 5;
-
-  return score;
-}
-
 export async function getListRecommendations(userId: string, listId: string) {
   const list = await getList(userId, listId);
   if (list === "notFound") return "notFound" as const;
@@ -268,259 +130,27 @@ export async function getListRecommendations(userId: string, listId: string) {
 
   if (rawListItems.length === 0) return [];
 
-  const listKeys = new Set(
-    rawListItems.map((i) => `${i.contentType}:${i.tmdbId}`),
-  );
-
-  const listToFetch = rawListItems.map((i) => ({
+  const items = rawListItems.map((i) => ({
     tmdbId: i.tmdbId,
     contentType: i.contentType as ContentTypeEnum,
   }));
 
-  const listRowsWithExtras = await fetchCacheRowsByIds(listToFetch);
-
-  const movieTallies = {
-    cast: new Map<number, number>(),
-    genres: new Map<number, number>(),
-    keywords: new Map<number, number>(),
-  };
-  const tvTallies = {
-    cast: new Map<number, number>(),
-    genres: new Map<number, number>(),
-    keywords: new Map<number, number>(),
-  };
-
-  const inc = (m: Map<number, number>, id: number) =>
-    m.set(id, (m.get(id) ?? 0) + 1);
-
-  for (const row of listRowsWithExtras) {
-    const contentType = row.contentType as ContentTypeEnum;
-    const tallies =
-      contentType === ContentType.MOVIE ? movieTallies : tvTallies;
-
-    for (const genreId of row.genreIds ?? []) inc(tallies.genres, genreId);
-    for (const keywordId of row.keywordIds ?? [])
-      inc(tallies.keywords, keywordId);
-    for (const castId of row.castIds ?? []) inc(tallies.cast, castId);
-  }
-
-  const allowMovies =
-    list.listType === ListType.MOVIE || list.listType === ListType.MIXED;
-  const allowTV =
-    list.listType === ListType.TV || list.listType === ListType.MIXED;
-
-  const movieTop = {
-    cast: pickTopIdsByCount(movieTallies.cast),
-    genres: pickTopIdsByCount(movieTallies.genres),
-    keywords: pickTopIdsByCount(movieTallies.keywords),
-  };
-  const tvTop = {
-    genres: pickTopIdsByCount(tvTallies.genres),
-    keywords: pickTopIdsByCount(tvTallies.keywords),
-  };
-
-  const discoverPromises: Promise<
-    { tmdbId: number; contentType: ContentTypeEnum }[]
-  >[] = [];
-
-  if (allowMovies) {
-    if (movieTop.cast.length) {
-      Array.from({ length: 4 }).forEach((_, i) => {
-        discoverPromises.push(
-          tmdbClient
-            .discoverMovies({
-              page: i + 1,
-              sortBy: "popularity.desc",
-              withCast: movieTop.cast,
-            })
-            .then((r) =>
-              r.results.map((m) => ({
-                tmdbId: m.id,
-                contentType: ContentType.MOVIE,
-              })),
-            ),
-        );
-      });
-    }
-
-    if (movieTop.keywords.length) {
-      Array.from({ length: 4 }).forEach((_, i) => {
-        discoverPromises.push(
-          tmdbClient
-            .discoverMovies({
-              page: i + 1,
-              sortBy: "popularity.desc",
-              withKeywords: movieTop.keywords,
-            })
-            .then((r) =>
-              r.results.map((m) => ({
-                tmdbId: m.id,
-                contentType: ContentType.MOVIE,
-              })),
-            ),
-        );
-      });
-    }
-
-    if (movieTop.genres.length) {
-      Array.from({ length: 4 }).forEach((_, i) => {
-        discoverPromises.push(
-          tmdbClient
-            .discoverMovies({
-              page: i + 1,
-              sortBy: "popularity.desc",
-              withGenres: movieTop.genres,
-            })
-            .then((r) =>
-              r.results.map((m) => ({
-                tmdbId: m.id,
-                contentType: ContentType.MOVIE,
-              })),
-            ),
-        );
-      });
-    }
-  }
-
-  if (allowTV) {
-    if (tvTop.keywords.length) {
-      Array.from({ length: 4 }).forEach((_, i) => {
-        discoverPromises.push(
-          tmdbClient
-            .discoverTVShows({
-              page: i + 1,
-              sortBy: "popularity.desc",
-              withKeywords: tvTop.keywords,
-            })
-            .then((r) =>
-              r.results.map((t) => ({
-                tmdbId: t.id,
-                contentType: ContentType.TV,
-              })),
-            ),
-        );
-      });
-    }
-
-    if (tvTop.genres.length) {
-      Array.from({ length: 4 }).forEach((_, i) => {
-        discoverPromises.push(
-          tmdbClient
-            .discoverTVShows({
-              page: i + 1,
-              sortBy: "popularity.desc",
-              withGenres: tvTop.genres,
-            })
-            .then((r) =>
-              r.results.map((t) => ({
-                tmdbId: t.id,
-                contentType: ContentType.TV,
-              })),
-            ),
-        );
-      });
-    }
-  }
-
-  if (!discoverPromises.length) {
-    await saveRecommendationsCache(listId, [], latestItemCreatedAt);
-    return [];
-  }
-
-  const discovered = (await Promise.all(discoverPromises)).flat();
-  const discoveredUnique = new Map<
-    string,
-    { tmdbId: number; contentType: ContentTypeEnum }
-  >();
-  for (const d of discovered) {
-    const key = `${d.contentType}:${d.tmdbId}`;
-    if (!discoveredUnique.has(key)) discoveredUnique.set(key, d);
-  }
-
-  const candidates = Array.from(discoveredUnique.values()).filter(
-    (c) => !listKeys.has(`${c.contentType}:${c.tmdbId}`),
-  );
-
-  if (!candidates.length) {
-    await saveRecommendationsCache(listId, [], latestItemCreatedAt);
-    return [];
-  }
-
-  const movieIds = candidates
-    .filter((c) => c.contentType === ContentType.MOVIE)
-    .map((c) => c.tmdbId);
-  const tvIds = candidates
-    .filter((c) => c.contentType === ContentType.TV)
-    .map((c) => c.tmdbId);
-
-  const [movieDetails, tvDetails] = await Promise.all([
-    mapWithConcurrency(movieIds, 3, (id) =>
-      tmdbClient.getExtendedMovieDetails(id),
-    ),
-    mapWithConcurrency(tvIds, 3, (id) =>
-      tmdbClient.getExtendedTVShowDetails(id),
-    ),
-  ]);
-
-  const candidateDetails: CacheEquivalent[] = [];
-  movieDetails.forEach((m) => {
-    candidateDetails.push({
-      tmdbId: m.id,
-      contentType: ContentType.MOVIE,
-      title: m.title,
-      overview: m.overview,
-      posterPath: m.poster_path,
-      backdropPath: m.backdrop_path,
-      genreIds: m.genres?.map((g) => g.id) ?? [],
-      castIds: m.credits?.cast?.slice(0, 50).map((c) => c.id) ?? [],
-      keywordIds: m.keywords?.keywords?.map((k) => k.id) ?? [],
-      releaseDate: m.release_date ? new Date(m.release_date) : new Date(0),
-      voteAverage: m.vote_average.toString(),
-      voteCount: m.vote_count,
-      popularity: m.popularity.toString(),
-      adult: m.adult,
-    });
-  });
-
-  tvDetails.forEach((t) => {
-    candidateDetails.push({
-      tmdbId: t.id,
-      contentType: ContentType.TV,
-      title: t.name,
-      overview: t.overview,
-      posterPath: t.poster_path,
-      backdropPath: t.backdrop_path,
-      genreIds: t.genres?.map((g) => g.id) ?? [],
-      castIds: t.aggregate_credits?.cast?.slice(0, 50).map((c) => c.id) ?? [],
-      keywordIds: t.keywords?.results?.map((k) => k.id) ?? [],
-      releaseDate: t.first_air_date ? new Date(t.first_air_date) : new Date(0),
-      voteAverage: t.vote_average.toString(),
-      voteCount: t.vote_count,
-      popularity: t.popularity.toString(),
-      adult: false,
-    });
+  const ranked = await recommend(await fetchCacheRowsByIds(items), {
+    types: TYPES_IN_LIST[list.listType] ?? [],
+    exclude: new Set(items.map(titleKey)),
+    match: "all",
+    pages: 4,
   });
 
-  const scored = candidateDetails
-    .map((c) => {
-      const tallies =
-        c.contentType === ContentType.MOVIE ? movieTallies : tvTallies;
-      return {
-        content: c,
-        score: scoreCandidate(c, tallies),
-      };
-    })
-    .sort((a, b) => b.score - a.score);
-
-  const take = Math.min(12, Math.max(6, scored.length));
-  const topCandidates = scored.slice(0, take).map((s) => s.content);
-  const recommendations: RecommendationKey[] = topCandidates.map((c) => ({
-    tmdbId: c.tmdbId,
-    contentType: c.contentType as ContentTypeEnum,
+  const top = ranked.slice(0, 12);
+  const recommendations: TitleKey[] = top.map((title) => ({
+    tmdbId: title.tmdbId,
+    contentType: title.contentType as ContentTypeEnum,
   }));
 
-  await upsertTMDBCacheRows(topCandidates);
+  await saveTitles(top);
   await saveRecommendationsCache(listId, recommendations, latestItemCreatedAt);
+  if (recommendations.length === 0) return [];
 
   return getAllCachedContent(recommendations, userId);
 }
````

Create `src/lib/recommendations/engine.ts`:

````ts
import {
  ContentType,
  type ContentTypeEnum,
  db,
  type TMDBCache,
  tmdbCache,
} from "@/lib/db";
import {
  type ExtendedTMDBMovieDetails,
  type ExtendedTMDBTVShowDetails,
  type RequestOptions,
  tmdbClient,
} from "@/lib/tmdb/client";

export interface TitleKey {
  tmdbId: number;
  contentType: ContentTypeEnum;
}

export const titleKey = (title: { tmdbId: number; contentType: string }) =>
  `${title.contentType}:${title.tmdbId}`;

/** What two titles are compared on. */
export type TitleTraits = Pick<
  TMDBCache,
  "tmdbId" | "contentType" | "genreIds" | "castIds" | "keywordIds"
>;

// `runtime` is optional: Series Finale's backfill looks for the rows without one.
export type FetchedTitle = Omit<
  TMDBCache,
  "id" | "createdAt" | "updatedAt" | "runtime"
> & { runtime?: number | null };

export interface RecommendOptions {
  types: readonly ContentTypeEnum[];
  /** `titleKey`s never to suggest. */
  exclude: ReadonlySet<string>;
  /** Whether a candidate must have all three top cast, genres or keywords, or any. */
  match: "all" | "any";
  /** Pages read for each search. */
  pages: number;
  /** Leave out a candidate whose details cannot be fetched, instead of failing. */
  skipFailures?: boolean;
  request?: RequestOptions;
}

interface Tallies {
  cast: Map<number, number>;
  genres: Map<number, number>;
  keywords: Map<number, number>;
}

function pickTopIdsByCount(tally: Map<number, number>): number[] {
  /* Suggested improvements:
 - Be smarter about the "top matches" than just picking the best 3
 - Ideally, look for matches which are _above_ the rest
 - That may mean picking only 2 if the 3rd best and beyond all have relatively low tallies
 - Or it may mean picking the top 5 if they're all above the average
 - Also, it makes sense to scale this based on the "commonality" of the input factor (ie only return 2 or 3 genres but maybe return 5+ keywords or cast members where matches are common)
 */

  const sorted = Array.from(tally.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([id]) => id);

  const take = Math.min(3, sorted.length);
  return sorted.slice(0, take);
}

async function mapWithConcurrency<T, R>(
  items: T[],
  concurrency: number,
  fn: (item: T) => Promise<R>,
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let nextIndex = 0;

  async function worker() {
    while (nextIndex < items.length) {
      const i = nextIndex;
      nextIndex += 1;
      results[i] = await fn(items[i]!);
    }
  }

  await Promise.all(
    Array.from({ length: Math.min(concurrency, items.length) }).map(() =>
      worker(),
    ),
  );

  return results;
}

function getYearCutoffDate(years: number): Date {
  const d = new Date();
  d.setFullYear(d.getFullYear() - years);
  return d;
}

function scoreCandidate(
  candidate: FetchedTitle,
  tallies: Tallies,
): number {
  let score = 0;

  /* Suggested improvements:
  - Rebalance core factors below based on number of typical matches
  - Scale "bonus score" elements based on the average base score so they don't get washed out
  */

  // highest sampled genre count: 9 (3.39 avg)

  for (const genreId of candidate.genreIds ?? []) {
    const count = tallies.genres.get(genreId);
    if (count) score += 3 * count;
  }

  // highest sampled keyword count: 35 (14.09 avg)

  for (const keywordId of candidate.keywordIds ?? []) {
    const count = tallies.keywords.get(keywordId);
    if (count) score += 2 * count;
  }

  // highest sampled cast count: 50 (max - 37.35 avg)

  for (const castId of candidate.castIds ?? []) {
    const count = tallies.cast.get(castId);
    if (count) score += 0.5 * count;
  }

  const voteAverage = Number(candidate.voteAverage);
  const voteCount = candidate.voteCount ?? 0;
  const voteWeight = Math.min(1, Math.max(0, voteCount / 100));
  score += voteAverage * voteWeight;

  const popularity = Number(candidate.popularity);
  score += Math.min(5, popularity * 0.01);

  const cutoff = getYearCutoffDate(5);
  if (candidate.releaseDate >= cutoff) score += 5;

  return score;
}

function tally(titles: TitleTraits[]): Tallies {
  const tallies: Tallies = {
    cast: new Map(),
    genres: new Map(),
    keywords: new Map(),
  };
  const add = (counts: Map<number, number>, ids: number[] | null) => {
    for (const id of ids ?? []) counts.set(id, (counts.get(id) ?? 0) + 1);
  };
  for (const title of titles) {
    add(tallies.cast, title.castIds);
    add(tallies.genres, title.genreIds);
    add(tallies.keywords, title.keywordIds);
  }
  return tallies;
}

const toDate = (day: string | null | undefined) =>
  day ? new Date(day) : new Date(0);

const fromMovie = (movie: ExtendedTMDBMovieDetails): FetchedTitle => ({
  tmdbId: movie.id,
  contentType: ContentType.MOVIE,
  title: movie.title,
  overview: movie.overview,
  posterPath: movie.poster_path,
  backdropPath: movie.backdrop_path,
  genreIds: movie.genres?.map((g) => g.id) ?? [],
  castIds: movie.credits?.cast?.slice(0, 50).map((c) => c.id) ?? [],
  keywordIds: movie.keywords?.keywords?.map((k) => k.id) ?? [],
  releaseDate: toDate(movie.release_date),
  voteAverage: movie.vote_average.toString(),
  voteCount: movie.vote_count,
  popularity: movie.popularity.toString(),
  adult: movie.adult,
});

const fromShow = (show: ExtendedTMDBTVShowDetails): FetchedTitle => ({
  tmdbId: show.id,
  contentType: ContentType.TV,
  title: show.name,
  overview: show.overview,
  posterPath: show.poster_path,
  backdropPath: show.backdrop_path,
  genreIds: show.genres?.map((g) => g.id) ?? [],
  castIds: show.aggregate_credits?.cast?.slice(0, 50).map((c) => c.id) ?? [],
  keywordIds: show.keywords?.results?.map((k) => k.id) ?? [],
  releaseDate: toDate(show.first_air_date),
  voteAverage: show.vote_average.toString(),
  voteCount: show.vote_count,
  popularity: show.popularity.toString(),
  adult: false,
});

async function findCandidates(
  type: ContentTypeEnum,
  tallies: Tallies,
  { match, pages }: RecommendOptions,
): Promise<number[]> {
  const cast = pickTopIdsByCount(tallies.cast);
  const genres = pickTopIdsByCount(tallies.genres);
  const keywords = pickTopIdsByCount(tallies.keywords);

  // TMDB cannot search shows by cast.
  const searches = [
    ...(type === ContentType.MOVIE && cast.length ? [{ withCast: cast }] : []),
    ...(keywords.length ? [{ withKeywords: keywords }] : []),
    ...(genres.length ? [{ withGenres: genres }] : []),
  ];

  const found = await Promise.all(
    searches.flatMap((search) =>
      Array.from({ length: pages }, async (_, i) => {
        const params = {
          page: i + 1,
          sortBy: "popularity.desc",
          match,
          ...search,
        };
        const { results } =
          type === ContentType.MOVIE
            ? await tmdbClient.discoverMovies(params)
            : await tmdbClient.discoverTVShows(params);
        return results.map((result) => result.id);
      }),
    ),
  );
  return [...new Set(found.flat())];
}

async function fetchDetails(
  type: ContentTypeEnum,
  tmdbId: number,
  { request, skipFailures }: RecommendOptions,
): Promise<FetchedTitle | null> {
  const options: [RequestOptions?] = request ? [request] : [];
  try {
    return type === ContentType.MOVIE
      ? fromMovie(await tmdbClient.getExtendedMovieDetails(tmdbId, ...options))
      : fromShow(await tmdbClient.getExtendedTVShowDetails(tmdbId, ...options));
  } catch (error) {
    if (!skipFailures) throw error;
    return null;
  }
}

/**
 * Finds titles like `sources` on TMDB, best first. Shows and films are tallied
 * apart but ranked together.
 */
export async function recommend(
  sources: TitleTraits[],
  options: RecommendOptions,
): Promise<FetchedTitle[]> {
  const perType = await Promise.all(
    options.types.map(async (type) => {
      const tallies = tally(sources.filter((s) => s.contentType === type));
      const candidates = (await findCandidates(type, tallies, options)).filter(
        (tmdbId) =>
          !options.exclude.has(titleKey({ tmdbId, contentType: type })),
      );
      return { type, tallies, candidates };
    }),
  );

  const scored = await Promise.all(
    perType.map(async ({ type, tallies, candidates }) => {
      const details = await mapWithConcurrency(candidates, 3, (tmdbId) =>
        fetchDetails(type, tmdbId, options),
      );
      return details.flatMap((title) =>
        title ? [{ title, score: scoreCandidate(title, tallies) }] : [],
      );
    }),
  );

  return scored
    .flat()
    .sort((a, b) => b.score - a.score)
    .map(({ title }) => title);
}

/** Stores what `recommend` fetched, so the titles can be shown. */
export async function saveTitles(items: FetchedTitle[]): Promise<void> {
  for (const item of items) {
    await db
      .insert(tmdbCache)
      .values({
        tmdbId: item.tmdbId,
        contentType: item.contentType,
        title: item.title,
        overview: item.overview,
        posterPath: item.posterPath,
        backdropPath: item.backdropPath,
        releaseDate: item.releaseDate,
        voteAverage: item.voteAverage,
        voteCount: item.voteCount ?? 0,
        popularity: item.popularity,
        genreIds: item.genreIds ?? [],
        castIds: item.castIds ?? [],
        keywordIds: item.keywordIds ?? [],
        adult: item.adult ?? null,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: [tmdbCache.tmdbId, tmdbCache.contentType],
        set: {
          title: item.title,
          overview: item.overview,
          posterPath: item.posterPath,
          backdropPath: item.backdropPath,
          releaseDate: item.releaseDate,
          voteAverage: item.voteAverage,
          voteCount: item.voteCount ?? 0,
          popularity: item.popularity,
          genreIds: item.genreIds ?? [],
          castIds: item.castIds ?? [],
          keywordIds: item.keywordIds ?? [],
          adult: item.adult ?? null,
          updatedAt: new Date(),
        },
      });
  }
}
````

Change `src/lib/tmdb/client.ts`:

````diff
diff --git a/src/lib/tmdb/client.ts b/src/lib/tmdb/client.ts
index 76d850c..27f0116 100644
--- a/src/lib/tmdb/client.ts
+++ b/src/lib/tmdb/client.ts
@@ -495,27 +495,31 @@ class TMDBClient {
       withCast?: number[];
       withGenres?: number[];
       withKeywords?: number[];
+      /** Whether a title needs all of the ids in each list, or any one. */
+      match?: "all" | "any";
     } = {},
   ): Promise<TMDBSearchResult> {
     const queryParams: Record<string, string> = {
       page: (params.page || 1).toString(),
       sort_by: params.sortBy || "popularity.desc",
     };
+    // TMDB reads a comma as "and" and a pipe as "or".
+    const separator = params.match === "any" ? "|" : ",";
 
     if (params.genre) {
       queryParams.with_genres = params.genre.toString();
     }
 
     if (params.withCast?.length) {
-      queryParams.with_cast = params.withCast.join(",");
+      queryParams.with_cast = params.withCast.join(separator);
     }
 
     if (params.withGenres?.length) {
-      queryParams.with_genres = params.withGenres.join(",");
+      queryParams.with_genres = params.withGenres.join(separator);
     }
 
     if (params.withKeywords?.length) {
-      queryParams.with_keywords = params.withKeywords.join(",");
+      queryParams.with_keywords = params.withKeywords.join(separator);
     }
 
     if (params.year) {
@@ -534,23 +538,27 @@ class TMDBClient {
       sortBy?: string;
       withGenres?: number[];
       withKeywords?: number[];
+      /** Whether a title needs all of the ids in each list, or any one. */
+      match?: "all" | "any";
     } = {},
   ): Promise<TMDBSearchResult> {
     const queryParams: Record<string, string> = {
       page: (params.page || 1).toString(),
       sort_by: params.sortBy || "popularity.desc",
     };
+    // TMDB reads a comma as "and" and a pipe as "or".
+    const separator = params.match === "any" ? "|" : ",";
 
     if (params.genre) {
       queryParams.with_genres = params.genre.toString();
     }
 
     if (params.withGenres?.length) {
-      queryParams.with_genres = params.withGenres.join(",");
+      queryParams.with_genres = params.withGenres.join(separator);
     }
 
     if (params.withKeywords?.length) {
-      queryParams.with_keywords = params.withKeywords.join(",");
+      queryParams.with_keywords = params.withKeywords.join(separator);
     }
 
     if (params.year) {
````

- [ ] **Step 4: Run the tests again**

Run the same command. Expected: PASS. Then `pnpm typecheck` and `pnpm lint:ci`. Expected: no errors.

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "refactor: share the recommendation engine beyond lists" -m "Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"
```

---

### Task 3: Work out each user's recommendations

The table, the rules for when a set is due, the claim that stops two calculations at once, and what each title is like.

**Files:**
- Modify: `src/lib/db/schema.ts`
- Test: `src/lib/recommendations/for-user.dbtest.ts`
- Test: `src/lib/recommendations/for-user.test.ts`
- Create: `src/lib/recommendations/for-user.ts`
- Create: `drizzle/0015_user_recommendations.sql` and its snapshot, generated

**Interfaces:**
- Consumes: Task 2's engine.
- Produces:
  - Table `userRecommendations`, types `UserRecommendations` and `StoredRecommendation { tmdbId; contentType; like: { tmdbId; contentType } | null }`, all from `@/lib/db`
  - `isDue(set, statuses: { updatedAt: Date }[], now?): boolean` from `@/lib/recommendations/for-user`
  - `updateRecommendations(userId: string, now?: Date): Promise<boolean>` from the same file

- [ ] **Step 1: Write the failing tests**

Create `src/lib/recommendations/for-user.dbtest.ts`:

````ts
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { db, tmdbCache, userRecommendations } from "@/lib/db";
import { addTitle, addUser, emptyDatabase, follow } from "@/test/db/fixtures";

import { type FetchedTitle, recommend } from "./engine";
import { updateRecommendations } from "./for-user";

vi.mock("./engine", async (original) => ({
  ...(await original<typeof import("./engine")>()),
  recommend: vi.fn(),
}));

const NOW = new Date("2027-01-10T12:00:00Z");

const suggestion: FetchedTitle = {
  tmdbId: 9,
  contentType: "movie",
  title: "Arrival",
  overview: "",
  posterPath: null,
  backdropPath: null,
  releaseDate: new Date("2016-11-10"),
  voteAverage: "7.6",
  voteCount: 1000,
  popularity: "50",
  genreIds: [],
  castIds: [],
  keywordIds: [5],
  adult: false,
};

const stored = async (userId: string) =>
  (
    await db
      .select()
      .from(userRecommendations)
      .where(eq(userRecommendations.userId, userId))
  )[0];

describe("updateRecommendations", () => {
  let userId: string;

  beforeEach(async () => {
    await emptyDatabase();
    vi.mocked(recommend).mockResolvedValue([suggestion]);
    userId = await addUser();
    await addTitle(1, "tv", "Severance");
    await db.update(tmdbCache).set({ keywordIds: [5] });
    await follow(userId, 1, "tv", "paused");
  });

  it("stores the set, what each is like, and the titles themselves", async () => {
    expect(await updateRecommendations(userId, NOW)).toBe(true);

    expect(await stored(userId)).toMatchObject({
      items: [
        {
          tmdbId: 9,
          contentType: "movie",
          like: { tmdbId: 1, contentType: "tv" },
        },
      ],
      sourceCount: 1,
      computedAt: NOW,
    });
    const cached = await db.select().from(tmdbCache);
    expect(cached.map((title) => title.title)).toContain("Arrival");
  });

  it("learns from everything but dropped, and suggests none of it", async () => {
    await addTitle(2, "tv", "Dropped");
    await follow(userId, 2, "tv", "dropped");

    await updateRecommendations(userId, NOW);

    const [sources, options] = vi.mocked(recommend).mock.calls[0]!;
    expect(sources.map((title) => title.tmdbId)).toEqual([1]);
    expect(options.exclude).toEqual(new Set(["tv:1", "tv:2"]));
  });

  it("does nothing for a user who has only dropped titles", async () => {
    const other = await addUser();
    await follow(other, 1, "tv", "dropped");
    expect(await updateRecommendations(other, NOW)).toBe(false);
    expect(recommend).not.toHaveBeenCalled();
  });

  it("lets only one of two calculations at once through", async () => {
    const results = await Promise.all([
      updateRecommendations(userId, NOW),
      updateRecommendations(userId, NOW),
    ]);
    expect(results.toSorted()).toEqual([false, true]);
    expect(recommend).toHaveBeenCalledTimes(1);
  });

  it("keeps the old set after a failure, and waits before trying again", async () => {
    await updateRecommendations(userId, NOW);
    const later = (minutes: number) =>
      new Date(NOW.getTime() + 7 * 24 * 60 * 60_000 + minutes * 60_000);
    vi.mocked(recommend).mockRejectedValue(new Error("TMDB 500"));

    await expect(updateRecommendations(userId, later(0))).rejects.toThrow();
    expect((await stored(userId))?.items).toHaveLength(1);
    expect(await updateRecommendations(userId, later(4))).toBe(false);
    await expect(updateRecommendations(userId, later(6))).rejects.toThrow();
  });
});
````

Create `src/lib/recommendations/for-user.test.ts`:

````ts
import { describe, expect, it, vi } from "vitest";

import type { FetchedTitle } from "./engine";
import { findLike, isDue, pickBest, type TrackedTitle } from "./for-user";

// Only the constants are needed, and the real module wants a database.
vi.mock("@/lib/db", () => import("@/lib/db/schema"));
vi.mock("@/lib/tmdb/client", () => ({ tmdbClient: {} }));

const NOW = new Date("2027-01-10T12:00:00Z");
const ago = (minutes: number) => new Date(NOW.getTime() - minutes * 60_000);
const DAY = 24 * 60;

describe("isDue", () => {
  const set = (minutes: number, sourceCount = 50) => ({
    computedAt: ago(minutes),
    sourceCount,
  });

  it.each([
    ["with no set", undefined, ago(1), true],
    ["when none has finished", { computedAt: null, sourceCount: 0 }, ago(1), true],
    ["a week on, unchanged", set(7 * DAY), ago(8 * DAY), true],
    ["just under a week on, unchanged", set(7 * DAY - 1), ago(8 * DAY), false],
    ["a day on, changed", set(DAY), ago(1), true],
    ["just under a day on, changed", set(DAY - 1), ago(1), false],
    ["10 minutes on, changed, from 9 titles", set(10, 9), ago(1), true],
    ["9 minutes on, changed, from 9 titles", set(9, 9), ago(1), false],
    ["10 minutes on, changed, from 10 titles", set(10, 10), ago(1), false],
    ["10 minutes on, unchanged, from 9 titles", set(10, 9), ago(11), false],
  ])("%s", (_, stored, changedAt, expected) => {
    expect(isDue(stored, [{ updatedAt: ago(9 * DAY) }, { updatedAt: changedAt }], NOW)).toBe(expected);
  });
});

const tracked = (
  tmdbId: number,
  over: Partial<TrackedTitle> = {},
): TrackedTitle => ({
  tmdbId,
  contentType: "tv",
  genreIds: [18],
  castIds: [],
  keywordIds: [],
  status: "watching",
  updatedAt: ago(DAY),
  ...over,
});

describe("findLike", () => {
  const candidate = {
    tmdbId: 99,
    contentType: "movie",
    genreIds: [18, 80],
    castIds: [1, 2],
    keywordIds: [5, 6],
  };

  it("picks the title with the most in common, of either type", () => {
    const like = findLike(candidate, [
      tracked(1, { castIds: [1, 2] }),
      tracked(2, { keywordIds: [5, 6] }),
    ]);
    expect(like).toEqual({ tmdbId: 2, contentType: "tv" });
  });

  it("breaks a tie by the most recently updated", () => {
    const like = findLike(candidate, [
      tracked(1, { keywordIds: [5] }),
      tracked(2, { keywordIds: [6], updatedAt: ago(1) }),
      tracked(3, { keywordIds: [5] }),
    ]);
    expect(like?.tmdbId).toBe(2);
  });

  it("finds nothing in a genre alone, or in a title not started", () => {
    const like = findLike(candidate, [
      tracked(1, { genreIds: [18, 80] }),
      tracked(2, { keywordIds: [5, 6], status: "planning" }),
    ]);
    expect(like).toBeNull();
  });
});

describe("pickBest", () => {
  const fetched = (
    tmdbId: number,
    contentType: string,
    releaseDate = "2020-01-01",
  ) =>
    ({
      tmdbId,
      contentType,
      releaseDate: new Date(releaseDate),
    }) as FetchedTitle;
  const ids = (titles: FetchedTitle[]) => titles.map((title) => title.tmdbId);
  const ranked = [1, 2, 3]
    .map((id) => fetched(id, "tv"))
    .concat([11, 12].map((id) => fetched(id, "movie")));

  it("takes the types in turn, starting with the one tracked more", () => {
    const film = tracked(50, { contentType: "movie" });
    expect(ids(pickBest(ranked, [tracked(51)], NOW))).toEqual([1, 11, 2, 12, 3]);
    expect(ids(pickBest(ranked, [film], NOW))).toEqual([11, 1, 12, 2, 3]);
  });

  it("leaves out what is not released or has no date", () => {
    const titles = [
      fetched(1, "tv", "2027-01-11"),
      fetched(2, "tv", "1970-01-01"),
      fetched(3, "tv", "2027-01-10"),
    ];
    expect(ids(pickBest(titles, [tracked(51)], NOW))).toEqual([3]);
  });

  it("keeps twelve of each type", () => {
    const many = Array.from({ length: 20 }, (_, i) => fetched(i, "tv"));
    expect(pickBest(many, [tracked(51)], NOW)).toHaveLength(12);
  });
});
````

- [ ] **Step 2: Run them and watch them fail**

Run: `pnpm vitest run src/lib/recommendations & pnpm test:db src/lib/recommendations & wait`
Expected: FAIL. `./for-user` does not exist.

- [ ] **Step 3: Add the table**

Change `src/lib/db/schema.ts`:

````diff
diff --git a/src/lib/db/schema.ts b/src/lib/db/schema.ts
index 6cc0061..00f0406 100644
--- a/src/lib/db/schema.ts
+++ b/src/lib/db/schema.ts
@@ -167,6 +167,27 @@ export const listRecommendationsCache = pgTable(
   (table) => [unique().on(table.listId)],
 );
 
+export interface StoredRecommendation {
+  tmdbId: number;
+  contentType: ContentTypeEnum;
+  /** The user's own title it has most in common with. */
+  like: { tmdbId: number; contentType: ContentTypeEnum } | null;
+}
+
+/** The titles suggested to a user on the homepage, best first. */
+export const userRecommendations = pgTable("user_recommendations", {
+  userId: uuid("user_id")
+    .primaryKey()
+    .references(() => users.id, { onDelete: "cascade" }),
+  items: jsonb("items").$type<StoredRecommendation[]>().default([]).notNull(),
+  /** How many of the user's titles it was calculated from. */
+  sourceCount: integer("source_count").default(0).notNull(),
+  // When the calculation behind `items` started. Null until one has finished.
+  computedAt: timestamp("computed_at", { withTimezone: true }),
+  // When the latest calculation started, finished or not.
+  claimedAt: timestamp("claimed_at", { withTimezone: true }).notNull(),
+});
+
 // User content status table
 export const userContentStatus = pgTable(
   "user_content_status",
@@ -519,6 +540,8 @@ export type NewEpisodeWatchStatus = typeof episodeWatchStatus.$inferInsert;
 export type ActivityFeed = typeof activityFeed.$inferSelect;
 export type NewActivityFeed = typeof activityFeed.$inferInsert;
 
+export type UserRecommendations = typeof userRecommendations.$inferSelect;
+
 export type ShowSchedule = typeof showSchedules.$inferSelect;
 export type NewShowSchedule = typeof showSchedules.$inferInsert;
 
````

Generate the migration. It needs no database:

```bash
DATABASE_URL="postgresql://x:x@localhost/x" pnpm exec drizzle-kit generate --name user_recommendations
```

Expected: `drizzle/0015_user_recommendations.sql`, holding only this:

````sql
CREATE TABLE "user_recommendations" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"items" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"source_count" integer DEFAULT 0 NOT NULL,
	"computed_at" timestamp with time zone,
	"claimed_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "user_recommendations" ADD CONSTRAINT "user_recommendations_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
````

- [ ] **Step 4: Write the code**

Create `src/lib/recommendations/for-user.ts`:

````ts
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

import {
  type FetchedTitle,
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
/** Spares of each type, for when the user starts tracking some. */
const KEEP_PER_TYPE = 12;

/** A title the user tracks, with what recommendations compare. */
export interface TrackedTitle extends TitleTraits {
  status: WatchStatusEnum;
  updatedAt: Date;
}

/** Whether the set should be calculated again. */
export function isDue(
  set: Pick<UserRecommendations, "computedAt" | "sourceCount"> | undefined,
  statuses: { updatedAt: Date }[],
  now = new Date(),
): boolean {
  const computedAt = set?.computedAt;
  if (!computedAt) return true;
  const age = now.getTime() - computedAt.getTime();
  const wait = set.sourceCount < SMALL_CATALOGUE ? 10 * MINUTE_MS : DAY_MS;
  return (
    age >= 7 * DAY_MS ||
    (age >= wait && statuses.some(({ updatedAt }) => updatedAt > computedAt))
  );
}

const shared = (a: number[] | null, b: number[] | null) => {
  const ids = new Set(a);
  return (b ?? []).filter((id) => ids.has(id)).length;
};

/**
 * The title the user has started or finished that `candidate` has most in
 * common with. Null when they share no keyword or cast: a genre alone says
 * little.
 */
export function findLike(
  candidate: TitleTraits,
  tracked: TrackedTitle[],
): StoredRecommendation["like"] {
  let best: { title: TrackedTitle; score: number } | null = null;
  for (const title of tracked) {
    if (title.status === WatchStatus.PLANNING) continue;
    const keywords = shared(candidate.keywordIds, title.keywordIds);
    const cast = shared(candidate.castIds, title.castIds);
    if (keywords + cast === 0) continue;

    const genres = shared(candidate.genreIds, title.genreIds);
    const score = 3 * genres + 2 * keywords + 0.5 * cast;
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
  const [[set], statuses, taste] = await Promise.all([
    db
      .select()
      .from(userRecommendations)
      .where(eq(userRecommendations.userId, userId)),
    db
      .select({
        tmdbId: userContentStatus.tmdbId,
        contentType: userContentStatus.contentType,
        updatedAt: userContentStatus.updatedAt,
      })
      .from(userContentStatus)
      .where(eq(userContentStatus.userId, userId)),
    getTaste(userId),
  ]);

  if (taste.length === 0 || !isDue(set, statuses, now)) return false;
  if (!(await claim(userId, now))) return false;

  const ranked = await recommend(taste, {
    types: [ContentType.MOVIE, ContentType.TV],
    exclude: new Set(statuses.map(titleKey)),
    match: "any",
    pages: 2,
    skipFailures: true,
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
````

- [ ] **Step 5: Run the tests again**

Run the same command. Expected: PASS. Then `pnpm typecheck` and `pnpm lint:ci`. Expected: no errors.

- [ ] **Step 6: Commit**

```bash
git add -A && git commit -m "feat: work out recommendations from everything a user tracks" -m "Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"
```

---

### Task 4: A show's next episode, from stored dates

Says what the tick on a card would mark, without asking TMDB. Its test runs every case through `markNextEpisodeWatched` as well, so the card and the tick cannot disagree.

**Files:**
- Test: `src/lib/releases/next-episode.dbtest.ts`
- Create: `src/lib/releases/next-episode.ts`

**Interfaces:**
- Consumes: `episodeReleases` and `episodeWatchStatus`, which exist.
- Produces, from `@/lib/releases/next-episode`:
  - `type NextEpisode = { season: number; episode: number } | "notOut" | "unknown"`
  - `getNextEpisodes(userId: string, showIds: number[], today: string): Promise<Map<number, NextEpisode>>`

- [ ] **Step 1: Write the failing tests**

Create `src/lib/releases/next-episode.dbtest.ts`:

````ts
import { beforeEach, describe, expect, it, vi } from "vitest";

import { markNextEpisodeWatched } from "@/lib/episodes/service";
import { tmdbClient } from "@/lib/tmdb/client";
import {
  addEpisode,
  addUser,
  emptyDatabase,
  follow,
  tick,
} from "@/test/db/fixtures";
import { tmdbError } from "@/test/tmdb-error";

import { getNextEpisodes } from "./next-episode";

vi.mock("@/lib/tmdb/client", async (original) => ({
  ...(await original<typeof import("@/lib/tmdb/client")>()),
  tmdbClient: {
    getTVShowDetails: vi.fn(),
    getTVSeasonDetails: vi.fn(),
    getTVEpisodeDetails: vi.fn(),
  },
}));

const SHOW = 1;
const TODAY = "2027-01-10";
const PAST = "2027-01-03";
const FUTURE = "2027-01-17";

type Episode = [season: number, episode: number, airDate: string | null];

/** Has TMDB list `episodes`, and nothing else. */
function onTmdb(episodes: Episode[]) {
  const ofSeason = (season: number) =>
    episodes
      .filter(([s]) => s === season)
      .map(([, episode_number, air_date]) => ({ episode_number, air_date }));

  vi.mocked(tmdbClient.getTVShowDetails).mockResolvedValue({
    id: SHOW,
    name: "Show",
    status: "Returning Series",
    seasons: [...new Set(episodes.map(([season]) => season))].map((season) => ({
      season_number: season,
      episode_count: ofSeason(season).length,
    })),
  } as any);
  vi.mocked(tmdbClient.getTVSeasonDetails).mockImplementation(
    async (_, season) => ({ episodes: ofSeason(season) }) as any,
  );
  vi.mocked(tmdbClient.getTVEpisodeDetails).mockImplementation(
    async (_, season, episode) => {
      const found = ofSeason(season).find((e) => e.episode_number === episode);
      if (!found) throw tmdbError(404);
      return { ...found, name: "Episode" } as any;
    },
  );
}

// `stored` is what the release job kept, when that is not all of it.
const cases: {
  name: string;
  episodes: Episode[];
  stored?: Episode[];
  ticked: [season: number, episode: number][];
  next: string;
}[] = [
  {
    name: "nothing ticked",
    episodes: [
      [1, 1, PAST],
      [1, 2, PAST],
    ],
    ticked: [],
    next: "S1E1",
  },
  {
    name: "nothing ticked and not out",
    episodes: [[1, 1, FUTURE]],
    ticked: [],
    next: "notOut",
  },
  {
    name: "mid-season",
    episodes: [
      [2, 1, PAST],
      [2, 2, TODAY],
    ],
    ticked: [[2, 1]],
    next: "S2E2",
  },
  {
    name: "a skipped episode behind the latest ticked",
    episodes: [
      [2, 1, PAST],
      [2, 2, PAST],
      [2, 3, FUTURE],
    ],
    ticked: [[2, 2]],
    next: "notOut",
  },
  {
    name: "a gap in the numbering",
    episodes: [
      [2, 1, PAST],
      [2, 3, PAST],
    ],
    ticked: [[2, 1]],
    next: "S2E3",
  },
  {
    name: "the end of a season, with the next out",
    episodes: [
      [2, 1, PAST],
      [3, 1, PAST],
    ],
    ticked: [[2, 1]],
    next: "S3E1",
  },
  {
    name: "the end of the last season",
    episodes: [[2, 1, PAST]],
    ticked: [[2, 1]],
    next: "notOut",
  },
  {
    name: "a next episode with no date",
    episodes: [
      [2, 1, PAST],
      [2, 2, null],
    ],
    ticked: [[2, 1]],
    next: "notOut",
  },
  {
    name: "a season that is not stored",
    episodes: [
      [1, 1, PAST],
      [1, 2, PAST],
      [9, 1, PAST],
    ],
    stored: [[9, 1, PAST]],
    ticked: [[1, 1]],
    next: "unknown",
  },
];

describe("getNextEpisodes", () => {
  let userId: string;

  beforeEach(async () => {
    await emptyDatabase();
    vi.useFakeTimers({ now: new Date(`${TODAY}T12:00:00Z`), toFake: ["Date"] });
    userId = await addUser();
    await follow(userId, SHOW, "tv", "watching");
    return () => vi.useRealTimers();
  });

  it.each(cases)("$name", async ({ episodes, stored, ticked, next }) => {
    onTmdb(episodes);
    for (const episode of stored ?? episodes)
      await addEpisode(SHOW, ...episode);
    for (const episode of ticked) await tick(userId, SHOW, ...episode);

    const found = (await getNextEpisodes(userId, [SHOW], TODAY)).get(SHOW)!;
    expect(
      typeof found === "string" ? found : `S${found.season}E${found.episode}`,
    ).toBe(next);

    // The tick has to agree with the card it is on.
    const marked = await markNextEpisodeWatched(userId, SHOW);
    if (found === "notOut") expect(typeof marked).toBe("string");
    else if (found === "unknown") expect(marked).toHaveProperty("episode");
    else
      expect(marked).toMatchObject({
        episodeDetails: {
          seasonNumber: found.season,
          episodeNumber: found.episode,
        },
      });
  });
});
````

- [ ] **Step 2: Run them and watch them fail**

Run: `pnpm test:db src/lib/releases/next-episode`
Expected: FAIL. `./next-episode` does not exist.

- [ ] **Step 3: Write the code**

Create `src/lib/releases/next-episode.ts`:

````ts
import { and, desc, eq, inArray } from "drizzle-orm";

import { db, episodeReleases, episodeWatchStatus } from "@/lib/db";

export interface EpisodeNumber {
  season: number;
  episode: number;
}

export interface StoredEpisode extends EpisodeNumber {
  airDate: string | null;
}

/** "unknown" when the episode's season is too old to be stored. */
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
    if (opening && !isOut(opening)) return "notOut";
    return { season: 1, episode: 1 };
  }

  const season = stored.filter((e) => e.season === latestTicked.season);
  if (season.length === 0) return "unknown";

  const [following] = season
    .filter((e) => e.episode > latestTicked.episode)
    .sort((a, b) => a.episode - b.episode);
  const next = following ?? first(latestTicked.season + 1);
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

  const episodes = Map.groupBy(stored, (episode) => episode.tmdbId);
  const latest = new Map(ticked.map((episode) => [episode.tmdbId, episode]));
  return new Map(
    showIds.map((id) => [
      id,
      nextEpisode(episodes.get(id) ?? [], latest.get(id) ?? null, today),
    ]),
  );
}
````

- [ ] **Step 4: Run the tests again**

Run the same command. Expected: PASS. Then `pnpm typecheck` and `pnpm lint:ci`. Expected: no errors.

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "feat: work out a show's next episode from stored dates" -m "Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"
```

---

### Task 5: The card's strip and tick

Optional extras on `ContentCard`. Every other use of the card stays as it is.

**Files:**
- Modify: `src/components/content/ContentCard.test.tsx`
- Modify: `src/components/content/ContentCard.tsx`

**Interfaces:**
- Consumes: nothing.
- Produces, from `@/components/content/ContentCard`:
  - `interface CardStrip { tone: "red" | "green" | "white" | "dark"; icon: LucideIcon; text: string }`
  - Props `strip?: CardStrip`, `tick?: { label: string; done: boolean }`, `onQuickCompleted?: () => void`, `onDetailsClosed?: () => void`
  - A card with a `tick` needs a positioned parent

- [ ] **Step 1: Write the failing tests**

Change `src/components/content/ContentCard.test.tsx`:

````diff
diff --git a/src/components/content/ContentCard.test.tsx b/src/components/content/ContentCard.test.tsx
index 2a7255b..f3d9146 100644
--- a/src/components/content/ContentCard.test.tsx
+++ b/src/components/content/ContentCard.test.tsx
@@ -1,6 +1,7 @@
 import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
 import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
 import userEvent from "@testing-library/user-event";
+import { Star } from "lucide-react";
 import type { Mock } from "vitest";
 import { afterEach,beforeEach, describe, expect, it, vi } from "vitest";
 
@@ -455,4 +456,86 @@ describe("ContentCard", () => {
     expect(screen.getByRole("tab", { name: /Overview/i })).toBeInTheDocument();
     expect(setTimeoutSpy.mock.calls.some(([, delay]) => delay === 300)).toBe(false);
   });
+
+  describe("with a strip and a tick", () => {
+    const show = { ...unreleased, contentType: "tv", title: "Silo" } as const;
+    const strip = { tone: "red", icon: Star, text: "Today · S3E6" } as const;
+    const tick = { label: "Mark S3E6 of Silo watched", done: false };
+
+    it("reads the strip out with the title", () => {
+      renderWithQuery(<ContentCard content={show} strip={strip} />);
+      expect(screen.getByText("Today · S3E6")).toBeInTheDocument();
+      expect(
+        screen.getByRole("button", { name: "Silo, TV show, Today · S3E6" }),
+      ).toBeInTheDocument();
+    });
+
+    it("marks the next episode watched, then reports it when the message goes", async () => {
+      const onQuickCompleted = vi.fn();
+      renderWithQuery(
+        <ContentCard
+          content={show}
+          tick={tick}
+          onQuickCompleted={onQuickCompleted}
+        />,
+      );
+      const card = screen.getByRole("button", { name: /^Silo/ });
+      const button = screen.getByRole("button", { name: tick.label });
+      expect(card).not.toContainElement(button);
+
+      button.focus();
+      await userEvent.keyboard("{Enter}");
+
+      expect(
+        await screen.findByText("S1E1: Pilot marked as watched!"),
+      ).toBeInTheDocument();
+      expect(card).toHaveFocus();
+      expect(onQuickCompleted).not.toHaveBeenCalled();
+      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
+      await waitFor(() => expect(onQuickCompleted).toHaveBeenCalledTimes(1), {
+        timeout: 3500,
+      });
+    });
+
+    it("shows why a tick failed and offers it again", async () => {
+      fetchMock.mockResolvedValue({
+        ok: false,
+        status: 400,
+        json: async () => ({ error: "Not aired yet", code: "notAired" }),
+      } as Response);
+      const onQuickCompleted = vi.fn();
+      renderWithQuery(
+        <ContentCard
+          content={show}
+          tick={tick}
+          onQuickCompleted={onQuickCompleted}
+        />,
+      );
+      const button = screen.getByRole("button", { name: tick.label });
+      await userEvent.click(button);
+
+      expect(await screen.findByText("Not aired yet")).toBeInTheDocument();
+      await waitFor(() => expect(button).toBeEnabled(), { timeout: 4500 });
+      expect(onQuickCompleted).not.toHaveBeenCalled();
+    });
+
+    it("has no button once watched", () => {
+      renderWithQuery(
+        <ContentCard content={show} tick={{ ...tick, done: true }} />,
+      );
+      expect(screen.getAllByRole("button")).toHaveLength(1);
+    });
+
+    it("says when its dialog has closed", async () => {
+      const onDetailsClosed = vi.fn();
+      renderWithQuery(
+        <ContentCard content={show} onDetailsClosed={onDetailsClosed} />,
+      );
+      await userEvent.click(screen.getByRole("button", { name: /^Silo/ }));
+      await userEvent.click(
+        await screen.findByRole("button", { name: /close/i }),
+      );
+      expect(onDetailsClosed).toHaveBeenCalledTimes(1);
+    });
+  });
 });
````

- [ ] **Step 2: Run them and watch them fail**

Run: `pnpm vitest run src/components/content/ContentCard.test.tsx`
Expected: FAIL. The new tests find no strip and no tick.

- [ ] **Step 3: Write the code**

Change `src/components/content/ContentCard.tsx`:

````diff
diff --git a/src/components/content/ContentCard.tsx b/src/components/content/ContentCard.tsx
index 78c0a78..4148d67 100644
--- a/src/components/content/ContentCard.tsx
+++ b/src/components/content/ContentCard.tsx
@@ -1,7 +1,7 @@
 "use client";
 
 import { useMutation } from "@tanstack/react-query";
-import { Play, Star } from "lucide-react";
+import { Check, type LucideIcon, Play, Star } from "lucide-react";
 import { forwardRef, useEffect, useRef, useState } from "react";
 import { mergeProps, useLongPress, usePress } from "react-aria";
 
@@ -16,6 +16,22 @@ import { ContentDetailsModal } from "./ContentDetailsModal";
 import { PosterImage } from "./PosterImage";
 import { StatusBadge } from "./StatusBadge";
 
+const STRIP_TONES = {
+  red: "bg-red-600 text-white",
+  green: "bg-green-700 text-white",
+  white: "bg-gray-100 text-gray-900",
+  dark: "bg-gray-950 text-gray-200",
+} as const;
+
+const TICK =
+  "absolute top-2 right-2 flex h-9 w-9 items-center justify-center rounded-full border text-white";
+
+export interface CardStrip {
+  tone: keyof typeof STRIP_TONES;
+  icon: LucideIcon;
+  text: string;
+}
+
 export interface ContentCardProps extends Omit<
   React.HTMLAttributes<HTMLDivElement>,
   "content"
@@ -31,6 +47,16 @@ export interface ContentCardProps extends Omit<
   showWatchStatus?: boolean;
   /** For signed-out visitors: opens the details, but shows and changes no status. */
   readOnly?: boolean;
+  /** A line across the foot of the poster saying why the title is here. */
+  strip?: CardStrip;
+  /**
+   * A tick at the top right that marks the next episode watched, or shows that
+   * it is. Give the card a positioned parent, because the tick sits beside it.
+   */
+  tick?: { label: string; done: boolean };
+  /** Marked watched from the card. Runs once the message has gone. */
+  onQuickCompleted?: () => void;
+  onDetailsClosed?: () => void;
 }
 
 const ContentCard = forwardRef<HTMLDivElement, ContentCardProps>(
@@ -45,6 +71,10 @@ const ContentCard = forwardRef<HTMLDivElement, ContentCardProps>(
       readOnly = false,
       className,
       onListInclusionChanged,
+      strip,
+      tick,
+      onQuickCompleted,
+      onDetailsClosed,
       ...props
     },
     ref,
@@ -96,7 +126,7 @@ const ContentCard = forwardRef<HTMLDivElement, ContentCardProps>(
     // unmounted while the overlay is up - navigating away, or a list re-render
     // after the status change it just made - would otherwise set state on a
     // component that is gone.
-    const dismissOverlayAfter = (delayMs: number) => {
+    const dismissOverlayAfter = (delayMs: number, onGone?: () => void) => {
       if (messageTimeoutRef.current) {
         clearTimeout(messageTimeoutRef.current);
       }
@@ -106,6 +136,7 @@ const ContentCard = forwardRef<HTMLDivElement, ContentCardProps>(
           setShowTickAnimation(false);
           setIsOverlayLeaving(false);
           setQuickCompleteMessage("");
+          onGone?.();
         }, 150);
       }, delayMs);
     };
@@ -121,7 +152,7 @@ const ContentCard = forwardRef<HTMLDivElement, ContentCardProps>(
         } else {
           await completeNextEpisodeMutation.mutateAsync();
         }
-        dismissOverlayAfter(2000);
+        dismissOverlayAfter(2000, onQuickCompleted);
       } catch (error) {
         console.error("Quick complete error:", error);
         setQuickCompleteMessage(
@@ -168,6 +199,7 @@ const ContentCard = forwardRef<HTMLDivElement, ContentCardProps>(
       if (isInclusionChanging) {
         onListInclusionChanged?.();
       }
+      onDetailsClosed?.();
     };
 
     const cardElement = () =>
@@ -186,7 +218,7 @@ const ContentCard = forwardRef<HTMLDivElement, ContentCardProps>(
           data-morph="card"
           aria-label={`${content.title}, ${
             content.contentType === "movie" ? "movie" : "TV show"
-          }`}
+          }${strip ? `, ${strip.text}` : ""}`}
           {...mergeProps(props, pressProps, longPressProps)}
         >
           <div className="relative aspect-2/3 overflow-hidden rounded-xl ring-1 ring-gray-800">
@@ -196,6 +228,7 @@ const ContentCard = forwardRef<HTMLDivElement, ContentCardProps>(
               className={cn(
                 "relative h-full w-full overflow-hidden rounded-xl bg-gray-700",
                 content.posterPath && !isPosterLoaded && "animate-pulse",
+                tick?.done && "opacity-60",
               )}
             >
               {content.posterPath && !isPosterLoaded && (
@@ -218,6 +251,18 @@ const ContentCard = forwardRef<HTMLDivElement, ContentCardProps>(
               )}
             </div>
 
+            {strip && (
+              <div
+                className={cn(
+                  "absolute inset-x-0 bottom-0 flex items-center gap-2 px-2.5 py-2 text-xs font-semibold",
+                  STRIP_TONES[strip.tone],
+                )}
+              >
+                <strip.icon className="h-3.5 w-3.5 flex-none" aria-hidden />
+                <span className="truncate">{strip.text}</span>
+              </div>
+            )}
+
             {/* Quick complete animation overlay */}
             {showTickAnimation && (
               <div
@@ -300,6 +345,31 @@ const ContentCard = forwardRef<HTMLDivElement, ContentCardProps>(
           </div>
         </div>
 
+        {/* Beside the card, not in it: a button cannot hold another. */}
+        {tick &&
+          (tick.done ? (
+            <span className={cn(TICK, "border-green-700 bg-green-700")}>
+              <Check className="h-5 w-5" aria-hidden />
+            </span>
+          ) : (
+            <button
+              type="button"
+              aria-label={tick.label}
+              disabled={isQuickCompleting || showTickAnimation}
+              onClick={() => {
+                // The tick is about to go, and focus would go with it.
+                cardElement()?.focus({ preventScroll: true });
+                void handleQuickComplete();
+              }}
+              className={cn(
+                TICK,
+                "border-white/70 bg-gray-950/80 transition-colors before:absolute before:-inset-1.5 hover:bg-green-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500 focus-visible:ring-offset-2 focus-visible:ring-offset-gray-950 disabled:opacity-0",
+              )}
+            >
+              <Check className="h-5 w-5" aria-hidden />
+            </button>
+          ))}
+
         <ContentDetailsModal
           content={content}
           isOpen={isModalOpen}
````

- [ ] **Step 4: Run the tests again**

Run the same command. Expected: PASS. Then `pnpm typecheck` and `pnpm lint:ci`. Expected: no errors.

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "feat: let a content card say why it is there and be ticked" -m "Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"
```

---

### Task 6: The For You API

Puts the grid together for one user, and lets the page start a calculation.

**Files:**
- Create: `src/app/api/for-you/recommendations/route.ts`
- Test: `src/app/api/for-you/route.test.ts`
- Create: `src/app/api/for-you/route.ts`
- Create: `src/lib/for-you/contract.ts`
- Test: `src/lib/for-you/service.dbtest.ts`
- Create: `src/lib/for-you/service.ts`
- Create: `src/lib/for-you/types.ts`
- Modify: `src/test/db/fixtures.ts`

**Interfaces:**
- Consumes: `titleKey` (Task 2), `isDue`, `updateRecommendations` and `userRecommendations` (Task 3), `getNextEpisodes` (Task 4).
- Produces:
  - `ForYouItem`, `ForYouResponse` and `UpdateRecommendationsResponse` from `@/lib/for-you/types`
  - Contracts `getForYou` (`GET /api/for-you`) and `updateRecommendations` (`POST /api/for-you/recommendations`) from `@/lib/for-you/contract`
  - Fixture `schedule(userId, tmdbId, dayOfWeek)`, and `tick` accepts `watchedAt`

- [ ] **Step 1: Write the failing tests**

Create `src/app/api/for-you/route.test.ts`:

````ts
// @vitest-environment node
import { NextRequest } from "next/server";
import { describe, expect, it, vi } from "vitest";

import { getForYou } from "@/lib/for-you/service";
import { updateRecommendations } from "@/lib/recommendations/for-user";

import { POST } from "./recommendations/route";
import { GET } from "./route";

const user = { id: "user-1", timezone: "UTC" };

vi.mock("@/lib/auth/webauthn", () => ({
  getCurrentUser: vi.fn(async (token?: string) =>
    token === "valid" ? user : null,
  ),
}));
vi.mock("@/lib/for-you/service", () => ({ getForYou: vi.fn() }));
vi.mock("@/lib/recommendations/for-user", () => ({
  updateRecommendations: vi.fn(),
}));

const request = (cookie = "") =>
  new NextRequest("http://localhost/api/for-you", { headers: { cookie } });

describe("GET /api/for-you", () => {
  it("returns the signed-in user's grid", async () => {
    vi.mocked(getForYou).mockResolvedValue({ items: [] } as any);

    const response = await GET(request("session=valid"));
    expect(await response.json()).toEqual({ items: [] });
    expect(getForYou).toHaveBeenCalledWith(user);
  });

  it("returns 401 without a session", async () => {
    expect((await GET(request())).status).toBe(401);
  });
});

describe("POST /api/for-you/recommendations", () => {
  it("says whether the user's recommendations were updated", async () => {
    vi.mocked(updateRecommendations).mockResolvedValue(true);

    const response = await POST(request("session=valid"));
    expect(await response.json()).toEqual({ updated: true });
    expect(updateRecommendations).toHaveBeenCalledWith("user-1");
  });

  it("returns 401 without a session", async () => {
    expect((await POST(request())).status).toBe(401);
  });
});
````

Create `src/lib/for-you/service.dbtest.ts`:

````ts
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { db, type StoredRecommendation, userRecommendations } from "@/lib/db";
import { ensureCached } from "@/lib/tmdb/cache-utils";
import {
  addEpisode,
  addTitle,
  addUser,
  emptyDatabase,
  follow,
  schedule,
  tick,
} from "@/test/db/fixtures";

import { getForYou } from "./service";
import type { ForYouItem } from "./types";

vi.mock("@/lib/tmdb/cache-utils", async (original) => ({
  ...(await original<typeof import("@/lib/tmdb/cache-utils")>()),
  ensureCached: vi.fn(),
}));

const SUNDAY = 0;
const MONDAY = 1;

/** Each item as one line, e.g. "Silo: today S3E6". */
const describeItem = (item: ForYouItem) => {
  const what = {
    today: () =>
      item.kind === "today" &&
      (item.watched
        ? "watched"
        : `today${item.episode ? ` S${item.episode.season}E${item.episode.episode}` : ""}`),
    newSeason: () => item.kind === "newSeason" && `season ${item.season}`,
    recommendation: () => item.kind === "recommendation" && `like ${item.like}`,
  }[item.kind]();
  return `${item.content.title}: ${what}`;
};

describe("getForYou", () => {
  let user: { id: string; timezone: string };

  beforeEach(async () => {
    await emptyDatabase();
    // A Sunday.
    vi.useFakeTimers({ now: new Date("2027-01-10T12:00:00Z"), toFake: ["Date"] });
    user = { id: await addUser(), timezone: "UTC" };
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const lines = async (viewer = user) =>
    (await getForYou(viewer)).items.map(describeItem);

  async function scheduled(
    tmdbId: number,
    title: string,
    status: Parameters<typeof follow>[3] = "watching",
    day = SUNDAY,
  ) {
    await addTitle(tmdbId, "tv", title);
    await follow(user.id, tmdbId, "tv", status);
    await schedule(user.id, tmdbId, day);
  }

  async function recommendations(
    items: StoredRecommendation[],
    computedAt: Date | null = new Date("2027-01-10T11:00:00Z"),
  ) {
    await db.insert(userRecommendations).values({
      userId: user.id,
      items,
      sourceCount: 50,
      computedAt,
      claimedAt: new Date("2027-01-10T11:00:00Z"),
    });
  }

  it("orders today's shows, new seasons, then recommendations", async () => {
    await scheduled(1, "Silo");
    await addEpisode(1, 3, 5, "2027-01-03");
    await addEpisode(1, 3, 6, "2027-01-10");
    await tick(user.id, 1, 3, 5);
    await scheduled(2, "Bluey");
    await tick(user.id, 2, 1, 1, true, new Date("2027-01-10T08:00:00Z"));
    await scheduled(3, "Taskmaster", "planning");
    await addTitle(4, "tv", "Severance");
    await follow(user.id, 4, "tv", "watching");
    await addEpisode(4, 3, 1, "2027-01-08");
    await addTitle(5, "tv", "Dark");
    await addTitle(5, "movie", "Arrival");
    await recommendations([
      { tmdbId: 5, contentType: "tv", like: { tmdbId: 4, contentType: "tv" } },
      { tmdbId: 5, contentType: "movie", like: null },
    ]);

    expect(await lines()).toEqual([
      "Silo: today S3E6",
      "Taskmaster: today S1E1",
      "Bluey: watched",
      "Severance: season 3",
      "Dark: like Severance",
      "Arrival: like null",
    ]);
  });

  it("shows only shows for this weekday that are being followed", async () => {
    await scheduled(1, "Paused", "paused");
    await scheduled(2, "Monday's", "watching", MONDAY);
    await scheduled(3, "Not out");
    await addEpisode(3, 1, 1, "2027-01-17");
    await scheduled(4, "Older season");
    await tick(user.id, 4, 2, 3);

    expect(await lines()).toEqual(["Older season: today"]);
  });

  it("takes the day from the user's time zone", async () => {
    await scheduled(1, "Sunday's");
    await scheduled(2, "Monday's", "watching", MONDAY);
    await tick(user.id, 2, 1, 1, true, new Date("2027-01-10T11:00:00Z"));

    // Midday on Sunday in UTC is Monday in Kiritimati. The tick was after
    // midnight there, and still on Sunday in Honolulu.
    const ahead = { ...user, timezone: "Pacific/Kiritimati" };
    const behind = { ...user, timezone: "Pacific/Honolulu" };
    expect((await getForYou(ahead)).today).toBe("2027-01-11");
    expect(await lines(ahead)).toEqual(["Monday's: watched"]);
    expect(await lines(behind)).toEqual(["Sunday's: today S1E1"]);
  });

  it("counts a season as new for 30 days, until some of it is ticked", async () => {
    const show = async (
      id: number,
      title: string,
      airDate: string,
      status: Parameters<typeof follow>[3] = "watching",
      season = 2,
    ) => {
      await addTitle(id, "tv", title);
      await follow(user.id, id, "tv", status);
      await addEpisode(id, season, 1, airDate);
    };
    await show(1, "Today", "2027-01-10");
    await show(2, "30 days ago", "2026-12-11");
    await show(3, "31 days ago", "2026-12-10");
    await show(4, "Tomorrow", "2027-01-11");
    await show(5, "Paused", "2027-01-09", "paused");
    await show(6, "First season", "2027-01-09", "watching", 1);
    await show(7, "Started", "2027-01-09");
    await tick(user.id, 7, 2, 1);
    await show(8, "Two at once", "2027-01-05");
    await addEpisode(8, 3, 1, "2027-01-06");

    expect(await lines()).toEqual([
      "Today: season 2",
      "Two at once: season 3",
      "30 days ago: season 2",
    ]);
  });

  it("fills up to twelve, without what the user now tracks", async () => {
    await scheduled(1, "Scheduled");
    const items = Array.from({ length: 14 }, (_, i) => ({
      tmdbId: 100 + i,
      contentType: "tv" as const,
      like: null,
    }));
    for (const { tmdbId } of items) await addTitle(tmdbId, "tv", `${tmdbId}`);
    await follow(user.id, 100, "tv", "dropped");
    await recommendations(items);

    const shown = await lines();
    expect(shown).toHaveLength(12);
    expect(shown[1]).toBe("101: like null");
  });

  it("does not say a remake is like its original by the same name", async () => {
    await addTitle(1, "movie", "Dune");
    await follow(user.id, 1, "movie", "completed");
    await addTitle(2, "movie", "Dune");
    await recommendations([
      {
        tmdbId: 2,
        contentType: "movie",
        like: { tmdbId: 1, contentType: "movie" },
      },
    ]);
    expect(await lines()).toEqual(["Dune: like null"]);
  });

  it("never cuts today's shows", async () => {
    for (let id = 1; id <= 13; id++) await scheduled(id, `Show ${id}`);
    await addTitle(50, "tv", "Suggested");
    await recommendations([{ tmdbId: 50, contentType: "tv", like: null }]);
    expect(await lines()).toHaveLength(13);
  });

  it("leaves out a title whose details cannot be fetched", async () => {
    vi.mocked(ensureCached).mockRejectedValue(new Error("TMDB 500"));
    await scheduled(1, "Known");
    await follow(user.id, 2, "tv", "watching");
    await schedule(user.id, 2, SUNDAY);

    expect(await lines()).toEqual(["Known: today S1E1"]);
    expect(ensureCached).toHaveBeenCalledExactlyOnceWith(2, "tv");
  });

  it("says whether recommendations need working out", async () => {
    const state = async () => {
      const { tracksAnything, recommendations: set } = await getForYou(user);
      return [tracksAnything, set];
    };
    expect(await state()).toEqual([false, "ready"]);

    await addTitle(1, "tv", "Dropped");
    await follow(user.id, 1, "tv", "dropped");
    expect(await state()).toEqual([false, "ready"]);

    await addTitle(2, "movie", "Dune");
    await follow(user.id, 2, "movie", "planning");
    expect(await state()).toEqual([true, "missing"]);

    await recommendations([], new Date("2027-01-10T11:00:00Z"));
    expect(await state()).toEqual([true, "ready"]);

    vi.setSystemTime(new Date("2027-01-17T11:00:00Z"));
    expect(await state()).toEqual([true, "due"]);
  });
});
````

Change `src/test/db/fixtures.ts`:

````diff
diff --git a/src/test/db/fixtures.ts b/src/test/db/fixtures.ts
index 3699657..60eb8cf 100644
--- a/src/test/db/fixtures.ts
+++ b/src/test/db/fixtures.ts
@@ -8,6 +8,7 @@ import {
   type NewEpisodeRelease,
   type NewTitleRelease,
   type NewUser,
+  showSchedules,
   titleReleases,
   tmdbCache,
   userContentStatus,
@@ -82,8 +83,23 @@ export async function tick(
   seasonNumber: number,
   episodeNumber: number,
   watched = true,
+  watchedAt: Date | null = null,
 ): Promise<void> {
-  await db
-    .insert(episodeWatchStatus)
-    .values({ userId, tmdbId, seasonNumber, episodeNumber, watched });
+  await db.insert(episodeWatchStatus).values({
+    userId,
+    tmdbId,
+    seasonNumber,
+    episodeNumber,
+    watched,
+    watchedAt,
+  });
+}
+
+/** `dayOfWeek` counts from Sunday as 0. */
+export async function schedule(
+  userId: string,
+  tmdbId: number,
+  dayOfWeek: number,
+): Promise<void> {
+  await db.insert(showSchedules).values({ userId, tmdbId, dayOfWeek });
 }
````

- [ ] **Step 2: Run them and watch them fail**

Run: `pnpm vitest run src/app/api/for-you & pnpm test:db src/lib/for-you & wait`
Expected: FAIL. The service and routes do not exist.

- [ ] **Step 3: Write the code**

Create `src/app/api/for-you/recommendations/route.ts`:

````ts
import { authedRoute } from "@/lib/api/route";
import * as forYouApi from "@/lib/for-you/contract";
import { updateRecommendations } from "@/lib/recommendations/for-user";

export const maxDuration = 60;

// POST /api/for-you/recommendations - Recalculates the user's recommendations
// if they are due. Answers when it has finished, which takes several seconds.
export const POST = authedRoute(
  forYouApi.updateRecommendations,
  {},
  async ({ user }) => ({ updated: await updateRecommendations(user.id) }),
);
````

Create `src/app/api/for-you/route.ts`:

````ts
import { authedRoute } from "@/lib/api/route";
import * as forYouApi from "@/lib/for-you/contract";
import { getForYou } from "@/lib/for-you/service";

// GET /api/for-you - What the user could watch now
export const GET = authedRoute(forYouApi.getForYou, {}, ({ user }) =>
  getForYou(user),
);
````

Create `src/lib/for-you/contract.ts`:

````ts
import { defineContract, type } from "../api/contract";
import type { ForYouResponse, UpdateRecommendationsResponse } from "./types";

export const getForYou = defineContract({
  method: "GET",
  path: "/api/for-you",
  label: "Get For You",
  response: type<ForYouResponse>(),
});

export const updateRecommendations = defineContract({
  method: "POST",
  path: "/api/for-you/recommendations",
  label: "Update recommendations",
  response: type<UpdateRecommendationsResponse>(),
});
````

Create `src/lib/for-you/service.ts`:

````ts
import { and, eq, inArray, or, sql } from "drizzle-orm";

import {
  ContentType,
  type ContentTypeEnum,
  db,
  episodeWatchStatus,
  showSchedules,
  tmdbCache,
  type User,
  userContentStatus,
  userRecommendations,
  WatchStatus,
  type WatchStatusEnum,
} from "@/lib/db";
import { type TitleKey, titleKey } from "@/lib/recommendations/engine";
import { isDue } from "@/lib/recommendations/for-user";
import { getNextEpisodes } from "@/lib/releases/next-episode";
import { getTimezoneDateKey, resolveTimeZone } from "@/lib/time";
import {
  cacheColumns,
  ensureCached,
  mapToContent,
} from "@/lib/tmdb/cache-utils";

import type { TMDBContent } from "../content-status/types";
import type { ForYouItem, ForYouResponse } from "./types";

/** Recommendations fill the grid up to this. Nothing else is limited. */
const GRID_SIZE = 12;
const NEW_SEASON_DAYS = 30;

const showKey = (tmdbId: number) =>
  titleKey({ tmdbId, contentType: ContentType.TV });

interface TodaysShow {
  tmdbId: number;
  watchedToday: boolean;
}

/** Shows scheduled for this weekday that the user is still following. */
function loadTodaysShows(
  userId: string,
  today: string,
  timeZone: string,
): Promise<TodaysShow[]> {
  return db
    .select({
      tmdbId: showSchedules.tmdbId,
      watchedToday: sql<boolean>`exists (
        select 1 from ${episodeWatchStatus} w
        where w.user_id = ${userId}
          and w.tmdb_id = ${showSchedules.tmdbId}
          and w.watched
          and (w.watched_at at time zone ${timeZone})::date = ${today}::date
      )`,
    })
    .from(showSchedules)
    .innerJoin(
      userContentStatus,
      and(
        eq(userContentStatus.userId, showSchedules.userId),
        eq(userContentStatus.tmdbId, showSchedules.tmdbId),
        eq(userContentStatus.contentType, ContentType.TV),
        inArray(userContentStatus.status, [
          WatchStatus.WATCHING,
          WatchStatus.PLANNING,
        ]),
      ),
    )
    .where(
      and(
        eq(showSchedules.userId, userId),
        // Both count from Sunday as 0.
        sql`${showSchedules.dayOfWeek} = extract(dow from ${today}::date)`,
      ),
    );
}

/**
 * The newest season of each show being watched, if it started in the last
 * month and none of it is ticked. Latest start first.
 */
function loadNewSeasons(userId: string, today: string) {
  return db.execute<{ tmdb_id: number; season: number }>(sql`
    select tmdb_id, season from (
      select distinct on (e.tmdb_id)
        e.tmdb_id, e.season_number as season, min(e.air_date) as starts
      from episode_releases e
      join user_content_status s
        on s.tmdb_id = e.tmdb_id
        and s.user_id = ${userId}
        and s.content_type = ${ContentType.TV}
        and s.status = ${WatchStatus.WATCHING}
      where e.season_number >= 2
      group by e.tmdb_id, e.season_number
      having min(e.air_date)
        between ${today}::date - ${NEW_SEASON_DAYS}::int and ${today}::date
      order by e.tmdb_id, e.season_number desc
    ) n
    where not exists (
      select 1 from episode_watch_status w
      where w.user_id = ${userId}
        and w.tmdb_id = n.tmdb_id
        and w.season_number = n.season
        and w.watched
    )
    order by starts desc, tmdb_id
  `);
}

async function readCache(titles: TitleKey[]) {
  const ids = (type: ContentTypeEnum) =>
    titles.filter((t) => t.contentType === type).map((t) => t.tmdbId);
  const ofType = (type: ContentTypeEnum) =>
    and(eq(tmdbCache.contentType, type), inArray(tmdbCache.tmdbId, ids(type)));

  const rows = await db
    .select(cacheColumns)
    .from(tmdbCache)
    .where(or(ofType(ContentType.MOVIE), ofType(ContentType.TV)));
  return new Map(rows.map((row) => [titleKey(row), mapToContent(row)]));
}

/** Details as stored, fetching only what has never been. A failure is left out. */
async function loadContent(
  titles: TitleKey[],
): Promise<Map<string, TMDBContent>> {
  const cached = await readCache(titles);
  const missing = titles.filter((title) => !cached.has(titleKey(title)));
  if (missing.length === 0) return cached;

  await Promise.allSettled(
    missing.map((title) => ensureCached(title.tmdbId, title.contentType)),
  );
  return new Map([...cached, ...(await readCache(missing))]);
}

export async function getForYou(
  user: Pick<User, "id" | "timezone">,
): Promise<ForYouResponse> {
  const today = getTimezoneDateKey(new Date(), user.timezone);
  const [statuses, todaysShows, newSeasons, [set]] = await Promise.all([
    db
      .select({
        tmdbId: userContentStatus.tmdbId,
        contentType: userContentStatus.contentType,
        status: userContentStatus.status,
        updatedAt: userContentStatus.updatedAt,
      })
      .from(userContentStatus)
      .where(eq(userContentStatus.userId, user.id)),
    loadTodaysShows(user.id, today, resolveTimeZone(user.timezone)),
    loadNewSeasons(user.id, today),
    db
      .select()
      .from(userRecommendations)
      .where(eq(userRecommendations.userId, user.id)),
  ]);
  const tracked = new Map(statuses.map((row) => [titleKey(row), row]));

  const nextEpisodes = await getNextEpisodes(
    user.id,
    todaysShows.filter((s) => !s.watchedToday).map((s) => s.tmdbId),
    today,
  );
  const shownToday = todaysShows.filter(
    (show) => show.watchedToday || nextEpisodes.get(show.tmdbId) !== "notOut",
  );
  const todaysIds = new Set(shownToday.map((show) => show.tmdbId));
  const seasons = newSeasons.filter((row) => !todaysIds.has(row.tmdb_id));
  const suggestions = (set?.items ?? []).filter(
    (item) => !tracked.has(titleKey(item)),
  );

  const content = await loadContent([
    ...[...todaysIds, ...seasons.map((row) => row.tmdb_id)].map((tmdbId) => ({
      tmdbId,
      contentType: ContentType.TV,
    })),
    ...suggestions,
    ...suggestions.flatMap(({ like }) => like ?? []),
  ]);
  const contentOf = (key: string): TMDBContent[] => {
    const details = content.get(key);
    if (!details) return [];
    const row = tracked.get(key);
    return [
      {
        ...details,
        watchStatus: (row?.status as WatchStatusEnum) ?? null,
        statusUpdatedAt: row?.updatedAt.toISOString() ?? null,
      },
    ];
  };

  const todaysItems = shownToday
    .flatMap(({ tmdbId, watchedToday }): (ForYouItem & { kind: "today" })[] => {
      const next = nextEpisodes.get(tmdbId);
      return contentOf(showKey(tmdbId)).map((details) => ({
        kind: "today",
        content: details,
        episode: typeof next === "object" ? next : null,
        watched: watchedToday,
      }));
    })
    .sort(
      (a, b) =>
        Number(a.watched) - Number(b.watched) ||
        a.content.title.localeCompare(b.content.title),
    );
  const seasonItems = seasons.flatMap((row): ForYouItem[] =>
    contentOf(showKey(row.tmdb_id)).map((details) => ({
      kind: "newSeason",
      content: details,
      season: row.season,
    })),
  );
  const suggestedItems = suggestions.flatMap((item): ForYouItem[] =>
    contentOf(titleKey(item)).map((details) => {
      const like = item.like && content.get(titleKey(item.like))?.title;
      return {
        kind: "recommendation",
        content: details,
        // A remake can share its name, and "Dune, like Dune" says nothing.
        like: like && like !== details.title ? like : null,
      };
    }),
  );

  const followed = [...todaysItems, ...seasonItems];
  const tracksAnything = statuses.some(
    (row) => row.status !== WatchStatus.DROPPED,
  );
  const due = tracksAnything && isDue(set, statuses);

  return {
    today,
    items: [
      ...followed,
      ...suggestedItems.slice(0, Math.max(0, GRID_SIZE - followed.length)),
    ],
    tracksAnything,
    recommendations: !due ? "ready" : set?.computedAt ? "due" : "missing",
  };
}
````

Create `src/lib/for-you/types.ts`:

````ts
import type { TMDBContent } from "../content-status/types";

export type ForYouItem = { content: TMDBContent } & (
  | {
      kind: "today";
      /** What the tick marks. Null when it is not known, or already watched. */
      episode: { season: number; episode: number } | null;
      watched: boolean;
    }
  | { kind: "newSeason"; season: number }
  | {
      kind: "recommendation";
      /** The name of the user's title it is like. */
      like: string | null;
    }
);

export interface ForYouResponse {
  /** YYYY-MM-DD in the user's time zone. */
  today: string;
  /** In display order. */
  items: ForYouItem[];
  /** False until some title has a status other than Dropped. */
  tracksAnything: boolean;
  /** "missing" is due with no set yet. */
  recommendations: "ready" | "due" | "missing";
}

export interface UpdateRecommendationsResponse {
  updated: boolean;
}
````

- [ ] **Step 4: Run the tests again**

Run the same command. Expected: PASS. Then `pnpm typecheck` and `pnpm lint:ci`. Expected: no errors.

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "feat: add the For You API" -m "Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"
```

---

### Task 7: The homepage

The For You section. The large cards go, and with them `upcoming` in the activity API and `releases/progress.ts`, which nothing else uses.

**Files:**
- Modify: `src/app/(authenticated)/(shell)/dashboard/page.test.tsx`
- Modify: `src/app/(authenticated)/(shell)/dashboard/page.tsx`
- Modify: `src/app/api/activity/route.test.ts`
- Modify: `src/app/api/activity/route.ts`
- Modify: `src/components/activity/ActivityFeed.test.tsx`
- Modify: `src/components/activity/ActivityFeed.tsx`
- Delete: `src/components/activity/UpcomingActivityCard.test.tsx`
- Delete: `src/components/activity/UpcomingActivityCard.tsx`
- Test: `src/components/for-you/ForYou.test.tsx`
- Create: `src/components/for-you/ForYou.tsx`
- Create: `src/components/for-you/ForYouCard.tsx`
- Test: `src/components/for-you/ForYouGrid.test.tsx`
- Create: `src/components/for-you/ForYouGrid.tsx`
- Modify: `src/lib/activity/service.test.ts`
- Modify: `src/lib/activity/service.ts`
- Modify: `src/lib/activity/types.ts`
- Delete: `src/lib/releases/progress.dbtest.ts`
- Delete: `src/lib/releases/progress.test.ts`
- Delete: `src/lib/releases/progress.ts`

**Interfaces:**
- Consumes: Task 5's card props and Task 6's contracts and types.
- Produces: `<ForYou />` from `@/components/for-you/ForYou`. `listActivityTimeline(userId, input)` no longer takes a time zone.

- [ ] **Step 1: Write the failing tests**

Change `src/app/(authenticated)/(shell)/dashboard/page.test.tsx`:

````diff
diff --git a/src/app/(authenticated)/(shell)/dashboard/page.test.tsx b/src/app/(authenticated)/(shell)/dashboard/page.test.tsx
index 11d7141..7405613 100644
--- a/src/app/(authenticated)/(shell)/dashboard/page.test.tsx
+++ b/src/app/(authenticated)/(shell)/dashboard/page.test.tsx
@@ -6,6 +6,7 @@ import DashboardPage from "./page";
 
 vi.mock("../../requireUser", () => ({ requireUser: vi.fn() }));
 vi.mock("@/components/content/TrendingStrip", () => ({ default: () => null }));
+vi.mock("@/components/for-you/ForYou", () => ({ ForYou: () => null }));
 vi.mock("@/components/activity/ActivityFeed", () => ({
   ActivityFeed: () => null,
 }));
````

Change `src/app/api/activity/route.test.ts`:

````diff
diff --git a/src/app/api/activity/route.test.ts b/src/app/api/activity/route.test.ts
index b322409..93e1f18 100644
--- a/src/app/api/activity/route.test.ts
+++ b/src/app/api/activity/route.test.ts
@@ -5,10 +5,7 @@ import { describe, expect, it, vi } from "vitest";
 const listActivityTimeline = vi.fn();
 
 vi.mock("@/lib/auth/webauthn", () => ({
-  getCurrentUser: vi.fn(async () => ({
-    id: "user-1",
-    timezone: "Australia/Brisbane",
-  })),
+  getCurrentUser: vi.fn(async () => ({ id: "user-1" })),
 }));
 
 vi.mock("@/lib/activity/service", () => ({
@@ -25,13 +22,12 @@ const get = (search = "") =>
   );
 
 describe("GET /api/activity", () => {
-  it("passes the user's timezone and the parsed query", async () => {
+  it("passes the user and the parsed query", async () => {
     listActivityTimeline.mockResolvedValue({ activities: [], hasMore: false });
     const response = await get("?limit=20&cursor=abc&type=list_created");
     expect(response.status).toBe(200);
     expect(listActivityTimeline).toHaveBeenCalledWith(
       "user-1",
-      "Australia/Brisbane",
       { limit: 20, cursor: "abc", type: "list_created" },
     );
   });
@@ -42,11 +38,9 @@ describe("GET /api/activity", () => {
       listActivityTimeline.mockResolvedValue({ activities: [], hasMore: false });
       const response = await get(search);
       expect(response.status).toBe(200);
-      expect(listActivityTimeline).toHaveBeenCalledWith(
-        "user-1",
-        "Australia/Brisbane",
-        { limit: 10 },
-      );
+      expect(listActivityTimeline).toHaveBeenCalledWith("user-1", {
+        limit: 10,
+      });
     },
   );
 
````

Change `src/components/activity/ActivityFeed.test.tsx`:

````diff
diff --git a/src/components/activity/ActivityFeed.test.tsx b/src/components/activity/ActivityFeed.test.tsx
index 57a5cd2..0f360ca 100644
--- a/src/components/activity/ActivityFeed.test.tsx
+++ b/src/components/activity/ActivityFeed.test.tsx
@@ -4,7 +4,6 @@ import {
   QueryClientProvider,
 } from "@tanstack/react-query";
 import { render, screen, waitFor } from "@testing-library/react";
-import userEvent from "@testing-library/user-event";
 import { act } from "react";
 import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
 
@@ -17,11 +16,6 @@ vi.mock("next/navigation", () => ({
   useRouter: () => ({ push: vi.fn() }),
 }));
 
-// Avoid heavy modal internals requiring AuthProvider by mocking
-vi.mock("../content/ContentDetailsModal", () => ({
-  ContentDetailsModal: () => null,
-}));
-
 // Simple render helper with React Query client
 function renderWithClient(ui: React.ReactElement) {
   const client = new QueryClient({
@@ -69,7 +63,7 @@ describe("ActivityFeed", () => {
     ).toBeInTheDocument();
   });
 
-  it("renders upcoming and activity sections on success", async () => {
+  it("renders the activity section on success", async () => {
     const response = {
       activities: [
         {
@@ -82,7 +76,6 @@ describe("ActivityFeed", () => {
           createdAt: new Date().toISOString(),
         },
       ],
-      upcoming: [{ tmdbId: 101, title: "The Show", posterPath: "/poster.jpg" }],
       hasMore: false,
     };
     // @ts-expect-error allow assigning to global
@@ -96,11 +89,10 @@ describe("ActivityFeed", () => {
     expect(await screen.findByText("Activity")).toBeInTheDocument();
     expect(screen.getByText("View All")).toBeInTheDocument();
 
-    // Upcoming card shows show name (wait for data render)
-    expect(await screen.findByText("The Show")).toBeInTheDocument();
-
     // Activity entry shows description from metadata
-    expect(screen.getByText(/created list "My List"/)).toBeInTheDocument();
+    expect(
+      await screen.findByText(/created list "My List"/),
+    ).toBeInTheDocument();
   });
 
   describe("resuming the installed app", () => {
@@ -134,7 +126,7 @@ describe("ActivityFeed", () => {
     it("shows a friend's new activity without navigating", async () => {
       const respondWith = (activities: unknown[]) => ({
         ok: true,
-        json: async () => ({ activities, upcoming: [], hasMore: false }),
+        json: async () => ({ activities, hasMore: false }),
       });
       const fetchMock = vi
         .fn()
@@ -168,7 +160,6 @@ describe("ActivityFeed", () => {
           ok: true,
           json: async () => ({
             activities: [listActivity],
-            upcoming: [],
             hasMore: false,
           }),
         })
@@ -207,7 +198,6 @@ describe("ActivityFeed", () => {
         ok: true,
         json: async () => ({
           activities: manyActivities,
-          upcoming: [],
           hasMore: false,
         }),
       }));
@@ -246,38 +236,15 @@ describe("ActivityFeed", () => {
     });
   });
 
-  it("shows empty state when no upcoming and no activities", async () => {
-    const response = { activities: [], upcoming: [], hasMore: false };
+  it("shows nothing at all without any activity", async () => {
     // @ts-expect-error allow assigning to global
     global.fetch = vi.fn(async () => ({
       ok: true,
-      json: async () => response,
+      json: async () => ({ activities: [], hasMore: false }),
     }));
-    renderWithClient(<ActivityFeed currentUsername="alice" />);
-    expect(
-      await screen.findByText(
-        /No recent activity\. Start watching content or managing your lists to see activity here\./,
-      ),
-    ).toBeInTheDocument();
-    // CTA links/buttons exist
-    expect(screen.getByText("Discover Content")).toBeInTheDocument();
-    expect(screen.getByText("Create List")).toBeInTheDocument();
-  });
-
-  it("opens create list modal from empty state CTA", async () => {
-    const response = { activities: [], upcoming: [], hasMore: false };
-    // @ts-expect-error allow assigning to global
-    global.fetch = vi.fn(async () => ({
-      ok: true,
-      json: async () => response,
-    }));
-    renderWithClient(<ActivityFeed currentUsername="alice" />);
-    expect(await screen.findByText(/No recent activity/)).toBeInTheDocument();
-    // Click Create List
-    const btn = screen.getByRole("button", { name: /Create List/i });
-    const user = userEvent.setup();
-    await user.click(btn);
-    // Modal title appears
-    expect(await screen.findByText(/Create New List/i)).toBeInTheDocument();
+    const { container } = renderWithClient(
+      <ActivityFeed currentUsername="alice" />,
+    );
+    await waitFor(() => expect(container).toBeEmptyDOMElement());
   });
 });
````

Create `src/components/for-you/ForYou.test.tsx`:

````tsx
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { ForYouItem, ForYouResponse } from "@/lib/for-you/types";

import { ForYou } from "./ForYou";

vi.mock("@/components/content/ContentDetailsModal", () => ({
  ContentDetailsModal: ({ isOpen, onClose }: any) =>
    isOpen ? <button onClick={onClose}>Close dialog</button> : null,
}));

const content = (tmdbId: number, title: string) =>
  ({
    tmdbId,
    contentType: "tv",
    title,
    posterPath: null,
    releaseDate: "2022-01-01T00:00:00.000Z",
    voteAverage: 8,
    watchStatus: null,
  }) as any;

const today = (
  tmdbId: number,
  title: string,
  over: Partial<Extract<ForYouItem, { kind: "today" }>> = {},
): ForYouItem => ({
  kind: "today",
  content: content(tmdbId, title),
  episode: { season: 3, episode: 6 },
  watched: false,
  ...over,
});
const suggestion = (
  tmdbId: number,
  title: string,
  like: string | null = null,
): ForYouItem => ({
  kind: "recommendation",
  content: content(tmdbId, title),
  like,
});

const response = (over: Partial<ForYouResponse> = {}): ForYouResponse => ({
  today: "2027-01-02",
  items: [],
  tracksAnything: true,
  recommendations: "ready",
  ...over,
});

const json = (body: unknown, ok = true) => ({
  ok,
  status: ok ? 200 : 500,
  json: async () => body,
});

describe("ForYou", () => {
  const getForYou = vi.fn();
  const calculate = vi.fn();
  const markNext = vi.fn();

  beforeEach(() => {
    calculate.mockResolvedValue(json({ updated: true }));
    markNext.mockResolvedValue(
      json({
        newStatus: null,
        episodeDetails: { seasonNumber: 3, episodeNumber: 6, name: "Barricades" },
      }),
    );
    vi.stubGlobal("fetch", (url: string) => {
      if (url === "/api/for-you") return getForYou();
      if (url === "/api/for-you/recommendations") return calculate();
      if (url === "/api/status/episodes/next") return markNext();
      throw new Error(`Unexpected request: ${url}`);
    });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetAllMocks();
  });

  function renderForYou(...answers: Partial<ForYouResponse>[]) {
    for (const answer of answers)
      getForYou.mockResolvedValueOnce(json(response(answer)));
    render(
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: 0 } } })}
      >
        <ForYou />
      </QueryClientProvider>,
    );
  }
  const cards = () =>
    screen
      .getAllByRole("button", { name: /, TV show/ })
      .map((card) => card.getAttribute("aria-label"));
  const placeholders = () => screen.queryAllByLabelText("Loading content");

  it("says why each title is there", async () => {
    renderForYou({
      items: [
        today(1, "Silo"),
        today(2, "The Office", { episode: null }),
        today(3, "Bluey", { episode: null, watched: true }),
        { kind: "newSeason", content: content(4, "Severance"), season: 3 },
        suggestion(5, "Dark", "Severance"),
        suggestion(6, "Andor"),
      ],
    });
    expect(placeholders()).toHaveLength(12);
    await screen.findByText("Silo");

    expect(cards()).toEqual([
      "Silo, TV show, Today · S3E6",
      "The Office, TV show, Today",
      "Bluey, TV show, Watched",
      "Severance, TV show, Season 3 out now",
      "Dark, TV show, Like Severance",
      "Andor, TV show, Recommended",
    ]);
    expect(
      screen
        .getAllByRole("button", { name: /^Mark/ })
        .map((tick) => tick.getAttribute("aria-label")),
    ).toEqual([
      "Mark S3E6 of Silo watched",
      "Mark the next episode of The Office watched",
    ]);
    expect(screen.getByText(/2 January|January 2/)).toBeInTheDocument();
    expect(calculate).not.toHaveBeenCalled();
  });

  it("moves a ticked show behind the unwatched ones, without reloading", async () => {
    renderForYou({
      items: [
        today(1, "Bluey"),
        today(2, "Silo"),
        today(3, "Andor", { episode: null, watched: true }),
        suggestion(4, "Dark"),
      ],
    });
    const tick = await screen.findByRole("button", {
      name: "Mark S3E6 of Bluey watched",
    });
    tick.focus();
    await userEvent.keyboard("{Enter}");
    await screen.findByText(/marked as watched/);
    expect(cards()[0]).toMatch(/^Bluey/);

    await waitFor(
      () =>
        expect(cards()).toEqual([
          "Silo, TV show, Today · S3E6",
          "Andor, TV show, Watched",
          "Bluey, TV show, Watched",
          "Dark, TV show, Recommended",
        ]),
      { timeout: 3500 },
    );
    expect(
      screen.getByRole("button", { name: "Bluey, TV show, Watched" }),
    ).toHaveFocus();
    expect(getForYou).toHaveBeenCalledTimes(1);
  });

  it("reloads after a title's dialog closes", async () => {
    renderForYou(
      { items: [suggestion(1, "Dark"), suggestion(2, "Andor")] },
      { items: [suggestion(2, "Andor")] },
    );
    await userEvent.click(await screen.findByText("Dark"));
    await userEvent.click(screen.getByText("Close dialog"));
    await waitFor(() =>
      expect(cards()).toEqual(["Andor, TV show, Recommended"]),
    );
  });

  it("works out a due set without reloading the grid", async () => {
    renderForYou({ items: [suggestion(1, "Dark")], recommendations: "due" });
    await screen.findByText("Dark");
    await waitFor(() => expect(calculate).toHaveBeenCalledTimes(1));
    expect(placeholders()).toHaveLength(0);
    await calculate.mock.results[0]!.value;
    expect(getForYou).toHaveBeenCalledTimes(1);
  });

  it("holds places for a first set, then shows it", async () => {
    let finish = (_: unknown) => {};
    calculate.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    renderForYou(
      { items: [today(1, "Silo")], recommendations: "missing" },
      { items: [today(1, "Silo"), suggestion(2, "Dark")] },
    );
    await screen.findByText("Silo");
    expect(placeholders()).toHaveLength(11);

    finish(json({ updated: true }));
    expect(await screen.findByText("Dark")).toBeInTheDocument();
    expect(placeholders()).toHaveLength(0);
    expect(calculate).toHaveBeenCalledTimes(1);
  });

  it("drops the placeholders when a first set cannot be worked out", async () => {
    calculate.mockResolvedValue(json({ error: "no" }, false));
    renderForYou({ recommendations: "missing" });
    expect(
      await screen.findByText("Nothing to suggest right now"),
    ).toBeInTheDocument();
    expect(placeholders()).toHaveLength(0);
    expect(calculate).toHaveBeenCalledTimes(1);
  });

  it("tells a new user what fills it", async () => {
    renderForYou({ tracksAnything: false });
    expect(await screen.findByText("Nothing here yet")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Discover Content" }),
    ).toHaveAttribute("href", "/search");
    expect(screen.queryByText(/January/)).not.toBeInTheDocument();
  });

  it("offers to try again when it cannot load", async () => {
    getForYou.mockResolvedValueOnce(json({ error: "no" }, false));
    renderForYou({ items: [suggestion(1, "Dark")] });
    // Queued first, so the first request fails.
    expect(
      await screen.findByText("Couldn't load your picks"),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Try Again" }));
    expect(await screen.findByText("Dark")).toBeInTheDocument();
  });
});
````

Create `src/components/for-you/ForYouGrid.test.tsx`:

````tsx
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { ForYouGrid } from "./ForYouGrid";

const cards = (count: number) =>
  Array.from({ length: count }, (_, i) => <p key={i}>Card {i + 1}</p>);

describe("ForYouGrid", () => {
  // Two rows are 4, 6, 8 and 12 cards as the screen gets wider.
  it.each([
    [4, "hidden"],
    [5, "sm:hidden"],
    [7, "md:hidden"],
    [12, "xl:hidden"],
  ])("with %i cards, offers the rest unless %s", (count, className) => {
    render(<ForYouGrid>{cards(count)}</ForYouGrid>);
    const button = screen.getByText(`Show All ${count}`);
    expect(button.parentElement).toHaveClass(className);
  });

  it("offers the rest at every size with more than twelve", () => {
    render(<ForYouGrid>{cards(13)}</ForYouGrid>);
    expect(screen.getByText("Show All 13").parentElement!.className).not.toMatch(
      /hidden/,
    );
  });

  it("shows every card, then two rows again", async () => {
    const onCollapse = vi.fn();
    render(<ForYouGrid onCollapse={onCollapse}>{cards(5)}</ForYouGrid>);
    const grid = screen.getByText("Card 1").parentElement!;
    const collapsed = grid.className;
    expect(collapsed).toMatch(/nth-child/);

    await userEvent.click(screen.getByRole("button", { name: "Show All 5" }));
    expect(grid.className).not.toMatch(/nth-child/);
    expect(onCollapse).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole("button", { name: "Show Less" }));
    expect(grid).toHaveClass(collapsed);
    expect(onCollapse).toHaveBeenCalledTimes(1);
  });
});
````

Change `src/lib/activity/service.test.ts`:

````diff
diff --git a/src/lib/activity/service.test.ts b/src/lib/activity/service.test.ts
index 3b59615..d45ec1d 100644
--- a/src/lib/activity/service.test.ts
+++ b/src/lib/activity/service.test.ts
@@ -50,127 +50,31 @@ vi.mock("../db", () => {
   const users = {} as any;
   const lists = {} as any;
   const listCollaborators = {} as any;
-  const showSchedules = {} as any;
-  const userContentStatus = {} as any;
-  const episodeWatchStatus = {} as any;
-  const episodeReleases = {} as any;
   const activityFeed = {} as any;
-  const ContentType = { TV: "tv" } as any;
 
   return {
     db,
     users,
     lists,
     listCollaborators,
-    showSchedules,
-    userContentStatus,
-    episodeReleases,
-    episodeWatchStatus,
     activityFeed,
-    ContentType,
-  };
-});
-
-vi.mock("../tmdb/client", () => {
-  return {
-    tmdbClient: {
-      getTVShowDetails: vi.fn(async (id: number) => ({
-        id,
-        name: `Show ${id}`,
-        overview: "Overview",
-        poster_path: null,
-        backdrop_path: null,
-        first_air_date: "2020-01-01",
-        vote_average: 8,
-        vote_count: 100,
-        genre_ids: [],
-        origin_country: ["US"],
-        original_language: "en",
-        original_name: `Show ${id}`,
-        popularity: 10,
-        // TV details-only fields (minimal for our mapping)
-        created_by: [],
-        episode_run_time: [],
-        genres: [],
-        homepage: "",
-        in_production: false,
-        languages: [],
-        last_air_date: "2024-01-01",
-        last_episode_to_air: null,
-        next_episode_to_air: null,
-        networks: [],
-        number_of_episodes: 10,
-        number_of_seasons: 1,
-        production_companies: [],
-        production_countries: [],
-        seasons: [],
-        spoken_languages: [],
-        status: "Ended",
-        tagline: "",
-        type: "Scripted",
-      })),
-    },
-  };
-});
-
-vi.mock("../tmdb/cache-utils", async () => {
-  return {
-    getAllCachedContent: vi.fn(async (items: Array<{ tmdbId: number }>) =>
-      items.map(({ tmdbId }) => ({
-        tmdbId,
-        contentType: "tv",
-        title: "Some show",
-        overview: "",
-        posterPath: null,
-        backdropPath: null,
-        releaseDate: "2020-01-01T00:00:00.000Z",
-        voteAverage: 8,
-        voteCount: 100,
-        popularity: 10,
-        genreIds: [],
-        adult: null,
-        watchStatus: "planning",
-        statusUpdatedAt: null,
-      })),
-    ),
-    getCachedContent: vi.fn((tmdbId: number) => {
-      return {
-        tmdbId,
-        contentType: "tv",
-        title: "Some show",
-        overview: "",
-        posterPath: null,
-        backdropPath: null,
-        releaseDate: "2020-01-01T00:00:00.000Z",
-        voteAverage: 8,
-        voteCount: 100,
-        popularity: 10,
-        genreIds: [],
-        adult: null,
-        watchStatus: "planning",
-        statusUpdatedAt: null,
-      } as any;
-    }),
   };
 });
 
 import { db, users } from "../db";
-import { getAllCachedContent, getCachedContent } from "../tmdb/cache-utils";
 import { listActivityTimeline } from "./service";
 
 describe("activity service", () => {
   const userId = "u1";
-  const tz = "UTC";
 
   beforeEach(() => {
     (db as any).__setMockResults([]);
     (db as any).__resetJoinCalls();
     vi.restoreAllMocks();
-    vi.useRealTimers();
   });
 
   it("returns invalidCursor for bad cursor", async () => {
-    const res = await listActivityTimeline(userId, tz, {
+    const res = await listActivityTimeline(userId, {
       limit: 10,
       cursor: "not-a-date",
     });
@@ -231,7 +135,7 @@ describe("activity service", () => {
 
     (db as any).__setMockResults([rows, collaboratorUsers, []]);
 
-    const res = await listActivityTimeline(userId, tz, { limit: 2 });
+    const res = await listActivityTimeline(userId, { limit: 2 });
     if (typeof res === "string") throw new Error("unexpected error");
     expect(res.activities.length).toBe(2);
     expect(res.hasMore).toBe(true);
@@ -243,104 +147,6 @@ describe("activity service", () => {
     expect(typeof first.createdAt).toBe("string");
   });
 
-  it("builds upcoming list and skips shows already watched today", async () => {
-    const upcomingRows = [
-      { tmdbId: 300, scheduleId: "s1", status: "watching" },
-      { tmdbId: 400, scheduleId: "s2", status: "planning" },
-    ];
-    (db as any).__setMockResults([
-      // activities
-      [],
-      // upcoming rows
-      upcomingRows,
-      // stored episodes: none known for either show
-      [],
-      // watchedToday rows -> skip tmdbId 300
-      [{ tmdbId: 300 }],
-    ]);
-
-    const res = await listActivityTimeline(userId, tz, { limit: 10 });
-    if (typeof res === "string") throw new Error("unexpected error");
-    expect(res.upcoming.length).toBe(1);
-    expect(res.upcoming[0]!.tmdbId).toBe(400);
-    expect(res.upcoming[0]!.scheduleId).toBe("s2");
-    expect(res.upcoming[0]!.watchStatus).toBe("planning");
-    expect(getAllCachedContent as any).toHaveBeenCalledTimes(1);
-    expect((getAllCachedContent as any).mock.calls[0][0]).toEqual([
-      { tmdbId: 400, contentType: "tv" },
-    ]);
-    expect(getCachedContent as any).not.toHaveBeenCalled();
-  });
-
-  it("hides a scheduled show once the user is caught up with it", async () => {
-    (db as any).__setMockResults([
-      [],
-      [{ tmdbId: 500, scheduleId: "s3", status: "watching" }],
-      [
-        { tmdbId: 500, airDate: "2020-01-01", watched: true },
-        { tmdbId: 500, airDate: "2999-01-01", watched: null },
-      ],
-    ]);
-
-    const res = await listActivityTimeline(userId, tz, { limit: 10 });
-    if (typeof res === "string") throw new Error("unexpected error");
-    expect(res.upcoming).toEqual([]);
-    expect(getAllCachedContent as any).not.toHaveBeenCalled();
-    expect(getCachedContent as any).not.toHaveBeenCalled();
-  });
-
-  it("shows a scheduled show on the day its episode airs where the user is", async () => {
-    vi.useFakeTimers();
-    vi.setSystemTime(new Date("2025-01-02T12:00:00Z"));
-
-    (db as any).__setMockResults([
-      [],
-      [{ tmdbId: 600, scheduleId: "s4", status: "watching" }],
-      [{ tmdbId: 600, airDate: "2025-01-02", watched: null }],
-      [],
-    ]);
-
-    const res = await listActivityTimeline(userId, "America/New_York", {
-      limit: 10,
-    });
-
-    if (typeof res === "string") throw new Error("unexpected error");
-    expect(res.upcoming.map((show) => show.tmdbId)).toEqual([600]);
-  });
-
-  // LOGIC-12
-  it("degrades to UTC instead of 500ing when the stored timezone is invalid", async () => {
-    const rows = [
-      {
-        id: "a1",
-        userId,
-        activityType: "list_created",
-        tmdbId: null,
-        contentType: null,
-        listId: "l1",
-        metadata: { listName: "Favorites" },
-        collaborators: [],
-        isCollaborative: false,
-        createdAt: new Date("2025-01-01T00:00:00Z"),
-        username: "alice",
-        userProfilePicture: null,
-      },
-    ];
-    (db as any).__setMockResults([rows, []]);
-
-    // A stale or renamed IANA zone makes `Intl.DateTimeFormat` throw
-    // `RangeError`, which used to reject the whole endpoint — activities
-    // included, despite having nothing to do with timezones.
-    const res = await listActivityTimeline(userId, "Mars/Olympus_Mons", {
-      limit: 10,
-    });
-
-    if (typeof res === "string") throw new Error("unexpected error");
-    expect(res.activities).toHaveLength(1);
-    expect(res.activities[0]!.id).toBe("a1");
-    expect(res.upcoming).toEqual([]);
-  });
-
   // LOGIC-14
   it("emits a compound (createdAt, id) cursor so tied timestamps are not skipped", async () => {
     const tied = new Date("2025-01-01T00:00:00.000Z");
@@ -362,7 +168,7 @@ describe("activity service", () => {
 
     (db as any).__setMockResults([rows, []]);
 
-    const res = await listActivityTimeline(userId, tz, { limit: 2 });
+    const res = await listActivityTimeline(userId, { limit: 2 });
     if (typeof res === "string") throw new Error("unexpected error");
 
     expect(res.hasMore).toBe(true);
@@ -375,7 +181,7 @@ describe("activity service", () => {
   it("accepts a compound cursor", async () => {
     (db as any).__setMockResults([[], []]);
 
-    const res = await listActivityTimeline(userId, tz, {
+    const res = await listActivityTimeline(userId, {
       limit: 10,
       // `activity_feed.id` is a uuid column, so a real successor cursor carries
       // a uuid here.
@@ -402,7 +208,7 @@ describe("activity service", () => {
   ) => {
     (db as any).__setMockResults([[], []]);
 
-    const res = await listActivityTimeline(userId, tz, { limit: 10, cursor });
+    const res = await listActivityTimeline(userId, { limit: 10, cursor });
 
     expect(res).toBe("invalidCursor");
     // Rejected before any query is issued.
@@ -412,7 +218,7 @@ describe("activity service", () => {
   it("still accepts a legacy bare-ISO cursor", async () => {
     (db as any).__setMockResults([[], []]);
 
-    const res = await listActivityTimeline(userId, tz, {
+    const res = await listActivityTimeline(userId, {
       limit: 10,
       cursor: "2025-01-01T00:00:00.000Z",
     });
@@ -424,7 +230,7 @@ describe("activity service", () => {
   it("inner-joins the activity author", async () => {
     (db as any).__setMockResults([[], []]);
 
-    await listActivityTimeline(userId, tz, { limit: 10 });
+    await listActivityTimeline(userId, { limit: 10 });
 
     const joins = (db as any).__getJoinCalls() as Array<{
       type: string;
````

- [ ] **Step 2: Run them and watch them fail**

Run: `pnpm vitest run src/components/for-you src/components/activity src/lib/activity src/app/api/activity dashboard`
Expected: FAIL. The new components do not exist, and an empty feed still shows its message.

- [ ] **Step 3: Write the code**

Change `src/app/(authenticated)/(shell)/dashboard/page.tsx`:

````diff
diff --git a/src/app/(authenticated)/(shell)/dashboard/page.tsx b/src/app/(authenticated)/(shell)/dashboard/page.tsx
index 116d430..8e9b405 100644
--- a/src/app/(authenticated)/(shell)/dashboard/page.tsx
+++ b/src/app/(authenticated)/(shell)/dashboard/page.tsx
@@ -4,6 +4,7 @@ import { Suspense } from "react";
 import { ActivityFeed } from "@/components/activity/ActivityFeed";
 import { PosterGrid } from "@/components/content/PosterGrid";
 import TrendingStrip from "@/components/content/TrendingStrip";
+import { ForYou } from "@/components/for-you/ForYou";
 import { SeriesFinaleBanner } from "@/components/series-finale/SeriesFinaleBanner";
 import { Button } from "@/components/ui/Button";
 
@@ -19,8 +20,10 @@ export default async function DashboardPage() {
     <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
       <SeriesFinaleBanner />
 
+      <ForYou />
+
       {/* Activity Feed */}
-      <section className="mb-8">
+      <section className="mb-10 empty:hidden">
         <ActivityFeed currentUsername={user.username} />
       </section>
 
````

Change `src/app/api/activity/route.ts`:

````diff
diff --git a/src/app/api/activity/route.ts b/src/app/api/activity/route.ts
index 69637d8..1b92106 100644
--- a/src/app/api/activity/route.ts
+++ b/src/app/api/activity/route.ts
@@ -7,6 +7,5 @@ import { authedRoute } from "@/lib/api/route";
 export const GET = authedRoute(
   activityApi.listActivityTimeline,
   listActivityTimelineSchemas,
-  ({ user, query }) =>
-    listActivityTimeline(user.id, user.timezone, query),
+  ({ user, query }) => listActivityTimeline(user.id, query),
 );
````

Change `src/components/activity/ActivityFeed.tsx`:

````diff
diff --git a/src/components/activity/ActivityFeed.tsx b/src/components/activity/ActivityFeed.tsx
index 1464b7f..5ade568 100644
--- a/src/components/activity/ActivityFeed.tsx
+++ b/src/components/activity/ActivityFeed.tsx
@@ -1,11 +1,8 @@
 "use client";
 
 import { useQuery } from "@tanstack/react-query";
-import { Activity as ActivityIcon } from "lucide-react";
-import Link from "next/link";
 import { useEffect, useMemo, useState } from "react";
 
-import ListSettingsModal from "@/components/lists/ListSettingsModal";
 import { Button } from "@/components/ui/Button";
 import { useProgressRouter } from "@/hooks/useProgressRouter";
 import * as activityApi from "@/lib/activity/contract";
@@ -14,7 +11,6 @@ import { refetchOnResume } from "@/lib/refetch-on-resume";
 
 import { LoadingSpinner } from "../ui/LoadingSpinner";
 import { ActivityEntry } from "./ActivityEntry";
-import { UpcomingActivityCard } from "./UpcomingActivityCard";
 
 interface ActivityFeedProps {
   currentUsername: string;
@@ -35,7 +31,6 @@ export function ActivityFeed({ currentUsername }: ActivityFeedProps) {
       ? false
       : window.matchMedia("(min-width: 768px)").matches,
   );
-  const [showCreateModal, setShowCreateModal] = useState(false);
 
   useEffect(() => {
     const mq = window.matchMedia("(min-width: 768px)");
@@ -53,7 +48,6 @@ export function ActivityFeed({ currentUsername }: ActivityFeedProps) {
     data: activitiesData,
     isLoading,
     error,
-    refetch,
   } = useQuery({
     queryKey: ["activity", "feed"],
     queryFn: ({ signal }) =>
@@ -73,7 +67,6 @@ export function ActivityFeed({ currentUsername }: ActivityFeedProps) {
       ),
     [activitiesData?.activities, mdUp],
   );
-  const upcoming = activitiesData?.upcoming ?? [];
 
   if (isLoading) {
     return (
@@ -120,6 +113,8 @@ export function ActivityFeed({ currentUsername }: ActivityFeedProps) {
     );
   }
 
+  if (activities.length === 0) return null;
+
   return (
     <div className="space-y-6">
       <div className="flex items-center justify-between mb-6">
@@ -132,56 +127,15 @@ export function ActivityFeed({ currentUsername }: ActivityFeedProps) {
         </Button>
       </div>
 
-      {/* Upcoming Activities Section */}
-      {upcoming.length > 0 && (
-        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
-          {upcoming.map((item, index) => (
-            <UpcomingActivityCard
-              key={`${item.tmdbId}-${index}`}
-              upcoming={item}
-              onEpisodeWatched={() => refetch()}
-            />
-          ))}
-        </div>
-      )}
-
-      {/* Regular Activities Section */}
-      {activities.length > 0 ? (
-        <div className="grid grid-cols-1 md:grid-cols-2">
-          {activities.map((activity) => (
-            <ActivityEntry
-              key={activity.id}
-              activity={activity}
-              currentUsername={currentUsername}
-            />
-          ))}
-        </div>
-      ) : upcoming.length === 0 ? (
-        <div className="text-center py-8">
-          <ActivityIcon className="h-12 w-12 text-gray-400 mx-auto mb-4" />
-          <p className="text-gray-600 dark:text-gray-400 mb-4">
-            No recent activity. Start watching content or managing your lists to
-            see activity here.
-          </p>
-          <div className="flex flex-col sm:flex-row gap-2 justify-center">
-            <Button asChild>
-              <Link href="/search">Discover Content</Link>
-            </Button>
-            <Button
-              variant="outline"
-              onClick={() => setShowCreateModal(true)}
-            >
-              Create List
-            </Button>
-          </div>
-          <ListSettingsModal
-            isOpen={showCreateModal}
-            onClose={() => setShowCreateModal(false)}
-            mode="create"
-            isOwner
+      <div className="grid grid-cols-1 md:grid-cols-2">
+        {activities.map((activity) => (
+          <ActivityEntry
+            key={activity.id}
+            activity={activity}
+            currentUsername={currentUsername}
           />
-        </div>
-      ) : null}
+        ))}
+      </div>
     </div>
   );
 }
````

Delete `src/components/activity/UpcomingActivityCard.test.tsx`:

```bash
git rm 'src/components/activity/UpcomingActivityCard.test.tsx'
```

Delete `src/components/activity/UpcomingActivityCard.tsx`:

```bash
git rm 'src/components/activity/UpcomingActivityCard.tsx'
```

Create `src/components/for-you/ForYou.tsx`:

````tsx
"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Search, Sparkles } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef } from "react";

import { formatDay } from "@/components/calendar/days";
import { Button } from "@/components/ui/Button";
import { api } from "@/lib/api/client";
import * as forYouApi from "@/lib/for-you/contract";
import type { ForYouItem, ForYouResponse } from "@/lib/for-you/types";
import { refetchOnResume } from "@/lib/refetch-on-resume";

import { ForYouCard } from "./ForYouCard";
import { ForYouGrid } from "./ForYouGrid";

const QUERY_KEY = ["for-you"];

const keyOf = ({ content }: ForYouItem) =>
  `${content.contentType}:${content.tmdbId}`;

/** Turns the card green and moves it behind today's unwatched shows. */
function markWatched(items: ForYouItem[], key: string): ForYouItem[] {
  const ticked = items.find((item) => keyOf(item) === key);
  if (ticked?.kind !== "today" || ticked.watched) return items;
  const todays = (watched: boolean) =>
    items.filter(
      (item) =>
        item.kind === "today" && item !== ticked && item.watched === watched,
    );
  const watched = [
    ...todays(true),
    { ...ticked, watched: true, episode: null },
  ].sort((a, b) => a.content.title.localeCompare(b.content.title));
  return [
    ...todays(false),
    ...watched,
    ...items.filter((item) => item.kind !== "today"),
  ];
}

export function ForYou() {
  const queryClient = useQueryClient();
  const headingRef = useRef<HTMLDivElement>(null);
  const { data, isError, isFetching, refetch } = useQuery({
    queryKey: QUERY_KEY,
    queryFn: ({ signal }) => api(forYouApi.getForYou, undefined, { signal }),
    refetchOnWindowFocus: refetchOnResume,
  });
  const refresh = () => queryClient.invalidateQueries({ queryKey: QUERY_KEY });

  const { isIdle, isPending, mutate } = useMutation({
    mutationFn: (_wasMissing: boolean) => api(forYouApi.updateRecommendations),
    // Over a set already on screen, the new one waits for the next load.
    onSuccess: (_, wasMissing) => (wasMissing ? refresh() : undefined),
  });
  const state = data?.recommendations ?? "ready";
  useEffect(() => {
    if (isIdle && state !== "ready") mutate(state === "missing");
  }, [isIdle, mutate, state]);
  const isPreparing = state === "missing" && (isIdle || isPending);

  const onWatched = (item: ForYouItem) => {
    void queryClient.invalidateQueries({ queryKey: ["activity", "feed"] });
    if (item.kind !== "today") return refresh();
    // Not reloaded: finishing a show clears its schedule, and its card would go.
    queryClient.setQueryData<ForYouResponse>(
      QUERY_KEY,
      (old) => old && { ...old, items: markWatched(old.items, keyOf(item)) },
    );
  };

  const showHeading = () => {
    const heading = headingRef.current;
    if (heading && heading.getBoundingClientRect().top < 0)
      heading.scrollIntoView();
  };

  const isNew = data && !data.tracksAnything;

  return (
    <section className="mb-10">
      <div
        ref={headingRef}
        className="mb-6 flex scroll-mt-20 flex-wrap items-baseline gap-x-3"
      >
        <h1 className="py-1 text-2xl font-bold text-gray-100">For You</h1>
        {data && !isNew && (
          <p className="text-gray-400">
            {formatDay(data.today, {
              weekday: "long",
              day: "numeric",
              month: "long",
            })}
          </p>
        )}
      </div>

      {data ? (
        data.items.length > 0 || isPreparing ? (
          <ForYouGrid loading={isPreparing} onCollapse={showHeading}>
            {data.items.map((item, index) => (
              <ForYouCard
                key={keyOf(item)}
                item={item}
                index={index}
                onQuickCompleted={() => void onWatched(item)}
                onDetailsClosed={() => void refresh()}
              />
            ))}
          </ForYouGrid>
        ) : (
          <Empty isNew={!!isNew} />
        )
      ) : isError ? (
        <div className="py-12 text-center">
          <p className="mb-4 text-gray-300">Couldn&apos;t load your picks</p>
          <Button
            variant="outline"
            loading={isFetching}
            onClick={() => refetch()}
          >
            Try Again
          </Button>
        </div>
      ) : (
        <ForYouGrid loading />
      )}
    </section>
  );
}

function Empty({ isNew }: { isNew: boolean }) {
  return (
    <div className="flex flex-col items-center py-12 text-center">
      <span className="mb-5 flex h-16 w-16 items-center justify-center rounded-full bg-gray-800">
        <Sparkles className="h-7 w-7 text-gray-400" aria-hidden />
      </span>
      <h2 className="mb-2 text-xl font-medium text-gray-100">
        {isNew ? "Nothing here yet" : "Nothing to suggest right now"}
      </h2>
      {isNew && (
        <p className="max-w-sm text-gray-400">
          Set a watch status on a few shows and movies, and this fills up with
          what to watch next.
        </p>
      )}
      <Button className="mt-6" asChild>
        <Link href="/search">
          <Search className="mr-2 h-4 w-4" />
          Discover Content
        </Link>
      </Button>
    </div>
  );
}
````

Create `src/components/for-you/ForYouCard.tsx`:

````tsx
"use client";

import { Calendar, Check, Sparkles, Tv } from "lucide-react";

import {
  type CardStrip,
  ContentCard,
  type ContentCardProps,
} from "@/components/content/ContentCard";
import type { ForYouItem } from "@/lib/for-you/types";

const episodeCode = (item: ForYouItem) =>
  item.kind === "today" && item.episode
    ? `S${item.episode.season}E${item.episode.episode}`
    : null;

function stripOf(item: ForYouItem): CardStrip {
  switch (item.kind) {
    case "today": {
      if (item.watched) return { tone: "green", icon: Check, text: "Watched" };
      const code = episodeCode(item);
      const text = code ? `Today · ${code}` : "Today";
      return { tone: "red", icon: Calendar, text };
    }
    case "newSeason":
      return {
        tone: "white",
        icon: Tv,
        text: `Season ${item.season} out now`,
      };
    case "recommendation":
      return {
        tone: "dark",
        icon: Sparkles,
        text: item.like ? `Like ${item.like}` : "Recommended",
      };
  }
}

interface ForYouCardProps extends Pick<
  ContentCardProps,
  "onQuickCompleted" | "onDetailsClosed"
> {
  item: ForYouItem;
  index: number;
}

export function ForYouCard({ item, index, ...callbacks }: ForYouCardProps) {
  const tick =
    item.kind === "today"
      ? {
          label: `Mark ${episodeCode(item) ?? "the next episode"} of ${item.content.title} watched`,
          done: item.watched,
        }
      : undefined;

  return (
    // This lifts instead of the card, so that the tick moves with it.
    <div
      className="card-in relative min-w-0 transition-transform hover:-translate-y-1"
      style={{ "--i": index } as React.CSSProperties}
    >
      <ContentCard
        content={item.content}
        className="hover:translate-y-0"
        showWatchStatus={false}
        strip={stripOf(item)}
        tick={tick}
        {...callbacks}
      />
    </div>
  );
}
````

Create `src/components/for-you/ForYouGrid.tsx`:

````tsx
"use client";

import { ChevronDown, ChevronUp } from "lucide-react";
import { useState } from "react";

import { ContentCardSkeleton } from "@/components/content/ContentCardSkeleton";
import { PosterGrid } from "@/components/content/PosterGrid";
import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/utils";

const FULL = 12;

/** Hides all but two rows, at each of PosterGrid's column counts. */
const TWO_ROWS =
  "max-sm:[&>*:nth-child(n+5)]:hidden sm:max-md:[&>*:nth-child(n+7)]:hidden md:max-xl:[&>*:nth-child(n+9)]:hidden xl:[&>*:nth-child(n+13)]:hidden";

/** Hides the button where two rows already show everything. */
function buttonVisibility(count: number): string {
  if (count <= 4) return "hidden";
  if (count <= 6) return "sm:hidden";
  if (count <= 8) return "md:hidden";
  if (count <= 12) return "xl:hidden";
  return "";
}

interface ForYouGridProps {
  /** The cards. */
  children?: React.ReactNode[];
  /** Fills the grid with placeholders. */
  loading?: boolean;
  onCollapse?: () => void;
}

export function ForYouGrid({
  children = [],
  loading = false,
  onCollapse,
}: ForYouGridProps) {
  const [expanded, setExpanded] = useState(false);
  const count = children.length;
  const placeholders = loading ? Math.max(0, FULL - count) : 0;

  const toggle = () => {
    setExpanded(!expanded);
    if (expanded) onCollapse?.();
  };

  return (
    <>
      <PosterGrid className={expanded ? undefined : TWO_ROWS}>
        {children}
        {Array.from({ length: placeholders }, (_, i) => (
          <ContentCardSkeleton key={`placeholder-${i}`} index={i} />
        ))}
      </PosterGrid>
      <div className={cn("mt-6 flex justify-center", buttonVisibility(count))}>
        <Button variant="outline" aria-expanded={expanded} onClick={toggle}>
          {expanded ? "Show Less" : `Show All ${count}`}
          {expanded ? (
            <ChevronUp className="ml-2 h-4 w-4" />
          ) : (
            <ChevronDown className="ml-2 h-4 w-4" />
          )}
        </Button>
      </div>
    </>
  );
}
````

Change `src/lib/activity/service.ts`:

````diff
diff --git a/src/lib/activity/service.ts b/src/lib/activity/service.ts
index 0628b09..374286c 100644
--- a/src/lib/activity/service.ts
+++ b/src/lib/activity/service.ts
@@ -6,28 +6,19 @@ import {
   inArray,
   lt,
   or,
-  sql,
 } from "drizzle-orm";
 
 import {
   activityFeed,
-  ContentType,
   db,
-  episodeWatchStatus,
   listCollaborators,
   lists,
-  showSchedules,
-  userContentStatus,
   users,
 } from "../db";
-import { getEpisodeProgress, isCaughtUp } from "../releases/progress";
-import { getTimezoneDateKey, resolveTimeZone } from "../time";
-import { getAllCachedContent, getCachedContent } from "../tmdb/cache-utils";
 import type {
   ActivityItem,
   ActivityTimelineResponse,
   ListActivityInput,
-  UpcomingActivity,
 } from "./types";
 
 /**
@@ -74,11 +65,8 @@ function decodeCursor(
 
 export async function listActivityTimeline(
   userId: string,
-  userTimezone: string,
   input: ListActivityInput
 ): Promise<ActivityTimelineResponse | "invalidCursor"> {
-  const timeZone = resolveTimeZone(userTimezone);
-
   // Clamp both floor and ceiling so a caller cannot request an unbounded page.
   const limit = Math.min(Math.max(1, input.limit || 10), 100);
   let cursorDate: Date | undefined;
@@ -188,124 +176,9 @@ export async function listActivityTimeline(
     })),
   }));
 
-  const dayNameFormatter = new Intl.DateTimeFormat("en-US", {
-    timeZone,
-    weekday: "short",
-  });
-  const dayName = dayNameFormatter.format(new Date());
-  const dayMap: Record<string, number> = {
-    Sun: 0,
-    Mon: 1,
-    Tue: 2,
-    Wed: 3,
-    Thu: 4,
-    Fri: 5,
-    Sat: 6,
-  };
-  const today = dayMap[dayName] ?? new Date().getDay();
-
-  const upcomingRows = await db
-    .select({
-      tmdbId: showSchedules.tmdbId,
-      scheduleId: showSchedules.id,
-      status: userContentStatus.status,
-      statusUpdatedAt: userContentStatus.updatedAt,
-    })
-    .from(showSchedules)
-    .innerJoin(
-      userContentStatus,
-      and(
-        eq(showSchedules.userId, userContentStatus.userId),
-        eq(showSchedules.tmdbId, userContentStatus.tmdbId),
-        eq(userContentStatus.contentType, "tv")
-      )
-    )
-    .where(
-      and(eq(showSchedules.userId, userId), eq(showSchedules.dayOfWeek, today))
-    );
-
-  const todayKey = getTimezoneDateKey(new Date(), timeZone);
-  const progress = await getEpisodeProgress(
-    userId,
-    upcomingRows.map((row) => row.tmdbId)
-  );
-  const candidateUpcomingRows = upcomingRows.filter(
-    (row) => !isCaughtUp(progress.get(row.tmdbId) ?? [], todayKey)
-  );
-
-  let watchedTodayTmdbIds = new Set<number>();
-  if (candidateUpcomingRows.length > 0) {
-    const watchedTodayRows = await db
-      .select()
-      .from(episodeWatchStatus)
-      .where(
-        and(
-          eq(episodeWatchStatus.userId, userId),
-          inArray(
-            episodeWatchStatus.tmdbId,
-            candidateUpcomingRows.map((row) => row.tmdbId)
-          ),
-          eq(episodeWatchStatus.watched, true),
-          sql`DATE(${episodeWatchStatus.watchedAt} AT TIME ZONE ${timeZone}) = DATE(now() AT TIME ZONE ${timeZone})`
-        )
-      );
-    watchedTodayTmdbIds = new Set(
-      watchedTodayRows.map((row) => row.tmdbId as number)
-    );
-  }
-
-  const rowsToHydrate = candidateUpcomingRows.filter(
-    (row) => !watchedTodayTmdbIds.has(row.tmdbId)
-  );
-
-  const upcoming: UpcomingActivity[] = [];
-  if (rowsToHydrate.length > 0) {
-    try {
-      const detailsList = await getAllCachedContent(
-        rowsToHydrate.map((row) => ({
-          tmdbId: row.tmdbId,
-          contentType: ContentType.TV,
-        })),
-        userId
-      );
-
-      detailsList.forEach((details, index) => {
-        // getAllCachedContent maps its input 1:1 and documents that it retains
-        // input ordering, so index `index` is the row that produced `details`.
-        const row = rowsToHydrate[index];
-        if (!row) return;
-
-        upcoming.push({
-          ...details,
-          scheduleId: row.scheduleId,
-        });
-      });
-    } catch {
-      const fallbackDetails = await Promise.allSettled(
-        rowsToHydrate.map((row) =>
-          getCachedContent(row.tmdbId, ContentType.TV, userId)
-        )
-      );
-
-      fallbackDetails.forEach((result, index) => {
-        if (result.status !== "fulfilled") return;
-
-        // Promise.allSettled preserves the length and order of its input, so
-        // this index is always in range.
-        const row = rowsToHydrate[index];
-        if (!row) return;
-
-        upcoming.push({
-          ...result.value,
-          scheduleId: row.scheduleId,
-        });
-      });
-    }
-  }
-
   const lastRow = resultRows[resultRows.length - 1];
   const nextCursor =
     hasMore && lastRow ? encodeCursor(lastRow.createdAt, lastRow.id) : null;
 
-  return { activities, upcoming, hasMore, nextCursor };
+  return { activities, hasMore, nextCursor };
 }
````

Change `src/lib/activity/types.ts`:

````diff
diff --git a/src/lib/activity/types.ts b/src/lib/activity/types.ts
index 77909cb..d488fd1 100644
--- a/src/lib/activity/types.ts
+++ b/src/lib/activity/types.ts
@@ -1,5 +1,3 @@
-import { TMDBContent } from "../content-status/types";
-
 export interface ActivityUser {
   id: string;
   username: string;
@@ -19,13 +17,8 @@ export interface ActivityItem {
   createdAt: string;
 }
 
-export interface UpcomingActivity extends TMDBContent {
-  scheduleId: string;
-}
-
 export interface ActivityTimelineResponse {
   activities: ActivityItem[];
-  upcoming: UpcomingActivity[];
   hasMore: boolean;
   nextCursor: string | null;
 }
````

Delete `src/lib/releases/progress.dbtest.ts`:

```bash
git rm 'src/lib/releases/progress.dbtest.ts'
```

Delete `src/lib/releases/progress.test.ts`:

```bash
git rm 'src/lib/releases/progress.test.ts'
```

Delete `src/lib/releases/progress.ts`:

```bash
git rm 'src/lib/releases/progress.ts'
```

- [ ] **Step 4: Run the tests again**

Run the same command. Expected: PASS. Then `pnpm typecheck` and `pnpm lint:ci`. Expected: no errors.

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "feat: replace the homepage's prompts with a For You grid" -m "Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"
```

---

### Task 8: Documentation and help

**Files:**
- Modify: `.design-sync/conventions.md`
- Create: `content/help/discover/for-you.md`
- Modify: `content/help/discover/index.md`
- Modify: `content/help/getting-started/what-is-watchthis.md`
- Modify: `content/help/index.md`
- Modify: `content/help/tracking/mark-the-next-episode-watched.md`
- Modify: `content/help/tracking/weekly-tv-schedule.md`
- Modify: `docs/README.md`
- Modify: `docs/api/openapi.yaml`
- Modify: `docs/database/schema.md`
- Modify: `docs/domain/activity.md`
- Create: `docs/domain/for-you.md`
- Modify: `docs/domain/lists.md`
- Modify: `docs/domain/releases.md`
- Modify: `docs/domain/schedules.md`
- Delete: `public/help/tracking/upcoming-activity.png`

**Interfaces:** Consumes the finished behaviour. Produces nothing that code uses.

Some help files start with a byte order mark. Keep it: `git apply` does, and so should an edit by hand.

- [ ] **Step 1: Write the changes**

Change `.design-sync/conventions.md`:

````diff
diff --git a/.design-sync/conventions.md b/.design-sync/conventions.md
index 815504d..dfa6fa0 100644
--- a/.design-sync/conventions.md
+++ b/.design-sync/conventions.md
@@ -81,6 +81,12 @@ Secondary buttons are the same 40px height as primary ones. `size="sm"` is for
 controls repeated inside rows. Cards of titles and lists are artwork with text
 under it: no box, border or padding.
 
+`ContentCard` takes a `strip`, a line across the foot of the poster saying why a
+title is shown: red for today, green for watched, white for a new season, dark for
+a suggestion. Its `tick` is a round button at the top right that marks the next
+episode watched. Give a ticked card a `relative` parent, because the tick sits
+beside the card.
+
 ### Brand
 
 Dark only — there is no light theme, and nothing should assume one.
````

Create `content/help/discover/for-you.md`:

````markdown
---
title: "For You: What to Watch Next"
description: What the titles at the top of the homepage are, and how to change them.
order: 5
lastUpdated: 2027-01-02
---

**For You** is at the top of the homepage. The strip across each poster says why the title is there.

## What Appears

In this order:

- **Today** (red): shows you’ve scheduled for today and are **Watching** or **Planning**. The strip names your next episode when WatchThis knows it.
- **Watched** (green): a show scheduled for today once you’ve watched an episode. It stays until midnight, unless that finished the show.
- **Season out now** (white): a new season of a show you’re **Watching**. It goes once you’ve ticked an episode of it, or after 30 days.
- **Like…** or **Recommended** (dark): suggestions, up to 12 titles in all.

Select **Show All** to see everything when there’s more than fits in two rows.

## Tick Off Today’s Episode

Select the tick on the poster to mark the next episode watched. Read: [Mark the Next Episode Watched](/help/tracking/mark-the-next-episode-watched).

## How Suggestions Are Chosen

WatchThis looks for titles that share genres, themes and cast with everything you track, except what you’ve **Dropped**. **Like Severance** means that, of the titles you’ve started or finished, Severance has the most in common with this one.

Anything you already track is never suggested, including titles you’ve dropped.

Suggestions update about once a day when you visit, and sooner while you track fewer than 10 titles.

## Change What You See

- **Not interested in a suggestion?** Give it any status and it goes. **Dropped** works for shows.
- **A show on the wrong day?** Change its [weekly schedule](/help/tracking/weekly-tv-schedule).
- **Suggestions look off?** Give more titles a status. A few favourites make a big difference.

## Related Articles

- [Watch Status Explained](/help/tracking/watch-status-explained)
- [Understand List Recommendations](/help/lists/understand-list-recommendations)
````

Change `content/help/discover/index.md`:

````diff
diff --git a/content/help/discover/index.md b/content/help/discover/index.md
index 5c8405d..7954be5 100644
--- a/content/help/discover/index.md
+++ b/content/help/discover/index.md
@@ -2,12 +2,13 @@
 title: "Discover & Details"
 description: Search, browse, filter, and open title details.
 order: 2
-lastUpdated: 2026-02-04
+lastUpdated: 2027-01-02
 ---
 
 Use Discover to find movies and TV shows, then open details to track and organize.
 
 - [Find Movies and TV Shows: Search and Trending](/help/discover/find-movies-and-tv-shows)
+- [For You: What to Watch Next](/help/discover/for-you)
 - [Browse by Genre and Filters](/help/discover/browse-by-genre-and-filters)
 - [View Details: Cast, Seasons, and Episodes](/help/discover/view-details)
 - [Where to Watch: Providers and Regions](/help/discover/where-to-watch)
````

Change `content/help/getting-started/what-is-watchthis.md`:

````diff
diff --git a/content/help/getting-started/what-is-watchthis.md b/content/help/getting-started/what-is-watchthis.md
index af9c915..c9f7184 100644
--- a/content/help/getting-started/what-is-watchthis.md
+++ b/content/help/getting-started/what-is-watchthis.md
@@ -2,14 +2,20 @@
 title: What is WatchThis?
 description: Learn what WatchThis does and how to use lists, tracking, and schedules together.
 order: 1
-lastUpdated: 2026-02-04
+lastUpdated: 2027-01-02
 ---
 
 WatchThis helps you find what to watch, organize it into lists, and keep your progress in sync across devices (and optionally with collaborators).
 
 ## What You Can Do
 
-**Home**, **Lists** and **Discover** are always in the navigation: at the top of the page, or along the bottom on a phone. Your picture, at the top right, opens your profile.
+**Home**, **Lists**, **Calendar** and **Discover** are always in the navigation: at the top of the page, or along the bottom on a phone. Your picture, at the top right, opens your profile.
+
+### See what to watch next
+
+The homepage opens with **For You**: today’s scheduled shows, new seasons, and suggestions based on what you track.
+
+Read: [For You](/help/discover/for-you).
 
 ### Discover movies and TV shows
 
@@ -43,7 +49,7 @@ For TV shows, you can:
 
 - Mark individual episodes watched.
 - Schedule shows for specific days of the week.
-- Use the “next episode” prompt on scheduled days to stay consistent.
+- Tick off the next episode from the homepage on scheduled days.
 
 Read: [Track TV Episodes](/help/tracking/track-tv-episodes), [Weekly TV Schedule](/help/tracking/weekly-tv-schedule), and [Mark the Next Episode Watched](/help/tracking/mark-the-next-episode-watched).
 
````

Change `content/help/index.md`:

````diff
diff --git a/content/help/index.md b/content/help/index.md
index 7490565..1b13de9 100644
--- a/content/help/index.md
+++ b/content/help/index.md
@@ -2,7 +2,7 @@
 title: Help Center
 description: Guides, FAQs, and troubleshooting for WatchThis.
 order: 0
-lastUpdated: 2026-02-04
+lastUpdated: 2027-01-02
 ---
 
 ## Getting Started
@@ -15,6 +15,7 @@ lastUpdated: 2026-02-04
 ## Discover & Details
 
 - [Find Movies and TV Shows: Search and Trending](/help/discover/find-movies-and-tv-shows)
+- [For You: What to Watch Next](/help/discover/for-you)
 - [Browse by Genre and Filters](/help/discover/browse-by-genre-and-filters)
 - [View Details: Cast, Seasons, and Episodes](/help/discover/view-details)
 - [Where to Watch: Providers and Regions](/help/discover/where-to-watch)
@@ -38,6 +39,7 @@ lastUpdated: 2026-02-04
 - [Track TV Episodes: Mark Watched/Unwatched](/help/tracking/track-tv-episodes)
 - [Mark the Next Episode Watched](/help/tracking/mark-the-next-episode-watched)
 - [Weekly TV Schedule: Plan What to Watch](/help/tracking/weekly-tv-schedule)
+- [Release Calendar: See What’s Coming](/help/tracking/release-calendar)
 
 ## Series Finale
 
````

Change `content/help/tracking/mark-the-next-episode-watched.md`:

````diff
diff --git a/content/help/tracking/mark-the-next-episode-watched.md b/content/help/tracking/mark-the-next-episode-watched.md
index 1b8c3de..6a80e77 100644
--- a/content/help/tracking/mark-the-next-episode-watched.md
+++ b/content/help/tracking/mark-the-next-episode-watched.md
@@ -1,45 +1,33 @@
 ﻿---
 title: "Mark the Next Episode Watched"
-description: Quickly mark the next episode watched by double-tapping any show card or using the schedule prompt.
+description: Mark the next episode watched by holding a show’s card, or with the tick on today’s shows.
 order: 3
-lastUpdated: 2026-02-07
+lastUpdated: 2027-01-02
 ---
 
-WatchThis lets you quickly track your progress without opening every show's details page. The fastest way is to simply double-tap the show card.
+You can keep track without opening a show’s details.
 
-## Quick Method: Double-Tap
+## On Today’s Shows
 
-You can mark the **next available episode** as watched from any list, search result, or your dashboard:
+Shows you’ve scheduled for today are at the top of the homepage, in [For You](/help/discover/for-you). Select the tick on the poster to mark the next episode watched. The strip turns green and says **Watched**.
 
-1.  Find the TV show card.
-2.  **Double-tap** (or double-click) anywhere on the card.
-3.  A green checkmark will appear over the poster, confirming the episode (e.g., "S1E1: Pilot") is marked as watched.
+## On Any Show, by Touch
 
-This automatically:
+Press and hold the show’s card in a list, in search results or on the homepage. A green tick appears over the poster and names the episode.
 
-- Marks the next unwatched episode as "watched".
-- Updates your show status (e.g., from "Planning" to "Watching").
-- Syncs with your collaborators if enabled.
+With a mouse or keyboard, open the show and select **Mark Next** instead.
 
-## Using the Weekly Schedule Prompt
+## What Happens
 
-If you use the **Weekly Schedule**, WatchThis also provides a dedicated prompt on your dashboard:
+- The first episode after the latest one you’ve watched is marked watched.
+- The show’s status updates, for example from **Planning** to **Watching**.
+- Other people on a shared list are updated too, if syncing is on.
 
-You’ll see an **upcoming** card in your activity feed on days when:
-
-- A show is scheduled for today, and
-- You haven’t already watched an episode of that show today
-
-![Activity Feed Prompt](/help/tracking/upcoming-activity.png)
-
-To use it:
-
-1.  Find the scheduled show card in your activity feed.
-2.  Click the **Episode Watched** button.
+To undo it, open the show and untick the episode.
 
 ## If You’re "Caught Up"
 
-If double-tapping doesn't seem to work or the button says you're caught up, it usually means:
+If nothing is marked, it usually means:
 
 - **No new episodes:** You’ve watched all available episodes.
 - **Not aired yet:** The next episode hasn't been released.
@@ -51,3 +39,4 @@ Read: [Track TV Episodes](/help/tracking/track-tv-episodes).
 ## Related Articles
 
 - [Weekly TV Schedule](/help/tracking/weekly-tv-schedule)
+- [For You](/help/discover/for-you)
````

Change `content/help/tracking/weekly-tv-schedule.md`:

````diff
diff --git a/content/help/tracking/weekly-tv-schedule.md b/content/help/tracking/weekly-tv-schedule.md
index 7395269..49f270b 100644
--- a/content/help/tracking/weekly-tv-schedule.md
+++ b/content/help/tracking/weekly-tv-schedule.md
@@ -1,11 +1,11 @@
 ﻿---
 title: "Weekly TV Schedule: Plan What to Watch"
-description: Schedule TV shows on specific days and get “next episode” prompts.
+description: Schedule TV shows on specific days and tick them off from the homepage.
 order: 4
-lastUpdated: 2026-12-30
+lastUpdated: 2027-01-02
 ---
 
-The weekly schedule helps you build a consistent watch routine. Schedule a TV show on certain days, and WatchThis will surface reminders and one-click “next episode” actions on those days.
+The weekly schedule helps you build a consistent watch routine. Schedule a TV show on certain days, and it appears at the top of your homepage on those days, with a tick to mark the next episode watched.
 
 ## Before You Start
 
@@ -40,8 +40,8 @@ Read: [Watch Status Explained](/help/tracking/watch-status-explained).
 - You can schedule multiple shows on the same day.
 - Scheduling doesn’t automatically mark anything watched; it just helps you stay on track.
 
-## Use Scheduled Prompts to Keep Up
+## Tick Off Today’s Shows
 
-On scheduled days, WatchThis can show a “Have you watched this today?” prompt and let you mark the next episode watched.
+On scheduled days, shows you’re **Watching** or **Planning** lead [For You](/help/discover/for-you) on the homepage. Paused shows keep their schedule but don’t appear.
 
 Read: [Mark the Next Episode Watched](/help/tracking/mark-the-next-episode-watched).
````

Change `docs/README.md`:

````diff
diff --git a/docs/README.md b/docs/README.md
index 8bab15b..52a3e20 100644
--- a/docs/README.md
+++ b/docs/README.md
@@ -31,6 +31,7 @@ This directory contains implementation-focused documentation for the WatchThis c
 - [Episodes](domain/episodes.md)
 - [Schedules](domain/schedules.md)
 - [Releases and the Calendar](domain/releases.md)
+- [For You](domain/for-you.md)
 - [Profile](domain/profile.md)
 - [Series Finale](domain/series-finale.md)
 
````

Change `docs/api/openapi.yaml`:

````diff
diff --git a/docs/api/openapi.yaml b/docs/api/openapi.yaml
index 2e33e77..61648da 100644
--- a/docs/api/openapi.yaml
+++ b/docs/api/openapi.yaml
@@ -19,6 +19,8 @@ tags:
   - name: Schedules
   - name: Calendar
     description: Release dates of followed titles. See docs/domain/releases.md.
+  - name: ForYou
+    description: The homepage grid. See docs/domain/for-you.md.
   - name: Profile
   - name: TMDB
   - name: Watch
@@ -512,16 +514,68 @@ components:
           type: integer
         totalResults:
           type: integer
-    ActivityTimelineResponse:
+    ForYouResponse:
       type: object
-      required: [activities, upcoming, hasMore, nextCursor]
+      required: [today, items, tracksAnything, recommendations]
       properties:
-        activities:
+        today:
+          type: string
+          format: date
+          description: In the user's time zone.
+        items:
           type: array
+          description: In display order.
           items:
-            type: object
-            additionalProperties: true
-        upcoming:
+            oneOf:
+              - type: object
+                required: [kind, content, episode, watched]
+                properties:
+                  kind:
+                    const: today
+                  content:
+                    $ref: "#/components/schemas/TMDBContent"
+                  episode:
+                    description: What a tick marks. Null when unknown or watched.
+                    anyOf:
+                      - type: object
+                        required: [season, episode]
+                        properties:
+                          season:
+                            type: integer
+                          episode:
+                            type: integer
+                      - type: "null"
+                  watched:
+                    type: boolean
+              - type: object
+                required: [kind, content, season]
+                properties:
+                  kind:
+                    const: newSeason
+                  content:
+                    $ref: "#/components/schemas/TMDBContent"
+                  season:
+                    type: integer
+              - type: object
+                required: [kind, content, like]
+                properties:
+                  kind:
+                    const: recommendation
+                  content:
+                    $ref: "#/components/schemas/TMDBContent"
+                  like:
+                    type: [string, "null"]
+                    description: The name of the user's title it is like.
+        tracksAnything:
+          type: boolean
+        recommendations:
+          type: string
+          enum: [ready, due, missing]
+    ActivityTimelineResponse:
+      type: object
+      required: [activities, hasMore, nextCursor]
+      properties:
+        activities:
           type: array
           items:
             type: object
@@ -2574,6 +2628,61 @@ paths:
             application/json:
               schema:
                 $ref: "#/components/schemas/ErrorResponse"
+  /api/for-you:
+    get:
+      tags: [ForYou]
+      summary: Get what the user could watch now
+      security:
+        - cookieAuth: []
+      responses:
+        "200":
+          description: The grid
+          content:
+            application/json:
+              schema:
+                $ref: "#/components/schemas/ForYouResponse"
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
+  /api/for-you/recommendations:
+    post:
+      tags: [ForYou]
+      summary: Recalculate the user's recommendations if they are due
+      description: Answers when it has finished, which takes several seconds.
+      security:
+        - cookieAuth: []
+      responses:
+        "200":
+          description: Whether they were updated
+          content:
+            application/json:
+              schema:
+                type: object
+                required: [updated]
+                properties:
+                  updated:
+                    type: boolean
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
   /api/cron/releases:
     get:
       tags: [Cron]
````

Change `docs/database/schema.md`:

````diff
diff --git a/docs/database/schema.md b/docs/database/schema.md
index 9a58194..282cdbb 100644
--- a/docs/database/schema.md
+++ b/docs/database/schema.md
@@ -39,6 +39,7 @@ erDiagram
   lists ||--o{ activity_feed : referenced_by
 
   users ||--o{ series_finale : recaps
+  users ||--o| user_recommendations : suggested
 ```
 
 `tmdb_cache`, `tmdb_episode_runtime`, `tmdb_season_fetch`, `title_releases` and `episode_releases` are global caches with no foreign keys.
@@ -144,6 +145,17 @@ Cached recommendations for a list, stored as JSON.
 - Notes:
   - `items_updated_at` allows invalidation when list membership changes.
 
+### user_recommendations
+
+The titles suggested to a user on the homepage, one row per user. See [for-you.md](../domain/for-you.md#recommendations).
+
+- Columns:
+  - `user_id` (uuid, PK, FK → users.id, cascade delete)
+  - `items` (jsonb, default `[]`; best first, array of `{ tmdbId, contentType, like }`, where `like` is a title key or null)
+  - `source_count` (int, default `0`): how many titles it was made from
+  - `computed_at` (timestamptz, optional): when the calculation behind `items` started; null until one has finished
+  - `claimed_at` (timestamptz, required): when the latest calculation started
+
 ### user_content_status
 
 Per-user watch status for a piece of content.
````

Change `docs/domain/activity.md`:

````diff
diff --git a/docs/domain/activity.md b/docs/domain/activity.md
index 51d6796..4131731 100644
--- a/docs/domain/activity.md
+++ b/docs/domain/activity.md
@@ -2,10 +2,7 @@
 
 The activity domain provides a user-visible timeline of notable events (status changes, episode progress, list collaboration/actions, profile import, and passkey lifecycle events).
 
-It consists of two related concepts returned together:
-
-- **Activities**: persisted rows in the `activity_feed` table (write-once in normal operation; rows can still be removed via cascading deletes when a user or list is deleted).
-- **Upcoming**: computed “what should you watch today?” entries derived from schedules, returned alongside activities for UI convenience.
+Activities are persisted rows in the `activity_feed` table (write-once in normal operation; rows can still be removed via cascading deletes when a user or list is deleted).
 
 Primary references:
 
@@ -84,10 +81,9 @@ Although the DB stores `activityType` as a string, UI rendering is keyed off the
 
 ## Read Model: Timeline Response
 
-The timeline endpoint returns a combined response:
+The timeline endpoint returns:
 
 - `activities`: persisted activity feed items
-- `upcoming`: computed schedule-based items for “today”
 - `hasMore` / `nextCursor`: cursor pagination for activities
 
 See [types.ts](../../src/lib/activity/types.ts).
@@ -148,23 +144,11 @@ The timeline query lives in [listActivityTimeline](../../src/lib/activity/servic
 
 Collaborator user profiles are hydrated by a secondary query for `users` matching the collected `collaborators` IDs.
 
-## Upcoming (Schedule-Derived) Items
-
-The `upcoming` field is not stored in `activity_feed`. It is computed during timeline reads in [service.ts](../../src/lib/activity/service.ts):
-
-- Determines “today” as a day-of-week (`0..6`) using the requesting user’s timezone, falling back to the server’s `getDay()` only if the formatted weekday name is unrecognised.
-- Loads rows from `show_schedules` for that day, inner-joined to `user_content_status` for `contentType="tv"` — a scheduled show with no status row does not appear.
-- **Excludes shows the user is caught up on**: `isCaughtUp` ([progress.ts](../../src/lib/releases/progress.ts)) reads the show’s stored episodes. When every aired one is ticked and the next is dated after today, the show stays out of “upcoming” until that episode airs, instead of nagging every scheduled day about an episode that does not exist yet. A show with no stored dates always qualifies.
-- Excludes shows that already had an episode watched “today”, compared in the user’s timezone (`DATE(watched_at AT TIME ZONE tz) = DATE(now() AT TIME ZONE tz)`). This query only runs when at least one candidate survived the filter above.
-- Hydrates content details using cached TMDB data, with a per-show `getCachedContent` fallback if the bulk fetch throws.
-
-This keeps schedules lightweight while making “what’s up next” available anywhere the activity feed is shown.
-
 ## UI Integration
 
 The activity UI is split into:
 
-- Dashboard widget: [ActivityFeed.tsx](../../src/components/activity/ActivityFeed.tsx) (fetches `/api/activity` with `limit=5` on small screens and `limit=10` on `md+`)
+- Dashboard widget: [ActivityFeed.tsx](../../src/components/activity/ActivityFeed.tsx) (fetches 10 entries, shows 5 on small screens, and nothing at all when there are none)
 - Full timeline page: [activity/page.tsx](../../src/app/%28authenticated%29/%28shell%29/activity/page.tsx) + [ActivityTimelineClient.tsx](../../src/components/activity/ActivityTimelineClient.tsx) (infinite pagination using `nextCursor`)
 - Entry rendering: [ActivityEntry.tsx](../../src/components/activity/ActivityEntry.tsx)
   - Converts `activityType + metadata` into human-readable text
@@ -191,9 +175,8 @@ sequenceDiagram
 
   Writer->>DB: Insert activity_feed row (best-effort)
   UI->>API: GET /api/activity?limit=...&cursor=...
-  API->>Reader: listActivityTimeline(userId, timezone, input)
+  API->>Reader: listActivityTimeline(userId, input)
   Reader->>DB: Query activity_feed + hydrate collaborators
-  Reader->>DB: Query schedules (upcoming)
-  Reader-->>API: { activities, upcoming, hasMore, nextCursor }
+  Reader-->>API: { activities, hasMore, nextCursor }
   API-->>UI: JSON response
 ```
````

Create `docs/domain/for-you.md`:

````markdown
# For You Domain

The grid at the top of the homepage: today’s scheduled shows, then new seasons, then recommendations.

## Primary References

- What is in the grid: [for-you/service.ts](../../src/lib/for-you/service.ts), [types.ts](../../src/lib/for-you/types.ts)
- A user’s recommendations: [recommendations/for-user.ts](../../src/lib/recommendations/for-user.ts)
- The engine shared with lists: [recommendations/engine.ts](../../src/lib/recommendations/engine.ts)
- The page: [ForYou.tsx](../../src/components/for-you/ForYou.tsx)

## The Grid

`GET /api/for-you` returns items in display order. “Today” is the date in the user’s time zone, and a title appears once, in the first group it fits.

1. **Today’s shows:** scheduled for this weekday, and Watching or Planning. A show whose next episode is not out is left out. See [releases.md](./releases.md#the-next-episode). Shows with an episode ticked today are `watched` and sort last.
2. **New seasons:** season 2 or later of a show being watched, started in the last 30 days, with nothing ticked in it.
3. **Recommendations:** the stored set, without anything the user now tracks, until there are 12 items. Only recommendations are limited.

It reads `tmdb_cache` as stored. TMDB is asked only for a title with no row, and one that fails is left out.

After a tick the page updates its own copy instead of reloading. Completing a show deletes its schedule, so a reload would drop the card the user has just ticked.

## Recommendations

One set per user in `user_recommendations`, made from every title that is not Dropped. Nothing with any status is ever suggested.

Calculating one takes several seconds and over a hundred TMDB requests, so nothing waits for it. The grid says whether a set is `ready`, `due` or `missing`, and the page then calls `POST /api/for-you/recommendations`:

- **missing:** placeholders show, and the grid reloads when it finishes
- **due:** the old set stays on screen, and the new one appears on the next load

`isDue()` decides: no set yet, 7 days old, or a day old with a status changed since. A set made from fewer than 10 titles only has to be 10 minutes old, so a new user is not stuck with suggestions from their first title.

Claiming `claimed_at` in one statement stops two calculations at once and spaces out retries by 5 minutes. A failure keeps the old set.

### Compared With Lists

Both use `recommend()`. Lists look for titles matching all of the top cast, genres or keywords. Over a whole catalogue that finds almost nothing, so For You accepts any of them. It also ranks shows and films apart and takes them in turn, because scores grow with the number of titles tracked and the commoner type would fill the grid.

### “Like Severance”

The title the user has started or finished that shares most with the suggestion. They must share a keyword or cast member. Otherwise, or when the two have the same name, the strip says “Recommended”.
````

Change `docs/domain/lists.md`:

````diff
diff --git a/docs/domain/lists.md b/docs/domain/lists.md
index 448ed05..d078a16 100644
--- a/docs/domain/lists.md
+++ b/docs/domain/lists.md
@@ -7,7 +7,7 @@ Primary references:
 - Service: [lists/service.ts](../../src/lib/lists/service.ts)
 - Types: [lists/types.ts](../../src/lib/lists/types.ts)
 - API routes: [app/api/lists](../../src/app/api/lists)
-- Recommendations engine: [lists/recommendations.ts](../../src/lib/lists/recommendations.ts)
+- Recommendations: [lists/recommendations.ts](../../src/lib/lists/recommendations.ts), on the engine shared with [For You](./for-you.md) in [recommendations/engine.ts](../../src/lib/recommendations/engine.ts)
 - Recommendations UI: [ListRecommendations](../../src/components/lists/ListRecommendations.tsx)
 - Sync helpers (status): [syncStatusToCollaborators](../../src/lib/activity/activityUtils.ts)
 - Sync helpers (schedules): [schedules/service.ts](../../src/lib/schedules/service.ts)
````

Change `docs/domain/releases.md`:

````diff
diff --git a/docs/domain/releases.md b/docs/domain/releases.md
index aac3977..5225eab 100644
--- a/docs/domain/releases.md
+++ b/docs/domain/releases.md
@@ -8,6 +8,7 @@ When things come out: the data behind the release calendar, and the one place th
 - Fetching and storing: [refresh.ts](../../src/lib/releases/refresh.ts)
 - Which titles are due: [followed.ts](../../src/lib/releases/followed.ts)
 - Returning shows: [returning.ts](../../src/lib/releases/returning.ts)
+- A show’s next episode: [next-episode.ts](../../src/lib/releases/next-episode.ts)
 - The daily job: [job.ts](../../src/lib/releases/job.ts), [cron/releases/route.ts](../../src/app/api/cron/releases/route.ts), [vercel.json](../../vercel.json)
 - The calendar: [calendar/service.ts](../../src/lib/calendar/service.ts), [entries.ts](../../src/lib/calendar/entries.ts), [CalendarClient.tsx](../../src/components/calendar/CalendarClient.tsx)
 
@@ -51,6 +52,12 @@ Titles nobody has fetched yet are also fetched on demand, 20 per calendar reques
 
 The completion day is `user_content_status.updated_at`. Marking the show completed again therefore sticks until another episode airs. Paused, planning and dropped shows never move, and the change is not synced to list members.
 
+## The Next Episode
+
+`nextEpisode()` says what marking the next episode watched would tick, from stored dates alone. It must follow the same rule as `markNextEpisodeWatched`, which asks TMDB: the first episode after the latest ticked, or S1E1. [next-episode.dbtest.ts](../../src/lib/releases/next-episode.dbtest.ts) runs every case through both.
+
+It answers `"unknown"` when the latest ticked episode is in a season too old to be stored.
+
 ## Tests
 
 The SQL is tested against a real Postgres with `pnpm test:db`. See [testing](../testing/overview.md#database-tests).
````

Change `docs/domain/schedules.md`:

````diff
diff --git a/docs/domain/schedules.md b/docs/domain/schedules.md
index 26e335f..58438d3 100644
--- a/docs/domain/schedules.md
+++ b/docs/domain/schedules.md
@@ -1,6 +1,6 @@
 # Schedules Domain
 
-Schedules let users assign TV shows to days of the week. The app uses those assignments to surface “upcoming” watch suggestions (e.g., “it’s Monday—watch the next episode of X”) and to keep shared-list collaborators in sync when list sync is enabled.
+Schedules let users assign TV shows to days of the week. The app uses those assignments to lead the homepage with the day’s shows and to keep shared-list collaborators in sync when list sync is enabled.
 
 Primary references:
 
@@ -12,7 +12,7 @@ Primary references:
 Secondary references:
 
 - UI: [ScheduleManager.tsx](../../src/components/content/ScheduleManager.tsx)
-- Activity “upcoming” producer: [activity/service.ts](../../src/lib/activity/service.ts)
+- Today’s shows on the homepage: [for-you/service.ts](../../src/lib/for-you/service.ts)
 - Status domain cleanup: [content-status/service.ts](../../src/lib/content-status/service.ts)
 - Episode domain cleanup: [episodeUtils.ts](../../src/lib/episodes/episodeUtils.ts)
 - Profile export/import (schedules): [profile/data/service.ts](../../src/lib/profile/data/service.ts)
@@ -143,19 +143,9 @@ Delete sync behavior (best-effort):
 
 Sync errors are caught and logged so they do not fail the initiating user’s request.
 
-## Upcoming Suggestions (Schedules → Activity)
+## Today’s Shows
 
-Schedules feed the “upcoming” section of the activity feed. The activity service:
-
-- Computes “today” based on the user’s configured timezone (not the server timezone)
-- Selects the user’s scheduled shows for the computed day-of-week, inner-joined to `user_content_status` for `contentType="tv"`
-- Filters out any show the user is caught up on — every aired episode ticked and the next one dated after today — until that episode airs
-- Filters out any show where the user has already watched an episode “today” in that timezone
-- Hydrates show details from the TMDB cache and returns `UpcomingActivity[]`
-
-See [activity.md](./activity.md) for the exact filter order.
-
-In the UI, upcoming suggestions render as cards at the top of the activity feed and typically offer a one-click action to mark the “next episode” watched.
+The homepage’s For You grid starts with the shows scheduled for today in the user’s time zone. See [for-you.md](./for-you.md).
 
 ## UI Integration
 
@@ -189,6 +179,6 @@ flowchart LR
 
   DB --> Svc --> API --> UI
 
-  DB --> ActSvc[src/lib/activity/service.ts]
-  ActSvc --> UI2[Activity Feed (Upcoming)]
+  DB --> ForYou[src/lib/for-you/service.ts]
+  ForYou --> UI2[For You]
 ```
````

Delete `public/help/tracking/upcoming-activity.png`:

```bash
git rm 'public/help/tracking/upcoming-activity.png'
```

- [ ] **Step 2: Check the links**

Run: `pnpm vitest run src/lib/help`
Expected: PASS. "has no dead internal links" covers the new article.

- [ ] **Step 3: Commit**

```bash
git add -A && git commit -m "docs: describe For You" -m "Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"
```

---

### Task 9: Check the whole thing

**Files:** none expected. Fix what the checks find, each fix with a test.

**Interfaces:** Consumes everything above.

- [ ] **Step 1: Run every suite, side by side**

```bash
pnpm typecheck & pnpm lint:ci & pnpm vitest run --shard=1/2 & pnpm vitest run --shard=2/2 & pnpm test:db & wait
```

Then `DATABASE_URL="postgresql://ci:ci@localhost:5432/ci" pnpm build`. Expected: all pass, and the build lists `/api/for-you` and `/api/for-you/recommendations`.

- [ ] **Step 2: Run the end-to-end suite**

Needs Task 1 merged, or on this branch. First check that nothing listens on 3100 and nobody else is using the container on 5433. Then run `pnpm e2e:all`, passing `TMDB_API_KEY` from a file without printing it. If it cannot run, say so plainly.

- [ ] **Step 3: Check the page by eye**

Use a migrated database of your own whose name ends in `_test`, and the built app with a real TMDB key. Add a user who tracks about 15 titles with several scheduled for today's weekday, one of them already ticked today, and one show with a season that started last week. At 390, 640, 820 and 1280px compare with the mockups:

- the first visit: placeholders, then the first set, within about 15 seconds
- the order, each strip, and 4, 6, 8 or 12 cards before Show All
- Show All, then Show Less from the bottom of the grid, which returns to the heading
- a tick by mouse, by touch and by keyboard. The card moves only once its message has gone, and focus stays on it
- a tick that fails, and one that finishes a show
- a suggestion given a status in its dialog, which is gone after closing
- a new user, who sees neither Activity nor a date
- no sideways scroll, and no new errors in the console

A full-page screenshot restarts the cards' fade-in and shows some of them blank. Set a tall window instead.

- [ ] **Step 4: Tidy up**

Stop only the app and container this work started (`podman rm -f watchthis-homepage-pg`), and remove its track worktrees.

## Before release (for Ben)

1. PR #71 is live and its daily job has run. Without release dates, new seasons do not appear and today's shows mostly say just "Today".
2. Apply the migration before the deploy. It only adds a table, so the running version is unaffected.
3. Deploy. There is nothing to run by hand and no new environment variable.
