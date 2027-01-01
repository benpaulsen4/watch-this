# Discover Filters Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. Tasks run in the waves below, with two agents at once.

**Goal:** Give Discover filters that are always in reach and work for shows, films and both together.

**Architecture:** The filters are one plain object, read from and written to the page's address by shared code. The browser sends the same values to `GET /api/tmdb/discover`, where a service turns them into one TMDB request per type and merges the two. The page is a desktop bar, a phone dialog and the results.

**Tech Stack:** Next.js 16 (app router), React 19.2, TanStack Query 5, react-aria-components, Tailwind 4, Drizzle and Postgres, Vitest and Testing Library.

**Spec:** `docs/superpowers/specs/2027-01-01-discover-filters-design.md`

## Global Constraints

- No new dependencies, no migration and no new environment variables.
- What list recommendations and For You send to TMDB must not change. `src/lib/recommendations/*.test.ts` and `src/lib/lists/recommendations*.test.ts` pass unedited.
- Code runs on Node 24. CI uses it.
- Exact wording: "On My Services", "Choose Your Services", "Matches any you pick", "Filters · 3", "Show Results", "Clear All", "Nothing matches those filters", "Remove one or two and try again.", "Couldn't load titles", "Try Again", "Popular", "Top Rated", "Newest".
- "Today" and "this year" are in the user's own time zone.
- Desktop starts at Tailwind's `md` (768px).
- Comments are concise, add something the code does not say, and do not describe state that goes stale.
- Never print or commit the TMDB credential, and strip it from any log you read.
- Commit messages end with `Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>`.

## Running the tasks in parallel

| Wave | Track A | Track B |
| --- | --- | --- |
| 1 | Task 1 | Task 2 |
| 2 | Task 3 | Task 4 |
| 3 | Task 5 | |
| 4 | Task 6 | |

- Tracks in a wave change no common files and need nothing from each other. A wave starts when the one before it is merged and passing.
- Give track B its own worktree and branch, made from the current tip of `discover-filters`, and run `pnpm install` there.
- After a wave, cherry-pick track B onto `discover-filters`. Then run `pnpm typecheck`, `pnpm lint:ci`, `pnpm test` and `pnpm test:db` once on the result.
- Only Task 6 starts the app or uses the end-to-end database.

### Before starting

PR #82 renames `TMDB_API_KEY` to `TMDB_ACCESS_TOKEN` and edits `src/lib/tmdb/client.ts` and its tests. If it has merged, merge `master` into this branch first and use the new name in Task 3's `client.test.ts`. Its `lastQuery` helper deletes `api_key`, which is then no longer needed.

### Database

Database tests empty their tables, so use a container of your own:

```bash
podman run -d --rm --name watchthis-discover-pg -e POSTGRES_PASSWORD=test \
  -e POSTGRES_DB=discover_test -p 127.0.0.1:5440:5432 docker.io/library/postgres:17
until podman exec watchthis-discover-pg pg_isready -h 127.0.0.1 -q; do sleep 0.5; done
export TEST_DATABASE_URL="postgresql://postgres:test@localhost:5440/discover_test?sslmode=disable"
```

Leave every other container alone. Stop this one when done.

## How this plan was checked

The code below was written and run in a throwaway copy of the repo, then copied here by script. After each of Tasks 1 to 5 in turn, types, lint and every unit test passed. At the end, so did the 108 database tests. The page was then tried in Chromium at 390, 820, 1100 and 1280px against the real TMDB.

Code marked `diff` is a change to the file as it is after the tasks before it.

---

### Task 1: The filters

**Files:**
- Create: `src/lib/discover/genres.ts`, `src/lib/discover/filters.ts`
- Test: `src/lib/discover/filters.test.ts`

**Interfaces:**
- Produces: `GENRES`, `GENRE_KEYS`, `GenreKey`, `genreId(genre, type)`, `genresFor(type)`; `DiscoverFilters`, `DiscoverType`, `DiscoverSort`, `DISCOVER_SORTS`, `NO_FILTERS`, `isReleased(value)`, `releasedOptions(year)`, `releasedLabel(value)`, `releasedRange(value, year)`, `withType(filters, type)`, `countFilters(filters)`, `readFilters(params)`, `filterParams(filters)`, `writeFilters(params, filters)`.

These files run in the browser and on the server, so they import nothing but each other.

- [ ] **Step 1: Write the failing test**

`src/lib/discover/filters.test.ts` (new):

```ts
import { describe, expect, it } from "vitest";

import {
  countFilters,
  type DiscoverFilters,
  NO_FILTERS,
  readFilters,
  releasedOptions,
  releasedRange,
  withType,
  writeFilters,
} from "./filters";
import { genresFor } from "./genres";

const read = (query: string) => readFilters(new URLSearchParams(query));
const write = (filters: Partial<DiscoverFilters>, from = "") =>
  writeFilters(new URLSearchParams(from), {
    ...NO_FILTERS,
    ...filters,
  }).toString();

describe("filters in the address", () => {
  const everything: DiscoverFilters = {
    type: "tv",
    genres: ["mystery", "sci-fi"],
    released: "2020s",
    services: true,
    sort: "rated",
  };
  const query =
    "type=tv&genre=mystery&genre=sci-fi&released=2020s&services=1&sort=rated";

  it("writes and reads every filter", () => {
    expect(write(everything)).toBe(query);
    expect(read(query)).toEqual(everything);
  });

  it("leaves defaults out", () => {
    expect(write({}, query)).toBe("");
    expect(read("")).toEqual(NO_FILTERS);
  });

  it("keeps other parameters", () => {
    expect(write({ type: "movie" }, "q=dune&type=tv")).toBe("q=dune&type=movie");
  });

  it.each([
    "type=books&sort=title&services=yes",
    "genre=18&genre=&released=soon",
    "released=199s",
    "released=1850",
    "type=tv&genre=horror",
  ])("ignores what it does not know in %s", (bad) => {
    expect({ ...read(bad), type: "all" }).toEqual(NO_FILTERS);
  });

  it("ignores a repeated genre", () => {
    expect(read("genre=drama&genre=drama").genres).toEqual(["drama"]);
  });
});

describe("genres by type", () => {
  it("lists only what the type has", () => {
    expect(genresFor("all")).toHaveLength(20);
    expect(genresFor("tv")).not.toContain("horror");
    expect(genresFor("tv")).toContain("reality");
    expect(genresFor("movie")).not.toContain("kids");
    expect(genresFor("movie")).toContain("history");
  });

  it("drops a genre the new type lacks", () => {
    const filters: DiscoverFilters = {
      ...NO_FILTERS,
      genres: ["action", "horror"],
    };
    expect(withType(filters, "tv").genres).toEqual(["action"]);
    expect(withType(filters, "movie").genres).toEqual(["action", "horror"]);
  });
});

describe("released", () => {
  it.each([
    [2027, ["2027", "2026", "2020s", "2010s", "2000s", "1990s", "1980s", "older"]],
    [2030, ["2030", "2029", "2030s", "2020s", "2010s", "2000s", "1990s", "older"]],
  ])("offers in %i", (year, options) => {
    expect(releasedOptions(year)).toEqual(options);
  });

  it.each([
    ["2026", { from: "2026-01-01", to: "2026-12-31" }],
    ["1990s", { from: "1990-01-01", to: "1999-12-31" }],
    ["older", { to: "1979-12-31" }],
  ])("covers %s", (released, range) => {
    expect(releasedRange(released, 2027)).toEqual(range);
  });
});

it("counts each genre, and not the type", () => {
  expect(
    countFilters({
      ...NO_FILTERS,
      type: "tv",
      genres: ["drama", "war"],
      released: "older",
      services: true,
    }),
  ).toBe(4);
});
```

- [ ] **Step 2: Run it to see it fail**

Run: `pnpm exec vitest run src/lib/discover`
Expected: FAIL, cannot resolve `./filters`

- [ ] **Step 3: Write the genres and the filters**

`src/lib/discover/genres.ts` (new):

```ts
interface Genre {
  label: string;
  /** TMDB's ids. Left out where it has no such genre for the type. */
  movie?: number;
  tv?: number;
}

/** Keyed by the name used in the address. */
export const GENRES = {
  action: { label: "Action", movie: 28, tv: 10759 },
  adventure: { label: "Adventure", movie: 12, tv: 10759 },
  animation: { label: "Animation", movie: 16, tv: 16 },
  comedy: { label: "Comedy", movie: 35, tv: 35 },
  crime: { label: "Crime", movie: 80, tv: 80 },
  documentary: { label: "Documentary", movie: 99, tv: 99 },
  drama: { label: "Drama", movie: 18, tv: 18 },
  family: { label: "Family", movie: 10751, tv: 10751 },
  fantasy: { label: "Fantasy", movie: 14, tv: 10765 },
  history: { label: "History", movie: 36 },
  horror: { label: "Horror", movie: 27 },
  kids: { label: "Kids", tv: 10762 },
  music: { label: "Music", movie: 10402 },
  mystery: { label: "Mystery", movie: 9648, tv: 9648 },
  reality: { label: "Reality", tv: 10764 },
  romance: { label: "Romance", movie: 10749 },
  "sci-fi": { label: "Sci-Fi", movie: 878, tv: 10765 },
  thriller: { label: "Thriller", movie: 53 },
  war: { label: "War", movie: 10752, tv: 10768 },
  western: { label: "Western", movie: 37, tv: 37 },
} satisfies Record<string, Genre>;

export type GenreKey = keyof typeof GENRES;

export const GENRE_KEYS = Object.keys(GENRES) as GenreKey[];

/** TMDB's id for a genre, or undefined if the type has no such genre. */
export const genreId = (
  genre: GenreKey,
  type: "movie" | "tv",
): number | undefined => (GENRES[genre] as Genre)[type];

export const genresFor = (type: "all" | "movie" | "tv"): GenreKey[] =>
  type === "all"
    ? GENRE_KEYS
    : GENRE_KEYS.filter((genre) => genreId(genre, type) !== undefined);
```

`src/lib/discover/filters.ts` (new):

```ts
import { GENRE_KEYS, type GenreKey, genresFor } from "./genres";

export const DISCOVER_SORTS = ["popular", "rated", "newest"] as const;

export type DiscoverType = "all" | "movie" | "tv";
export type DiscoverSort = (typeof DISCOVER_SORTS)[number];

export interface DiscoverFilters {
  type: DiscoverType;
  /** Matches any of them. Empty for every genre. */
  genres: GenreKey[];
  /** A year, a decade such as "1990s", or "older". */
  released: string | null;
  /** Only what the user's saved streaming services include. */
  services: boolean;
  sort: DiscoverSort;
}

export const NO_FILTERS: DiscoverFilters = {
  type: "all",
  genres: [],
  released: null,
  services: false,
  sort: "popular",
};

const DECADES_OFFERED = 5;

const decadeOf = (year: number) => year - (year % 10);

export const isReleased = (value: string) =>
  /^((19|20)\d\d|(19|20)\d0s|older)$/.test(value);

/** This year, last year, five decades, then everything before them. */
export function releasedOptions(thisYear: number): string[] {
  const decade = decadeOf(thisYear);
  return [
    String(thisYear),
    String(thisYear - 1),
    ...Array.from({ length: DECADES_OFFERED }, (_, i) => `${decade - 10 * i}s`),
    "older",
  ];
}

export const releasedLabel = (released: string) =>
  released === "older" ? "Older" : released;

/** The first and last days it covers, as YYYY-MM-DD. */
export function releasedRange(
  released: string,
  thisYear: number,
): { from?: string; to: string } {
  if (released === "older") {
    const firstDecade = decadeOf(thisYear) - 10 * (DECADES_OFFERED - 1);
    return { to: `${firstDecade - 1}-12-31` };
  }
  const year = Number(released.slice(0, 4));
  const last = released.endsWith("s") ? year + 9 : year;
  return { from: `${year}-01-01`, to: `${last}-12-31` };
}

/** Changes the type, dropping any genre it does not have. */
export function withType(
  filters: DiscoverFilters,
  type: DiscoverType,
): DiscoverFilters {
  const available = genresFor(type);
  return {
    ...filters,
    type,
    genres: filters.genres.filter((genre) => available.includes(genre)),
  };
}

/** How many filters are on, each genre counting once. Type is always in view. */
export const countFilters = ({
  genres,
  released,
  services,
}: DiscoverFilters) => genres.length + (released ? 1 : 0) + (services ? 1 : 0);

/** Anything unknown is ignored. */
export function readFilters(params: URLSearchParams): DiscoverFilters {
  const type = params.get("type");
  const sort = params.get("sort");
  const released = params.get("released");
  const picked = params.getAll("genre");
  return withType(
    {
      type: "all",
      genres: GENRE_KEYS.filter((genre) => picked.includes(genre)),
      released: released && isReleased(released) ? released : null,
      services: params.get("services") === "1",
      sort: DISCOVER_SORTS.find((known) => known === sort) ?? "popular",
    },
    type === "movie" || type === "tv" ? type : "all",
  );
}

/** Values for the address and the API. Defaults are left out. */
export function filterParams(filters: DiscoverFilters) {
  return {
    type: filters.type === "all" ? undefined : filters.type,
    genre: filters.genres.length ? filters.genres : undefined,
    released: filters.released ?? undefined,
    services: filters.services ? ("1" as const) : undefined,
    sort: filters.sort === "popular" ? undefined : filters.sort,
  };
}

/** A copy of `params` with these filters, and everything else as it was. */
export function writeFilters(
  params: URLSearchParams,
  filters: DiscoverFilters,
): URLSearchParams {
  const next = new URLSearchParams(params);
  for (const [key, value] of Object.entries(filterParams(filters))) {
    next.delete(key);
    for (const item of [value ?? []].flat()) next.append(key, item);
  }
  return next;
}
```

- [ ] **Step 4: Run the test**

Run: `pnpm exec vitest run src/lib/discover`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/lib/discover
git commit -m "feat: describe Discover's filters

Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"
```

### Task 2: A shared type filter, and a card that hydrates late

**Files:**
- Move: `src/components/calendar/CalendarFilter.tsx` to `src/components/content/TypeFilter.tsx`
- Modify: `src/components/calendar/CalendarClient.tsx`, `src/components/calendar/CalendarEmptyState.tsx`, `src/components/content/ContentCard.tsx`
- Test: `src/components/content/ContentCard.test.tsx`

**Interfaces:**
- Produces: `TypeFilter({ value, onChange })` and `TypeFilterValue` (`"all" | "tv" | "movie"`), from `@/components/content/TypeFilter`.

The card fix belongs here because Task 5 exposes it. React Aria gives every card with the same long-press hint one shared element. Discover will open without waiting for TMDB's genre lists, so its Trending cards can hydrate after the main grid has mounted. They then find that element already there, and do not match the server's HTML.

- [ ] **Step 1: Write the failing test**

The order matters: the server's HTML is made before any card exists.

`src/components/content/ContentCard.test.tsx`:

```diff
@@ -3,4 +3,6 @@ import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-libra
 import userEvent from "@testing-library/user-event";
 import { Star } from "lucide-react";
+import { hydrateRoot } from "react-dom/client";
+import { renderToString } from "react-dom/server";
 import type { Mock } from "vitest";
 import { afterEach,beforeEach, describe, expect, it, vi } from "vitest";
@@ -52,4 +54,30 @@ function longPress(el: HTMLElement, pointerType = "touch") {
 }
 
+it("hydrates after other cards have mounted", async () => {
+  const card = (tmdbId: number) => (
+    <QueryClientProvider client={setupQueryClient()}>
+      <ContentCard
+        content={{ tmdbId, contentType: "tv", title: "A", releaseDate: "", voteAverage: 0, voteCount: 0 } as TMDBContent}
+      />
+    </QueryClientProvider>
+  );
+  const container = document.body.appendChild(document.createElement("div"));
+  container.innerHTML = renderToString(card(2));
+  render(card(1));
+  const reported = vi.spyOn(console, "error").mockImplementation(() => {});
+
+  const root = await act(async () =>
+    hydrateRoot(container, card(2)),
+  );
+
+  expect(container.querySelector("[data-morph=card]")).toHaveAttribute(
+    "aria-describedby",
+  );
+  expect(reported).not.toHaveBeenCalled();
+  reported.mockRestore();
+  act(() => root.unmount());
+  container.remove();
+});
+
 describe("ContentCard", () => {
   let fetchMock: Mock<typeof fetch>;
```

- [ ] **Step 2: Run it to see it fail**

Run: `pnpm exec vitest run src/components/content/ContentCard.test.tsx -t "hydrates after"`
Expected: FAIL, the element has no `aria-describedby`

- [ ] **Step 3: Leave the hint out until the card has hydrated**

`src/components/content/ContentCard.tsx`:

```diff
@@ -4,5 +4,5 @@ import { useMutation } from "@tanstack/react-query";
 import { Check, type LucideIcon, Play, Star } from "lucide-react";
 import { forwardRef, useEffect, useRef, useState } from "react";
-import { mergeProps, useLongPress, usePress } from "react-aria";
+import { mergeProps, useIsSSR, useLongPress, usePress } from "react-aria";
 
 import { useFollowedState } from "@/hooks/useFollowedState";
@@ -233,4 +233,5 @@ const ContentCard = forwardRef<HTMLDivElement, ContentCardProps>(
     });
 
+    const isHydrating = useIsSSR();
     const { longPressProps } = useLongPress({
       pointerType: "touch",
@@ -239,6 +240,9 @@ const ContentCard = forwardRef<HTMLDivElement, ContentCardProps>(
         void handleQuickComplete();
       },
-      accessibilityDescription:
-        content.contentType === "movie"
+      // Cards share one element for this. A card hydrating after others have
+      // mounted would find it there, and not match what the server sent.
+      accessibilityDescription: isHydrating
+        ? undefined
+        : content.contentType === "movie"
           ? "Long press to mark as watched"
           : "Long press to mark the next episode watched",
```

- [ ] **Step 4: Move the filter**

```bash
git mv src/components/calendar/CalendarFilter.tsx src/components/content/TypeFilter.tsx
```

Rename `CalendarFilter` to `TypeFilter`, `CalendarFilterValue` to `TypeFilterValue` and `CalendarFilterProps` to `TypeFilterProps`, in it and in the calendar.

`src/components/content/TypeFilter.tsx` afterwards:

```tsx
"use client";

import {
  SelectionIndicator,
  ToggleButton,
  ToggleButtonGroup,
} from "react-aria-components";

export type TypeFilterValue = "all" | "tv" | "movie";

const OPTIONS: { value: TypeFilterValue; label: string }[] = [
  { value: "all", label: "All" },
  { value: "tv", label: "Shows" },
  { value: "movie", label: "Movies" },
];

interface TypeFilterProps {
  value: TypeFilterValue;
  onChange: (value: TypeFilterValue) => void;
}

export function TypeFilter({ value, onChange }: TypeFilterProps) {
  return (
    <ToggleButtonGroup
      aria-label="Show"
      selectionMode="single"
      disallowEmptySelection
      selectedKeys={[value]}
      onSelectionChange={(keys) => {
        const [key] = keys;
        if (key) onChange(key as TypeFilterValue);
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
```

`src/components/calendar/CalendarClient.tsx`:

```diff
@@ -13,4 +13,5 @@ import {
 
 import { ContentDetailsModal } from "@/components/content/ContentDetailsModal";
+import { TypeFilter, type TypeFilterValue } from "@/components/content/TypeFilter";
 import { PageHeading } from "@/components/shell/PageHeading";
 import { Button } from "@/components/ui/Button";
@@ -30,5 +31,4 @@ import { cn } from "@/lib/utils";
 import { CalendarAgenda, dayId } from "./CalendarAgenda";
 import { CalendarEmptyState } from "./CalendarEmptyState";
-import { CalendarFilter, type CalendarFilterValue } from "./CalendarFilter";
 import { CalendarSkeleton } from "./CalendarSkeleton";
 import { formatDay, groupByMonth, monthOf } from "./days";
@@ -45,5 +45,5 @@ const PENDING_REFETCH_MS = 500;
 
 export function CalendarClient() {
-  const [filter, setFilter] = useState<CalendarFilterValue>("all");
+  const [filter, setFilter] = useState<TypeFilterValue>("all");
   const { data, isError, isFetching, refetch } = useQuery({
     queryKey: QUERY_KEY,
@@ -104,6 +104,6 @@ interface CalendarPageProps {
   /** The last request failed, so nothing more is coming for now. */
   failed: boolean;
-  filter: CalendarFilterValue;
-  onFilter: (filter: CalendarFilterValue) => void;
+  filter: TypeFilterValue;
+  onFilter: (filter: TypeFilterValue) => void;
 }
 
@@ -232,5 +232,5 @@ function CalendarPage({
   };
 
-  const changeFilter = (value: CalendarFilterValue) => {
+  const changeFilter = (value: TypeFilterValue) => {
     picked.clear();
     onFilter(value);
@@ -274,5 +274,5 @@ function CalendarPage({
             </Button>
             <div className="hidden sm:block">
-              <CalendarFilter value={filter} onChange={changeFilter} />
+              <TypeFilter value={filter} onChange={changeFilter} />
             </div>
           </>
@@ -280,5 +280,5 @@ function CalendarPage({
       />
       <div className="mb-6 sm:hidden">
-        <CalendarFilter value={filter} onChange={changeFilter} />
+        <TypeFilter value={filter} onChange={changeFilter} />
       </div>
```

`src/components/calendar/CalendarEmptyState.tsx`:

```diff
@@ -2,10 +2,9 @@ import { Calendar, type LucideIcon, Search, Ticket, Tv } from "lucide-react";
 import Link from "next/link";
 
+import type { TypeFilterValue } from "@/components/content/TypeFilter";
 import { Button } from "@/components/ui/Button";
 
-import type { CalendarFilterValue } from "./CalendarFilter";
-
 const EMPTY: Record<
-  CalendarFilterValue,
+  TypeFilterValue,
   { icon: LucideIcon; heading: string; hint: string }
 > = {
@@ -27,5 +26,5 @@ const EMPTY: Record<
 };
 
-export function CalendarEmptyState({ kind }: { kind: CalendarFilterValue }) {
+export function CalendarEmptyState({ kind }: { kind: TypeFilterValue }) {
   const { icon: Icon, heading, hint } = EMPTY[kind];
   return (
```

- [ ] **Step 5: Run the tests**

Run: `pnpm exec vitest run src/components/content src/components/calendar && pnpm typecheck`
Expected: PASS

- [ ] **Step 6: Commit**

```bash
git add src/components
git commit -m "refactor: share the type filter, and let cards hydrate late

Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"
```

### Task 3: Asking TMDB

**Files:**
- Create: `src/lib/discover/service.ts`, `src/lib/tmdb/limits.ts`
- Modify: `src/lib/tmdb/client.ts`
- Test: `src/lib/tmdb/client.test.ts`, `src/lib/discover/service.test.ts`, `src/lib/discover/service.dbtest.ts`

**Interfaces:**
- Consumes: everything from Task 1's `filters.ts` and `genreId`.
- Produces: `DiscoverParams` from the TMDB client, `TMDB_MAX_PAGE` (500), `getSavedServices(user)`, and `discover(user, filters, page): Promise<TMDBContentSearchResult>` where `user` is `Pick<User, "id" | "country" | "timezone">`.

`discoverMovies` and `discoverTVShows` are also used by recommendations. Keep `year` on `searchMovies` and `searchTVShows`: the end-to-end seeder uses it. The old Discover route still compiles and its tests still pass, but its genre and year filters do nothing until Task 5 replaces it.

- [ ] **Step 1: Pin what is sent today**

`src/lib/tmdb/client.test.ts`:

```diff
@@ -128,4 +128,69 @@ describe("discover", () => {
 });
 
+describe("what discover asks TMDB for", () => {
+  afterEach(() => {
+    vi.unstubAllEnvs();
+    vi.unstubAllGlobals();
+    vi.resetModules();
+  });
+
+  const setUp = async () => {
+    vi.stubEnv("TMDB_API_KEY", "test-key");
+    const fetchMock = vi.fn(async (_url: string) => Response.json({ results: [] }));
+    vi.stubGlobal("fetch", fetchMock);
+    vi.resetModules();
+    const { tmdbClient } = await import("./client");
+    const lastQuery = () => {
+      const { searchParams } = new URL(fetchMock.mock.lastCall![0]);
+      searchParams.delete("api_key");
+      return Object.fromEntries(searchParams);
+    };
+    return { tmdbClient, lastQuery };
+  };
+
+  // List recommendations and For You depend on this.
+  it("sends nothing it was not given", async () => {
+    const { tmdbClient, lastQuery } = await setUp();
+    const common = { page: "2", sort_by: "popularity.desc", with_keywords: "3,4" };
+
+    await tmdbClient.discoverMovies({ page: 2, withKeywords: [3, 4], withCast: [5, 6] });
+    expect(lastQuery()).toEqual({ ...common, with_cast: "5,6" });
+
+    await tmdbClient.discoverTVShows({ page: 2, withKeywords: [3, 4] });
+    expect(lastQuery()).toEqual(common);
+  });
+
+  it("sends dates, votes and services", async () => {
+    const { tmdbClient, lastQuery } = await setUp();
+    const params = {
+      released: { from: "1990-01-01", to: "1999-12-31" },
+      minVotes: 200,
+      services: { country: "AU", ids: [8, 337] },
+    };
+    const common = {
+      page: "1",
+      sort_by: "popularity.desc",
+      "vote_count.gte": "200",
+      watch_region: "AU",
+      with_watch_providers: "8|337",
+      with_watch_monetization_types: "flatrate|ads",
+    };
+
+    await tmdbClient.discoverMovies(params);
+    expect(lastQuery()).toEqual({
+      ...common,
+      "primary_release_date.gte": "1990-01-01",
+      "primary_release_date.lte": "1999-12-31",
+    });
+
+    await tmdbClient.discoverTVShows(params);
+    expect(lastQuery()).toEqual({
+      ...common,
+      "first_air_date.gte": "1990-01-01",
+      "first_air_date.lte": "1999-12-31",
+    });
+  });
+});
+
 describe("discover request options", () => {
   afterEach(() => {
```

- [ ] **Step 2: Check the pin against the current client**

Run: `pnpm exec vitest run src/lib/tmdb/client.test.ts`
Expected: "sends nothing it was not given" PASSES and "sends dates, votes and services" FAILS. If the first fails, stop: the pin is wrong.

- [ ] **Step 3: Write the service's failing tests**

`src/lib/discover/service.test.ts` (new):

```ts
// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { tmdbClient } from "@/lib/tmdb/client";

import { type DiscoverFilters, NO_FILTERS } from "./filters";
import { discover } from "./service";

const saved = vi.hoisted(() => ({ rows: [] as { id: number }[] }));

vi.mock("@/lib/db", async () => ({
  ...(await import("@/lib/db/schema")),
  db: { select: () => ({ from: () => ({ where: async () => saved.rows }) }) },
}));
vi.mock("@/lib/tmdb/client", () => ({
  tmdbClient: { discoverMovies: vi.fn(), discoverTVShows: vi.fn() },
}));
vi.mock("@/lib/content-status/service", () => ({
  mapAllWithContentStatus: async (titles: unknown[]) => titles,
}));

// Already 2027 in Brisbane.
const NOW = new Date("2026-12-31T20:00:00Z");
const user = { id: "u1", country: "AU", timezone: "Australia/Brisbane" };

const film = (id: number, date: string, rating: number, popularity: number) =>
  ({ id, title: "", release_date: date, vote_average: rating, popularity }) as any;
const show = (id: number, date: string, rating: number, popularity: number) =>
  ({ id, name: "", first_air_date: date, vote_average: rating, popularity }) as any;
const found = (results: any[], total_pages = 1) => ({
  page: 1,
  results,
  total_pages,
  total_results: results.length,
});

const ask = (filters: Partial<DiscoverFilters>, page = 1, as = user) =>
  discover(as, { ...NO_FILTERS, ...filters }, page);
const asked = () => ({
  films: vi.mocked(tmdbClient.discoverMovies).mock.lastCall?.[0],
  shows: vi.mocked(tmdbClient.discoverTVShows).mock.lastCall?.[0],
});

describe("discover", () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: NOW });
    saved.rows = [];
    vi.mocked(tmdbClient.discoverMovies).mockResolvedValue(
      found([film(1, "2020-01-01", 7, 50), film(2, "2024-01-01", 9, 10)], 3),
    );
    vi.mocked(tmdbClient.discoverTVShows).mockResolvedValue(
      found([show(3, "2022-01-01", 8, 30)], 900),
    );
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it.each([
    ["popular", [1, 3, 2]],
    ["rated", [2, 3, 1]],
    ["newest", [2, 3, 1]],
  ] as const)("merges both types by %s", async (sort, ids) => {
    const { results } = await ask({ sort });
    expect(results.map((title: any) => title.id)).toEqual(ids);
  });

  it("has as many pages as the longer list, up to TMDB's limit", async () => {
    expect((await ask({})).totalPages).toBe(500);
    expect((await ask({ type: "movie" })).totalPages).toBe(3);
  });

  it("asks for one type only when one is picked", async () => {
    await ask({ type: "tv" }, 4);
    expect(asked().films).toBeUndefined();
    expect(asked().shows).toMatchObject({ page: 4, match: "any" });
  });

  it("uses each type's own genre ids", async () => {
    await ask({ genres: ["sci-fi", "war", "horror"] });
    expect(asked().films!.withGenres).toEqual([878, 10752, 27]);
    expect(asked().shows!.withGenres).toEqual([10765, 10768]);
  });

  it("does not search a type with none of the genres", async () => {
    await ask({ genres: ["horror"] });
    expect(asked().films!.withGenres).toEqual([27]);
    expect(asked().shows).toBeUndefined();
  });

  it("puts unrated and unreleased titles out of the way", async () => {
    await ask({ sort: "rated" });
    expect(asked().films).toMatchObject({
      sortBy: "vote_average.desc",
      minVotes: 200,
      released: undefined,
    });

    await ask({ sort: "newest" });
    expect(asked().films).toMatchObject({
      sortBy: "primary_release_date.desc",
      minVotes: 10,
      released: { to: "2027-01-01" },
    });
    expect(asked().shows).toMatchObject({ sortBy: "first_air_date.desc" });
  });

  it.each([
    ["2027", "popular", { from: "2027-01-01", to: "2027-12-31" }],
    ["2027", "newest", { from: "2027-01-01", to: "2027-01-01" }],
    ["1990s", "newest", { from: "1990-01-01", to: "1999-12-31" }],
    ["older", "popular", { to: "1979-12-31" }],
  ] as const)("limits %s, sorted by %s", async (released, sort, range) => {
    await ask({ released, sort });
    expect(asked().films!.released).toEqual(range);
  });

  it("limits to saved services, and ignores the filter without any", async () => {
    await ask({ services: true });
    expect(asked().films!.services).toBeUndefined();

    saved.rows = [{ id: 8 }, { id: 337 }];
    await ask({ services: true });
    expect(asked().films!.services).toEqual({ country: "AU", ids: [8, 337] });
    await ask({});
    expect(asked().films!.services).toBeUndefined();
  });

  it("fails if either type does", async () => {
    vi.mocked(tmdbClient.discoverTVShows).mockRejectedValue(new Error("503"));
    await expect(ask({})).rejects.toThrow("503");
  });
});
```

`src/lib/discover/service.dbtest.ts` (new):

```ts
import { beforeEach, describe, expect, it } from "vitest";

import { db, userStreamingProviders } from "@/lib/db";
import { addUser, emptyDatabase } from "@/test/db/fixtures";

import { getSavedServices } from "./service";

describe("getSavedServices", () => {
  beforeEach(emptyDatabase);

  const save = (userId: string, providerId: number, region: string) =>
    db.insert(userStreamingProviders).values({ userId, providerId, region });

  it("returns only the user's own, for their current country", async () => {
    const userId = await addUser();
    await save(userId, 8, "AU");
    await save(userId, 337, "AU");
    await save(userId, 9, "US");
    await save(await addUser(), 350, "AU");

    const services = await getSavedServices({ id: userId, country: "au" });
    expect(services?.country).toBe("AU");
    expect(services?.ids.toSorted()).toEqual([337, 8]);
  });

  it("returns nothing with no country, or none saved for it", async () => {
    const userId = await addUser();
    await save(userId, 8, "AU");
    expect(await getSavedServices({ id: userId, country: null })).toBeUndefined();
    expect(await getSavedServices({ id: userId, country: "US" })).toBeUndefined();
  });
});
```

- [ ] **Step 4: Run them to see them fail**

Run: `pnpm exec vitest run src/lib/discover/service.test.ts`
Expected: FAIL, cannot resolve `./service`

- [ ] **Step 5: Extend the client, and write the service**

`src/lib/tmdb/client.ts`:

```diff
@@ -239,4 +239,45 @@ export interface RequestOptions {
 }
 
+export interface DiscoverParams {
+  page?: number;
+  sortBy?: string;
+  withGenres?: number[];
+  withKeywords?: number[];
+  /** Whether a title needs all of the ids in each list, or any one. */
+  match?: "all" | "any";
+  /** First and last days, as YYYY-MM-DD. For a show, of its first episode. */
+  released?: { from?: string; to?: string };
+  minVotes?: number;
+  /** On any of these services in this country, by subscription or with ads. */
+  services?: { country: string; ids: number[] };
+}
+
+// TMDB reads a comma as "and" and a pipe as "or".
+const separatorFor = ({ match }: Pick<DiscoverParams, "match">) =>
+  match === "any" ? "|" : ",";
+
+function discoverQuery(
+  params: DiscoverParams,
+  dateField: "primary_release_date" | "first_air_date",
+): Record<string, string> {
+  const { withGenres, withKeywords, released, minVotes, services } = params;
+  const separator = separatorFor(params);
+  const query: Record<string, string> = {
+    page: String(params.page || 1),
+    sort_by: params.sortBy || "popularity.desc",
+  };
+  if (withGenres?.length) query.with_genres = withGenres.join(separator);
+  if (withKeywords?.length) query.with_keywords = withKeywords.join(separator);
+  if (released?.from) query[`${dateField}.gte`] = released.from;
+  if (released?.to) query[`${dateField}.lte`] = released.to;
+  if (minVotes) query["vote_count.gte"] = String(minVotes);
+  if (services) {
+    query.watch_region = services.country;
+    query.with_watch_providers = services.ids.join("|");
+    query.with_watch_monetization_types = "flatrate|ads";
+  }
+  return query;
+}
+
 class TMDBClient {
   private async request<T>(
@@ -477,49 +518,15 @@ class TMDBClient {
   }
 
-  // Discover movies with filters
   async discoverMovies(
-    params: {
-      page?: number;
-      genre?: number;
-      year?: number;
-      sortBy?: string;
-      withCast?: number[];
-      withGenres?: number[];
-      withKeywords?: number[];
-      /** Whether a title needs all of the ids in each list, or any one. */
-      match?: "all" | "any";
-    } = {},
+    params: DiscoverParams & { withCast?: number[] } = {},
     options?: RequestOptions,
   ): Promise<TMDBSearchResult> {
-    const queryParams: Record<string, string> = {
-      page: (params.page || 1).toString(),
-      sort_by: params.sortBy || "popularity.desc",
-    };
-    // TMDB reads a comma as "and" and a pipe as "or".
-    const separator = params.match === "any" ? "|" : ",";
-
-    if (params.genre) {
-      queryParams.with_genres = params.genre.toString();
-    }
-
+    const query = discoverQuery(params, "primary_release_date");
     if (params.withCast?.length) {
-      queryParams.with_cast = params.withCast.join(separator);
-    }
-
-    if (params.withGenres?.length) {
-      queryParams.with_genres = params.withGenres.join(separator);
-    }
-
-    if (params.withKeywords?.length) {
-      queryParams.with_keywords = params.withKeywords.join(separator);
+      query.with_cast = params.withCast.join(separatorFor(params));
     }
-
-    if (params.year) {
-      queryParams.year = params.year.toString();
-    }
-
     return this.request<TMDBSearchResult>(
       "/discover/movie",
-      queryParams,
+      query,
       undefined,
       options,
@@ -527,44 +534,11 @@ class TMDBClient {
   }
 
-  // Discover TV shows with filters
   async discoverTVShows(
-    params: {
-      page?: number;
-      genre?: number;
-      year?: number;
-      sortBy?: string;
-      withGenres?: number[];
-      withKeywords?: number[];
-      /** Whether a title needs all of the ids in each list, or any one. */
-      match?: "all" | "any";
-    } = {},
+    params: DiscoverParams = {},
     options?: RequestOptions,
   ): Promise<TMDBSearchResult> {
-    const queryParams: Record<string, string> = {
-      page: (params.page || 1).toString(),
-      sort_by: params.sortBy || "popularity.desc",
-    };
-    // TMDB reads a comma as "and" and a pipe as "or".
-    const separator = params.match === "any" ? "|" : ",";
-
-    if (params.genre) {
-      queryParams.with_genres = params.genre.toString();
-    }
-
-    if (params.withGenres?.length) {
-      queryParams.with_genres = params.withGenres.join(separator);
-    }
-
-    if (params.withKeywords?.length) {
-      queryParams.with_keywords = params.withKeywords.join(separator);
-    }
-
-    if (params.year) {
-      queryParams.first_air_date_year = params.year.toString();
-    }
-
     return this.request<TMDBSearchResult>(
       "/discover/tv",
-      queryParams,
+      discoverQuery(params, "first_air_date"),
       undefined,
       options,
```

`src/lib/tmdb/limits.ts` (new):

```ts
/** TMDB refuses any page after this. */
export const TMDB_MAX_PAGE = 500;
```

`src/lib/discover/service.ts` (new):

```ts
import { and, eq } from "drizzle-orm";

import { mapAllWithContentStatus } from "@/lib/content-status/service";
import type { TMDBContentSearchResult } from "@/lib/content-status/types";
import { db, type User, userStreamingProviders } from "@/lib/db";
import { getTimezoneDateKey } from "@/lib/time";
import {
  type DiscoverParams,
  tmdbClient,
  type TMDBMovie,
  type TMDBTVShow,
} from "@/lib/tmdb/client";
import { TMDB_MAX_PAGE } from "@/lib/tmdb/limits";

import { type DiscoverFilters, releasedRange } from "./filters";
import { genreId } from "./genres";

// Without these, Top Rated is led by titles with one vote, and Newest by
// titles nobody has seen.
const MIN_VOTES = { popular: undefined, rated: 200, newest: 10 };

const releaseDate = (title: TMDBMovie | TMDBTVShow) =>
  ("title" in title ? title.release_date : title.first_air_date) ?? "";

const COMPARE: Record<
  DiscoverFilters["sort"],
  (a: TMDBMovie | TMDBTVShow, b: TMDBMovie | TMDBTVShow) => number
> = {
  popular: (a, b) => b.popularity - a.popularity,
  rated: (a, b) => b.vote_average - a.vote_average,
  newest: (a, b) => releaseDate(b).localeCompare(releaseDate(a)),
};

/** The saved services for the user's country, or undefined if there are none. */
export async function getSavedServices(
  user: Pick<User, "id" | "country">,
): Promise<DiscoverParams["services"]> {
  const country = user.country?.toUpperCase();
  if (!country) return undefined;
  const rows = await db
    .select({ id: userStreamingProviders.providerId })
    .from(userStreamingProviders)
    .where(
      and(
        eq(userStreamingProviders.userId, user.id),
        eq(userStreamingProviders.region, country),
      ),
    );
  return rows.length ? { country, ids: rows.map(({ id }) => id) } : undefined;
}

/** One page of titles. With both types, a page of each is merged by the sort. */
export async function discover(
  user: Pick<User, "id" | "country" | "timezone">,
  filters: DiscoverFilters,
  page: number,
): Promise<TMDBContentSearchResult> {
  const { genres, released, services, sort } = filters;
  const today = getTimezoneDateKey(new Date(), user.timezone);
  const range = released
    ? releasedRange(released, Number(today.slice(0, 4)))
    : undefined;
  const notAfterToday = range && range.to < today ? range.to : today;

  const shared: DiscoverParams = {
    page,
    match: "any",
    released: sort === "newest" ? { ...range, to: notAfterToday } : range,
    minVotes: MIN_VOTES[sort],
    services: services ? await getSavedServices(user) : undefined,
  };
  const idsFor = (type: "movie" | "tv") =>
    genres.flatMap((genre) => genreId(genre, type) ?? []);
  // Asking without the genres would find every title of the type.
  const isSearched = (type: "movie" | "tv") =>
    (filters.type === "all" || filters.type === type) &&
    (genres.length === 0 || idsFor(type).length > 0);

  const found = await Promise.all([
    ...(isSearched("movie")
      ? [
          tmdbClient.discoverMovies({
            ...shared,
            withGenres: idsFor("movie"),
            sortBy: {
              popular: "popularity.desc",
              rated: "vote_average.desc",
              newest: "primary_release_date.desc",
            }[sort],
          }),
        ]
      : []),
    ...(isSearched("tv")
      ? [
          tmdbClient.discoverTVShows({
            ...shared,
            withGenres: idsFor("tv"),
            sortBy: {
              popular: "popularity.desc",
              rated: "vote_average.desc",
              newest: "first_air_date.desc",
            }[sort],
          }),
        ]
      : []),
  ]);

  const titles = found.flatMap(({ results }) => results ?? []);
  if (found.length > 1) titles.sort(COMPARE[sort]);
  return {
    page,
    results: await mapAllWithContentStatus(titles, user.id),
    totalPages: Math.min(
      TMDB_MAX_PAGE,
      Math.max(0, ...found.map(({ total_pages }) => total_pages)),
    ),
    totalResults: found.reduce((sum, { total_results }) => sum + total_results, 0),
  };
}
```

- [ ] **Step 6: Run the tests**

Run: `pnpm exec vitest run src/lib/discover src/lib/tmdb src/lib/recommendations src/lib/lists && pnpm test:db src/lib/discover && pnpm typecheck`
Expected: PASS, with no recommendation test edited

- [ ] **Step 7: Commit**

```bash
git add src/lib
git commit -m "feat: find titles by any mix of Discover's filters

Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"
```

### Task 4: The controls

**Files:**
- Create: `src/hooks/useDiscoverFilters.ts`, `src/components/search/options.ts`, `src/components/search/FilterChips.tsx`, `src/components/search/FilterMenu.tsx`, `src/components/search/SortSelect.tsx`, `src/components/search/ServicesSwitch.tsx`, `src/components/search/DesktopFilters.tsx`, `src/components/search/PhoneFilters.tsx`
- Test: `src/components/search/filters.test.tsx`

**Interfaces:**
- Consumes: Task 1's `filters.ts` and `genres.ts`; Task 2's `TypeFilter`; `afterBackToClose` from `@/hooks/useBackToClose`.
- Produces: `useDiscoverFilters()` returning `{ filters, search, setFilters, setSearch }`; `DesktopFilters` and `PhoneFilters`, both taking `FilterControlsProps` (`{ filters, onChange, thisYear, services }`, where `services` is the saved services' names, or undefined until known).

Two things are easy to get wrong:

- The address is read directly, not through `useSearchParams`, which updates in a transition. Two quick picks would otherwise both start from the same filters, and one would be lost.
- Closing the phone dialog goes back in history. Writing the filters any sooner than `afterBackToClose` has them undone.

- [ ] **Step 1: Write the failing tests**

`src/components/search/filters.test.tsx` (new):

```tsx
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { useDiscoverFilters } from "@/hooks/useDiscoverFilters";

import { DesktopFilters } from "./DesktopFilters";
import { PhoneFilters } from "./PhoneFilters";

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(window.location.search),
}));

function Filters() {
  const { filters, setFilters } = useDiscoverFilters();
  const controls = {
    filters,
    onChange: setFilters,
    thisYear: 2027,
    services: ["Netflix", "Stan"],
  };
  return (
    <>
      <div data-testid="desktop">
        <DesktopFilters {...controls} />
      </div>
      <div data-testid="phone">
        <PhoneFilters {...controls} />
      </div>
    </>
  );
}

function open(address = "/search") {
  window.history.replaceState(null, "", address);
  render(<Filters />);
  return userEvent.setup();
}

const desktop = () => within(screen.getByTestId("desktop"));
const phone = () => within(screen.getByTestId("phone"));

describe("Discover's filters", () => {
  it("applies desktop filters at once, and keeps them in the address", async () => {
    const user = open("/search?utm=x");
    await user.click(desktop().getByRole("button", { name: "Genre" }));
    await user.click(screen.getByRole("button", { name: "Sci-Fi" }));
    await user.click(screen.getByRole("button", { name: "Mystery" }));

    expect(window.location.search).toBe("?utm=x&genre=mystery&genre=sci-fi");

    await user.click(screen.getByRole("button", { name: "Clear" }));
    expect(window.location.search).toBe("?utm=x");
  });

  it("offers Clear All once filtered, which keeps the sort", async () => {
    const user = open("/search?sort=newest");
    expect(desktop().queryByText("Clear All")).not.toBeInTheDocument();

    await user.click(desktop().getByRole("radio", { name: "Shows" }));
    await user.click(desktop().getByText("Clear All"));
    expect(window.location.search).toBe("?sort=newest");
  });

  it("drops a genre the new type does not have", async () => {
    const user = open("/search?genre=drama&genre=horror");
    await user.click(desktop().getByRole("radio", { name: "Shows" }));
    expect(window.location.search).toBe("?type=tv&genre=drama");
  });

  describe("on a phone", () => {
    const openFilters = async (user: ReturnType<typeof userEvent.setup>) => {
      await user.click(phone().getByRole("button", { name: /^Filters/ }));
      return within(screen.getByRole("dialog"));
    };

    it("applies nothing until Show Results", async () => {
      const user = open();
      const dialog = await openFilters(user);
      await user.click(dialog.getByRole("button", { name: "Western" }));
      await user.click(dialog.getByRole("radio", { name: "1980s" }));
      expect(window.location.search).toBe("");

      await user.click(dialog.getByRole("button", { name: "Show Results" }));
      await waitFor(() =>
        expect(window.location.search).toBe("?genre=western&released=1980s"),
      );
      expect(
        phone().getByRole("button", { name: "Filters · 2" }),
      ).toBeInTheDocument();
    });

    it("discards the changes when closed", async () => {
      const user = open("/search?genre=drama");
      const dialog = await openFilters(user);
      await user.click(dialog.getByRole("button", { name: "Western" }));
      await user.click(dialog.getByRole("button", { name: "Close" }));
      await waitFor(() =>
        expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
      );
      expect(window.location.search).toBe("?genre=drama");

      const again = await openFilters(user);
      expect(again.getByRole("button", { name: "Western" })).toHaveAttribute(
        "aria-pressed",
        "false",
      );
      // An open dialog would go back in history during the next test.
      await user.click(again.getByRole("button", { name: "Close" }));
      await waitFor(() =>
        expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
      );
    });

    it("clears the copy, but not the type or sort", async () => {
      const user = open("/search?type=tv&genre=drama&services=1&sort=rated");
      const dialog = await openFilters(user);
      await user.click(dialog.getByRole("button", { name: "Clear All" }));
      await user.click(dialog.getByRole("button", { name: "Show Results" }));
      await waitFor(() =>
        expect(window.location.search).toBe("?type=tv&sort=rated"),
      );
    });

    it("removes filters one at a time, moving focus along", async () => {
      const user = open("/search?genre=drama&genre=war&services=1");
      const remove = (name: string) =>
        phone().getByRole("button", { name: `Remove ${name}` });

      await user.click(remove("Drama"));
      expect(remove("War")).toHaveFocus();
      await user.click(remove("My Services"));
      expect(phone().getByRole("button", { name: /^Filters/ })).toHaveFocus();
      expect(window.location.search).toBe("?genre=war");
    });

    it("names the saved services", async () => {
      const user = open();
      const dialog = await openFilters(user);
      expect(dialog.getByText("Netflix and Stan")).toBeInTheDocument();
    });
  });
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `pnpm exec vitest run src/components/search/filters.test.tsx`
Expected: FAIL, cannot resolve the hook

- [ ] **Step 3: Write the hook**

`src/hooks/useDiscoverFilters.ts` (new):

```ts
"use client";

import { useSearchParams } from "next/navigation";
import { useMemo, useSyncExternalStore } from "react";

import {
  type DiscoverFilters,
  readFilters,
  writeFilters,
} from "@/lib/discover/filters";

const listeners = new Set<() => void>();

function subscribe(onChange: () => void) {
  listeners.add(onChange);
  window.addEventListener("popstate", onChange);
  return () => {
    listeners.delete(onChange);
    window.removeEventListener("popstate", onChange);
  };
}

/** Replaces the address without a request. Next follows it from a null state. */
function replaceParams(change: (params: URLSearchParams) => URLSearchParams) {
  const { pathname, search } = window.location;
  const query = change(new URLSearchParams(search)).toString();
  window.history.replaceState(null, "", query ? `${pathname}?${query}` : pathname);
  listeners.forEach((notify) => notify());
}

const setFilters = (filters: DiscoverFilters) =>
  replaceParams((params) => writeFilters(params, filters));

const setSearch = (search: string) =>
  replaceParams((params) => {
    if (search.trim()) params.set("q", search.trim());
    else params.delete("q");
    return params;
  });

/**
 * Discover's filters and search, kept in the address. They are read from it
 * directly because `useSearchParams` can lag behind a second quick change. It is
 * still used for the server's render, and to follow links to this page.
 */
export function useDiscoverFilters() {
  const params = useSearchParams();
  const address = useSyncExternalStore(
    subscribe,
    () => window.location.search.replace(/^\?/, ""),
    () => params.toString(),
  );

  return useMemo(() => {
    const current = new URLSearchParams(address);
    return {
      filters: readFilters(current),
      search: current.get("q")?.trim() ?? "",
      setFilters,
      setSearch,
    };
  }, [address]);
}
```

- [ ] **Step 4: Write the pieces**

`src/components/search/options.ts` (new):

```ts
import {
  type DiscoverFilters,
  type DiscoverType,
  releasedLabel,
  releasedOptions,
} from "@/lib/discover/filters";
import { GENRES, genresFor } from "@/lib/discover/genres";

export const genreOptions = (type: DiscoverType) =>
  genresFor(type).map((genre) => ({ value: genre, label: GENRES[genre].label }));

export const releasedChoices = (thisYear: number) =>
  releasedOptions(thisYear).map((value) => ({
    value,
    label: releasedLabel(value),
  }));

/** "Sci-Fi, Mystery", or "Sci-Fi +2" from three. */
export function genreSummary(genres: DiscoverFilters["genres"]): string {
  const [first, ...rest] = genres;
  if (!first) return "Genre";
  const label = GENRES[first].label;
  if (rest.length > 1) return `${label} +${rest.length}`;
  return rest[0] ? `${label}, ${GENRES[rest[0]].label}` : label;
}

export interface FilterControlsProps {
  filters: DiscoverFilters;
  onChange: (filters: DiscoverFilters) => void;
  thisYear: number;
  /** Names of the user's saved services. Undefined until known. */
  services: string[] | undefined;
}
```

`src/components/search/FilterChips.tsx` (new):

```tsx
"use client";

import { type Key, ToggleButton, ToggleButtonGroup } from "react-aria-components";

interface FilterChipsProps<T extends string> {
  label: string;
  options: { value: T; label: string }[];
  selected: T[];
  onChange: (selected: T[]) => void;
  /** Picking one unpicks the last. Picking it again leaves none. */
  single?: boolean;
}

export function FilterChips<T extends string>({
  label,
  options,
  selected,
  onChange,
  single = false,
}: FilterChipsProps<T>) {
  return (
    <ToggleButtonGroup
      aria-label={label}
      selectionMode={single ? "single" : "multiple"}
      selectedKeys={selected}
      onSelectionChange={(keys: Set<Key>) =>
        onChange(
          options.flatMap(({ value }) => (keys.has(value) ? value : [])),
        )
      }
      className="flex flex-wrap gap-2"
    >
      {options.map(({ value, label: text }) => (
        <ToggleButton
          key={value}
          id={value}
          className="min-h-11 rounded-lg border border-gray-600 px-3 text-sm font-medium text-gray-300 outline-none transition-colors hover:border-gray-500 hover:text-white data-[selected]:border-red-500 data-[selected]:bg-red-600 data-[selected]:text-white data-[focus-visible]:ring-2 data-[focus-visible]:ring-red-500 data-[focus-visible]:ring-offset-2 data-[focus-visible]:ring-offset-gray-900 md:min-h-9"
        >
          {text}
        </ToggleButton>
      ))}
    </ToggleButtonGroup>
  );
}
```

`src/components/search/FilterMenu.tsx` (new):

```tsx
"use client";

import { ChevronDown } from "lucide-react";
import {
  Button as AriaButton,
  Dialog,
  DialogTrigger,
  Popover,
} from "react-aria-components";

import { buttonVariants } from "@/components/ui/Button";
import { cn } from "@/lib/utils";

import { FilterChips } from "./FilterChips";

interface FilterMenuProps<T extends string> {
  name: string;
  /** What is picked, or the name when nothing is. */
  summary: string;
  hint?: string;
  options: { value: T; label: string }[];
  selected: T[];
  onChange: (selected: T[]) => void;
  single?: boolean;
}

/** A button that opens a menu of chips. Each pick applies at once. */
export function FilterMenu<T extends string>({
  name,
  summary,
  hint,
  options,
  selected,
  onChange,
  single,
}: FilterMenuProps<T>) {
  return (
    <DialogTrigger>
      <AriaButton
        className={cn(
          buttonVariants({ variant: "outline" }),
          selected.length > 0 && "border-red-500",
        )}
      >
        {selected.length > 0 && <span className="sr-only">{name}: </span>}
        {summary}
        <ChevronDown className="ml-2 h-4 w-4" aria-hidden />
      </AriaButton>
      <Popover
        placement="bottom start"
        className="w-[min(28rem,calc(100vw-2rem))] rounded-lg border border-gray-700 bg-gray-900 shadow-xl shadow-black/30 data-entering:animate-popover-in data-exiting:animate-fade-out"
      >
        <Dialog aria-label={name} className="p-4 outline-none">
          <FilterChips
            label={name}
            options={options}
            selected={selected}
            onChange={onChange}
            single={single}
          />
          <div className="mt-4 flex items-center justify-between border-t border-gray-800 pt-3 text-sm text-gray-400">
            <span>{hint}</span>
            <button
              type="button"
              disabled={selected.length === 0}
              onClick={() => onChange([])}
              className="rounded text-red-400 hover:text-red-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500 disabled:opacity-50"
            >
              Clear
            </button>
          </div>
        </Dialog>
      </Popover>
    </DialogTrigger>
  );
}
```

`src/components/search/SortSelect.tsx` (new):

```tsx
"use client";

import Dropdown from "@/components/ui/Dropdown";
import type { DiscoverSort } from "@/lib/discover/filters";

const OPTIONS: { key: DiscoverSort; label: string }[] = [
  { key: "popular", label: "Popular" },
  { key: "rated", label: "Top Rated" },
  { key: "newest", label: "Newest" },
];

interface SortSelectProps {
  value: DiscoverSort;
  onChange: (sort: DiscoverSort) => void;
  className?: string;
}

export function SortSelect({ value, onChange, className }: SortSelectProps) {
  return (
    <Dropdown
      ariaLabel="Sort by"
      options={OPTIONS}
      selectedKey={value}
      onSelectionChange={(key) => key && onChange(key as DiscoverSort)}
      className={className}
    />
  );
}
```

`src/components/search/ServicesSwitch.tsx` (new):

```tsx
"use client";

import Link from "next/link";

import { Switch } from "@/components/ui/Switch";

interface ServicesSwitchProps {
  /** Names of the saved services. Undefined until known. */
  services: string[] | undefined;
  isSelected: boolean;
  onChange: (isSelected: boolean) => void;
}

export function ServicesSwitch({
  services,
  isSelected,
  onChange,
}: ServicesSwitchProps) {
  const hasNone = services?.length === 0;
  return (
    <div className="flex min-h-10 flex-wrap items-center gap-x-3">
      <Switch
        isSelected={isSelected && !hasNone}
        onChange={onChange}
        isDisabled={hasNone}
        label="On My Services"
        // Inline, it would sit above the middle of the row.
        className="flex"
      />
      {hasNone && (
        <Link
          href="/profile#streaming"
          className="text-sm text-red-400 underline underline-offset-4 hover:text-red-300"
        >
          Choose Your Services
        </Link>
      )}
    </div>
  );
}
```

- [ ] **Step 5: Write the two layouts**

`src/components/search/DesktopFilters.tsx` (new):

```tsx
"use client";

import { TypeFilter } from "@/components/content/TypeFilter";
import { Button } from "@/components/ui/Button";
import {
  countFilters,
  NO_FILTERS,
  releasedLabel,
  withType,
} from "@/lib/discover/filters";

import { FilterMenu } from "./FilterMenu";
import {
  type FilterControlsProps,
  genreOptions,
  genreSummary,
  releasedChoices,
} from "./options";
import { ServicesSwitch } from "./ServicesSwitch";
import { SortSelect } from "./SortSelect";

/** One row of filters. Every change applies at once. */
export function DesktopFilters({
  filters,
  onChange,
  thisYear,
  services,
}: FilterControlsProps) {
  const isFiltered = filters.type !== "all" || countFilters(filters) > 0;
  return (
    <div className="flex flex-wrap items-center gap-3">
      <TypeFilter
        value={filters.type}
        onChange={(type) => onChange(withType(filters, type))}
      />
      <FilterMenu
        name="Genre"
        summary={genreSummary(filters.genres)}
        hint="Matches any you pick"
        options={genreOptions(filters.type)}
        selected={filters.genres}
        onChange={(genres) => onChange({ ...filters, genres })}
      />
      <FilterMenu
        name="Released"
        summary={
          filters.released ? releasedLabel(filters.released) : "Released"
        }
        options={releasedChoices(thisYear)}
        selected={filters.released ? [filters.released] : []}
        onChange={([released = null]) => onChange({ ...filters, released })}
        single
      />
      <ServicesSwitch
        services={services}
        isSelected={filters.services}
        onChange={(isOn) => onChange({ ...filters, services: isOn })}
      />
      {isFiltered && (
        <Button
          variant="ghost"
          onClick={() => onChange({ ...NO_FILTERS, sort: filters.sort })}
        >
          Clear All
        </Button>
      )}
      <SortSelect
        value={filters.sort}
        onChange={(sort) => onChange({ ...filters, sort })}
        className="ml-auto w-32"
      />
    </div>
  );
}
```

`src/components/search/PhoneFilters.tsx` (new):

```tsx
"use client";

import { Filter, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";

import { TypeFilter } from "@/components/content/TypeFilter";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { afterBackToClose } from "@/hooks/useBackToClose";
import {
  countFilters,
  type DiscoverFilters,
  NO_FILTERS,
  releasedLabel,
  withType,
} from "@/lib/discover/filters";
import { GENRES } from "@/lib/discover/genres";

import { FilterChips } from "./FilterChips";
import {
  type FilterControlsProps,
  genreOptions,
  releasedChoices,
} from "./options";
import { ServicesSwitch } from "./ServicesSwitch";
import { SortSelect } from "./SortSelect";

const listNames = new Intl.ListFormat("en", { type: "conjunction" });

/** Type and sort in view, the rest in a dialog that applies all at once. */
export function PhoneFilters({
  filters,
  onChange,
  thisYear,
  services,
}: FilterControlsProps) {
  const [draft, setDraft] = useState(filters);
  const [isOpen, setIsOpen] = useState(false);
  const openRef = useRef<HTMLButtonElement>(null);
  const count = countFilters(filters);
  const focusOpener = useCallback(() => openRef.current?.focus(), []);

  const apply = () => {
    setIsOpen(false);
    // Closing goes back in history, which would undo a change to the address
    // made any sooner.
    afterBackToClose(() => onChange(draft));
  };

  return (
    <div className="space-y-3">
      <TypeFilter
        value={filters.type}
        onChange={(type) => onChange(withType(filters, type))}
      />
      <div className="flex gap-3">
        <Button
          ref={openRef}
          variant="outline"
          onClick={() => {
            setDraft(filters);
            setIsOpen(true);
          }}
        >
          <Filter className="mr-2 h-4 w-4" aria-hidden />
          {count ? `Filters · ${count}` : "Filters"}
        </Button>
        <SortSelect
          value={filters.sort}
          onChange={(sort) => onChange({ ...filters, sort })}
          className="min-w-0 flex-1"
        />
      </div>
      <ActiveFilters
        filters={filters}
        onChange={onChange}
        onLastRemoved={focusOpener}
      />

      <Modal
        isOpen={isOpen}
        onClose={() => setIsOpen(false)}
        title="Filters"
        footer={
          <div className="flex gap-3">
            <Button
              variant="outline"
              className="flex-1"
              onClick={() =>
                setDraft({ ...NO_FILTERS, type: draft.type, sort: draft.sort })
              }
            >
              Clear All
            </Button>
            <Button className="flex-1" onClick={apply}>
              Show Results
            </Button>
          </div>
        }
      >
        <div className="space-y-6">
          <div>
            <ServicesSwitch
              services={services}
              isSelected={draft.services}
              onChange={(isOn) => setDraft({ ...draft, services: isOn })}
            />
            {!!services?.length && (
              <p className="mt-1 text-sm text-gray-400">
                {listNames.format(services)}
              </p>
            )}
          </div>
          <section>
            <h3 className="mb-3 font-semibold text-gray-100">Genre</h3>
            <FilterChips
              label="Genre"
              options={genreOptions(draft.type)}
              selected={draft.genres}
              onChange={(genres) => setDraft({ ...draft, genres })}
            />
          </section>
          <section>
            <h3 className="mb-3 font-semibold text-gray-100">Released</h3>
            <FilterChips
              label="Released"
              options={releasedChoices(thisYear)}
              selected={draft.released ? [draft.released] : []}
              onChange={([released = null]) => setDraft({ ...draft, released })}
              single
            />
          </section>
        </div>
      </Modal>
    </div>
  );
}

interface ActiveFiltersProps {
  filters: DiscoverFilters;
  onChange: (filters: DiscoverFilters) => void;
  onLastRemoved: () => void;
}

/** The filters that are on, each removable. */
function ActiveFilters({
  filters,
  onChange,
  onLastRemoved,
}: ActiveFiltersProps) {
  const listRef = useRef<HTMLDivElement>(null);
  const removedAt = useRef<number | null>(null);

  const active = [
    ...filters.genres.map((genre) => ({
      label: GENRES[genre].label,
      without: {
        ...filters,
        genres: filters.genres.filter((other) => other !== genre),
      },
    })),
    ...(filters.released
      ? [
          {
            label: releasedLabel(filters.released),
            without: { ...filters, released: null },
          },
        ]
      : []),
    ...(filters.services
      ? [{ label: "My Services", without: { ...filters, services: false } }]
      : []),
  ];
  // The removed chip took the focus with it.
  useEffect(() => {
    if (removedAt.current === null) return;
    const next = listRef.current?.querySelectorAll("button")[removedAt.current];
    removedAt.current = null;
    if (next) next.focus();
    else onLastRemoved();
  }, [active.length, onLastRemoved]);

  if (active.length === 0) return null;

  return (
    <div ref={listRef} className="flex flex-wrap gap-2">
      {active.map(({ label, without }, index) => (
        <button
          key={label}
          type="button"
          aria-label={`Remove ${label}`}
          onClick={() => {
            removedAt.current = index;
            onChange(without);
          }}
          className="flex min-h-11 items-center gap-1.5 rounded-lg border border-red-500 bg-red-500/10 px-3 text-sm font-medium text-gray-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500"
        >
          {label}
          <X className="h-4 w-4 text-gray-400" aria-hidden />
        </button>
      ))}
    </div>
  );
}
```

- [ ] **Step 6: Run the tests, three times**

Run: `for i in 1 2 3; do pnpm exec vitest run src/components/search/filters.test.tsx; done && pnpm typecheck`
Expected: PASS each time. A dialog left open by one test goes back in history during the next, which shows up as an intermittent failure.

- [ ] **Step 7: Commit**

```bash
git add src/hooks src/components/search
git commit -m "feat: add Discover's filter controls

Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"
```

### Task 5: The route and the page

**Files:**
- Modify: `src/app/api/tmdb/discover/route.ts`, `src/app/api/tmdb/search/route.ts`, `src/lib/tmdb/schemas.ts`, `src/lib/tmdb/contract.ts`, `src/components/search/SearchClient.tsx`, `src/app/(authenticated)/(shell)/search/page.tsx`, `docs/api/openapi.yaml`, `content/help/discover/browse-by-genre-and-filters.md`, `content/help/discover/find-movies-and-tv-shows.md`
- Delete: `src/app/api/tmdb/genres/route.ts`, `public/help/discover/discover-filters.png`
- Test: `src/app/api/tmdb/search/route.test.ts`, `src/app/api/tmdb/details/route.test.ts`, `src/app/(authenticated)/requireUser.test.tsx`, `src/components/search/SearchClient.test.tsx`

**Interfaces:**
- Consumes: `discover` and `TMDB_MAX_PAGE` (Task 3), the hook and both layouts (Task 4), `withType` and `filterParams` (Task 1).
- Produces: nothing later tasks rely on.

The route and the page change together because the route's old parameters go. Keep `getMovieGenres` and `getTVGenres` in the TMDB client: Series Finale uses them.

- [ ] **Step 1: Write the failing tests**

`src/app/api/tmdb/search/route.test.ts`:

```diff
@@ -4,6 +4,4 @@ import { describe, expect, it, vi } from "vitest";
 
 const tmdb = {
-  discoverMovies: vi.fn(),
-  discoverTVShows: vi.fn(),
   getTrending: vi.fn(),
   searchMovies: vi.fn(),
@@ -12,4 +10,5 @@ const tmdb = {
 };
 const mapAllWithContentStatus = vi.fn();
+const discoverTitles = vi.fn();
 
 vi.mock("@/lib/auth/webauthn", () => ({
@@ -27,4 +26,8 @@ vi.mock("@/lib/content-status/service", () => ({
 }));
 
+vi.mock("@/lib/discover/service", () => ({
+  discover: (...args: unknown[]) => discoverTitles(...args),
+}));
+
 const search = await import("./route");
 const discover = await import("../discover/route");
@@ -57,8 +60,8 @@ describe("GET /api/tmdb/search", () => {
   });
 
-  it("passes year and page to a typed search", async () => {
+  it("passes the page to a typed search", async () => {
     tmdb.searchMovies.mockResolvedValue(page());
-    await search.GET(get("search?q=dune&type=movie&year=2021&page=2"));
-    expect(tmdb.searchMovies).toHaveBeenCalledWith("dune", 2, 2021);
+    await search.GET(get("search?q=dune&type=movie&page=2"));
+    expect(tmdb.searchMovies).toHaveBeenCalledWith("dune", 2);
     expect(mapAllWithContentStatus).not.toHaveBeenCalled();
   });
@@ -73,9 +76,6 @@ describe("GET /api/tmdb/search", () => {
   it.each([
     ["search?q=%20%20", "Search query is required"],
-    ["search?q=dune&year=2021", "Year cannot be used with multi search"],
-    ["search?q=dune&type=tv&year=1899", "Year must be between 1900 and next 5 years"],
-    ["search?q=dune&type=tv&year=3000", "Year must be between 1900 and next 5 years"],
-    ["search?q=dune&page=0", "Page must be between 1 and 1000"],
-    ["search?q=dune&page=1001", "Page must be between 1 and 1000"],
+    ["search?q=dune&page=0", "Page must be between 1 and 500"],
+    ["search?q=dune&page=501", "Page must be between 1 and 500"],
   ])("rejects %s", async (path, error) => {
     const response = await search.GET(get(path));
@@ -86,49 +86,50 @@ describe("GET /api/tmdb/search", () => {
 
 describe("GET /api/tmdb/discover", () => {
-  it("passes valid filters through", async () => {
-    tmdb.discoverMovies.mockResolvedValue(page());
-    await discover.GET(
-      get("discover?type=movie&genre=18&year=1999&sort_by=vote_average.desc&page=3"),
-    );
-    expect(tmdb.discoverMovies).toHaveBeenCalledWith({
-      page: 3,
-      genre: 18,
-      year: 1999,
-      sortBy: "vote_average.desc",
+  const ask = async (query: string) => {
+    discoverTitles.mockResolvedValue({
+      page: 1,
+      results: [],
+      totalPages: 0,
+      totalResults: 0,
     });
-  });
+    const response = await discover.GET(get(`discover?${query}`));
+    return { response, call: discoverTitles.mock.lastCall };
+  };
 
-  it("drops invalid filters instead of rejecting them", async () => {
-    tmdb.discoverTVShows.mockResolvedValue(page());
-    const response = await discover.GET(
-      get("discover?type=tv&genre=abc&year=1800&sort_by=title.asc"),
+  it("reads every filter", async () => {
+    const { call } = await ask(
+      "type=tv&genre=drama&genre=war&released=1990s&services=1&sort=rated&page=3",
     );
-    expect(response.status).toBe(200);
-    expect(tmdb.discoverTVShows).toHaveBeenCalledWith({
-      page: 1,
-      genre: undefined,
-      year: undefined,
-      sortBy: undefined,
-    });
+    expect(call).toEqual([
+      expect.objectContaining({ id: "user-1" }),
+      {
+        type: "tv",
+        genres: ["drama", "war"],
+        released: "1990s",
+        services: true,
+        sort: "rated",
+      },
+      3,
+    ]);
   });
 
-  it("merges both types by popularity when no type is given", async () => {
-    tmdb.discoverMovies.mockResolvedValue({
-      ...page([{ id: 1, popularity: 1 }]),
-      total_pages: 2,
-    });
-    tmdb.discoverTVShows.mockResolvedValue({
-      ...page([{ id: 2, popularity: 5 }]),
-      total_pages: 3,
+  it.each([
+    ["nothing", ""],
+    ["unknown values", "type=books&genre=abc&released=soon&services=yes&sort=title"],
+    ["the parameters it used to take", "genre=18&year=1999&sort_by=vote_average.desc"],
+    ["a genre the type lacks", "type=tv&genre=horror"],
+  ])("ignores %s", async (_, query) => {
+    const { response, call } = await ask(query);
+    expect(response.status).toBe(200);
+    expect(call![1]).toMatchObject({
+      genres: [],
+      released: null,
+      services: false,
+      sort: "popular",
     });
-    mapAllWithContentStatus.mockImplementation(async (items) => items);
-    const response = await discover.GET(get("discover"));
-    const body = await response.json();
-    expect(body.results.map((r: { id: number }) => r.id)).toEqual([2, 1]);
-    expect(body.totalPages).toBe(5);
   });
 
-  it("still rejects an unknown type", async () => {
-    const response = await discover.GET(get("discover?type=books"));
+  it("rejects a page TMDB would refuse", async () => {
+    const { response } = await ask("page=501");
     expect(response.status).toBe(400);
   });
```

`src/app/api/tmdb/details/route.test.ts`:

```diff
@@ -9,8 +9,6 @@ const tmdb = {
   getMovieCredits: vi.fn(),
   getMovieDetails: vi.fn(),
-  getMovieGenres: vi.fn(),
   getTVAggregateCredits: vi.fn(),
   getTVEpisodeDetails: vi.fn(),
-  getTVGenres: vi.fn(),
   getTVSeasonDetails: vi.fn(),
   getTVShowDetails: vi.fn(),
@@ -28,5 +26,4 @@ vi.mock("@/lib/tmdb/client", async (importOriginal) => ({
 const details = await import("./route");
 const credits = await import("../credits/route");
-const genres = await import("../genres/route");
 const episodes = await import("../episodes/[id]/route");
 
@@ -103,28 +100,4 @@ describe("GET /api/tmdb/credits", () => {
 });
 
-describe("GET /api/tmdb/genres", () => {
-  it("merges, de-duplicates and sorts both lists by default", async () => {
-    tmdb.getMovieGenres.mockResolvedValue({
-      genres: [
-        { id: 2, name: "Drama" },
-        { id: 1, name: "Action" },
-      ],
-    });
-    tmdb.getTVGenres.mockResolvedValue({ genres: [{ id: 2, name: "Drama" }] });
-    const response = await genres.GET(get("genres"));
-    await expect(response.json()).resolves.toEqual({
-      genres: [
-        { id: 1, name: "Action" },
-        { id: 2, name: "Drama" },
-      ],
-    });
-  });
-
-  it("rejects an unknown type", async () => {
-    const response = await genres.GET(get("genres?type=books"));
-    expect(response.status).toBe(400);
-  });
-});
-
 describe("GET /api/tmdb/episodes/[id]", () => {
   const getEpisodes = (search: string, id = "1399") =>
```

`src/app/(authenticated)/requireUser.test.tsx`:

```diff
@@ -32,7 +32,4 @@ vi.mock("@/lib/lists/service", () => ({
 }));
 vi.mock("@/lib/lists/access", () => ({ isMemberList: vi.fn() }));
-vi.mock("@/lib/tmdb/client", () => ({
-  tmdbClient: { getMovieGenres: vi.fn(), getTVGenres: vi.fn() },
-}));
 vi.mock("@/components/content/TrendingStrip", () => ({ default: () => null }));
 vi.mock("@/components/activity/ActivityFeed", () => ({
@@ -149,5 +146,17 @@ describe("authenticated pages with no session", () => {
       "%2Flists%2Flist-1",
     ],
-    ["search", () => SearchPage(), "%2Fsearch"],
+    [
+      "search",
+      () => SearchPage({ searchParams: Promise.resolve({}) }),
+      "%2Fsearch",
+    ],
+    [
+      "filtered search",
+      () =>
+        SearchPage({
+          searchParams: Promise.resolve({ type: "tv", genre: ["drama", "war"] }),
+        }),
+      "%2Fsearch%3Ftype%3Dtv%26genre%3Ddrama%26genre%3Dwar",
+    ],
     ["activity", () => ActivityPage(), "%2Factivity"],
     ["profile", () => ProfilePage(), "%2Fprofile"],
```

`src/components/search/SearchClient.test.tsx`, the whole file:

```tsx
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { api } from "@/lib/api/client";
import * as tmdbApi from "@/lib/tmdb/contract";

import { SearchClient } from "./SearchClient";

const preferences = vi.hoisted(() => ({
  current: null as null | {
    country: string | null;
    providers: { id: number; name: string; region: string }[];
  },
}));

vi.mock("@/lib/api/client", async (original) => ({
  ...(await original<object>()),
  api: vi.fn(),
}));
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(window.location.search),
}));
vi.mock("../providers/AuthProvider", () => ({
  useStreamingPreferences: () => ({ streamingPreferences: preferences.current }),
}));
vi.mock("../content/ContentCard", () => ({
  ContentCard: ({ content }: any) => <article>{content.title}</article>,
}));

const title = (tmdbId: number, name = `Title ${tmdbId}`, contentType = "movie") => ({
  tmdbId,
  contentType,
  title: name,
});
const pageOf = (results: unknown[], page = 1, totalPages = 1) => ({
  page,
  results,
  totalPages,
  totalResults: results.length,
});

let answer: (contract: unknown, query: any) => unknown;

function open(address = "/search") {
  window.history.replaceState(null, "", address);
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  render(
    <QueryClientProvider client={client}>
      <SearchClient thisYear={2027}>
        <article>Trending title</article>
      </SearchClient>
    </QueryClientProvider>,
  );
  return userEvent.setup();
}

const lastQuery = () => (vi.mocked(api).mock.lastCall![1] as any).query;
// The phone layout is in the page too, and CSS shows one.
const desktop = () =>
  within(document.querySelector<HTMLElement>(".hidden.md\\:block")!);

describe("SearchClient", () => {
  beforeEach(() => {
    preferences.current = {
      country: "AU",
      providers: [
        { id: 8, name: "Netflix", region: "AU" },
        { id: 9, name: "Prime", region: "US" },
      ],
    };
    answer = () => pageOf([title(1)]);
    vi.mocked(api).mockImplementation((async (contract: unknown, input: any) =>
      answer(contract, input.query)) as any);
  });

  it("asks for what the address says", async () => {
    open("/search?type=tv&genre=drama&released=1990s&services=1&sort=rated");
    await screen.findByText("Title 1");
    expect(lastQuery()).toEqual({
      type: "tv",
      genre: ["drama"],
      released: "1990s",
      services: "1",
      sort: "rated",
      page: 1,
    });
  });

  it("follows Back", async () => {
    open("/search?type=tv");
    await waitFor(() => expect(lastQuery().type).toBe("tv"));
    act(() => {
      window.history.replaceState(null, "", "/search");
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
    await waitFor(() => expect(lastQuery().type).toBeUndefined());
  });

  it("sends the user to choose services when there are none", async () => {
    preferences.current = { country: "AU", providers: [] };
    open("/search?services=1");
    await screen.findByText("Title 1");

    expect(desktop().getByRole("switch")).toBeDisabled();
    expect(desktop().getByRole("switch")).not.toBeChecked();
    expect(
      desktop().getByRole("link", { name: "Choose Your Services" }),
    ).toHaveAttribute("href", "/profile#streaming");
    expect(lastQuery().services).toBeUndefined();
  });

  it("names only the services saved for the user's country", async () => {
    const user = open();
    await user.click(screen.getByRole("button", { name: "Filters" }));
    expect(
      within(screen.getByRole("dialog")).getByText("Netflix"),
    ).toBeInTheDocument();
  });

  it("shows trending only when nothing is changed", async () => {
    const user = open();
    expect(screen.getByText("Trending title")).toBeInTheDocument();
    await user.click(desktop().getByRole("radio", { name: "Movies" }));
    expect(screen.queryByText("Trending title")).not.toBeInTheDocument();
  });

  it("loads more, without repeating a title", async () => {
    answer = (_, { page }) =>
      page === 1
        ? pageOf([title(1), title(1, "Show 1", "tv")], 1, 2)
        : pageOf([title(1), title(2)], 2, 2);
    const user = open();
    await user.click(await screen.findByRole("button", { name: "Load More" }));

    expect(await screen.findByText("Title 2")).toBeInTheDocument();
    expect(screen.getAllByText("Title 1")).toHaveLength(1);
    expect(screen.getByText("Show 1")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Load More" }),
    ).not.toBeInTheDocument();
  });

  it("keeps the titles when Load More fails", async () => {
    answer = (_, { page }) => {
      if (page > 1) throw new Error("503");
      return pageOf([title(1)], 1, 2);
    };
    const user = open();
    await user.click(await screen.findByRole("button", { name: "Load More" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Couldn't load more",
    );
    expect(screen.getByText("Title 1")).toBeInTheDocument();
  });

  it("says when nothing matches, and clears the filters", async () => {
    answer = (_, { genre }) => pageOf(genre ? [] : [title(1)]);
    const user = open("/search?genre=western");
    expect(
      await screen.findByText("Nothing matches those filters"),
    ).toBeInTheDocument();

    await user.click(screen.getAllByText("Clear All").at(-1)!);
    expect(await screen.findByText("Title 1")).toBeInTheDocument();
  });

  it("offers to try again when the titles cannot be loaded", async () => {
    answer = () => {
      throw new Error("503");
    };
    const user = open();
    await screen.findByText("Couldn't load titles");

    answer = () => pageOf([title(1)]);
    await user.click(screen.getByRole("button", { name: "Try Again" }));
    expect(await screen.findByText("Title 1")).toBeInTheDocument();
  });

  it("searches with only the type, and brings the filters back after", async () => {
    answer = (contract) =>
      contract === tmdbApi.searchContent
        ? pageOf([title(5, "Star Movie")])
        : pageOf([title(1)], 1, 2);
    const user = open("/search?genre=drama&type=tv");
    const box = screen.getByRole("textbox", {
      name: "Search movies and TV shows",
    });
    await user.type(box, "star");

    expect(await screen.findByText("Star Movie")).toBeInTheDocument();
    expect(lastQuery()).toEqual({ q: "star", type: "tv" });
    expect(screen.queryByText("Genre: ")).not.toBeInTheDocument();
    expect(screen.queryByText("Load More")).not.toBeInTheDocument();
    expect(window.location.search).toBe("?genre=drama&type=tv&q=star");

    await user.clear(box);
    expect(await screen.findByText("Title 1")).toBeInTheDocument();
    expect(window.location.search).toBe("?genre=drama&type=tv");
  });

  it("says when a search finds nothing", async () => {
    answer = () => pageOf([]);
    open("/search?q=nothing");
    expect(
      await screen.findByText("No results found for “nothing”"),
    ).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `pnpm exec vitest run src/app/api/tmdb "src/app/(authenticated)" src/components/search`
Expected: FAIL

- [ ] **Step 3: Change the route**

`src/lib/tmdb/schemas.ts`:

```diff
@@ -2,4 +2,7 @@ import { z } from "zod";
 
 import { q } from "../api/query";
+import { DISCOVER_SORTS, isReleased } from "../discover/filters";
+import { GENRE_KEYS } from "../discover/genres";
+import { TMDB_MAX_PAGE } from "./limits";
 
 const CONTENT_TYPE_INVALID = 'Type must be either "movie" or "tv"';
@@ -21,12 +24,4 @@ export const getCreditsSchemas = {
 };
 
-export const getGenresSchemas = {
-  query: z.object({
-    type: z
-      .enum(["movie", "tv", "all"], 'Type must be "movie", "tv", or "all"')
-      .optional(),
-  }),
-};
-
 // Season 0 holds specials, and some seasons number an episode 0.
 export const getSeasonOrEpisodeSchemas = {
@@ -38,58 +33,37 @@ export const getSeasonOrEpisodeSchemas = {
 };
 
-const PAGE_INVALID = "Page must be between 1 and 1000";
-const YEAR_INVALID = "Year must be between 1900 and next 5 years";
-
-const page = q.int({ min: 1, max: 1000, message: PAGE_INVALID }).default(1);
+const PAGE_INVALID = "Page must be between 1 and 500";
 
-/** Checked on each request, so the upper bound moves with the calendar. */
-const year = q
-  .int({ min: 1900, message: YEAR_INVALID })
-  .refine((value) => value <= new Date().getFullYear() + 5, YEAR_INVALID);
+const page = q
+  .int({ min: 1, max: TMDB_MAX_PAGE, message: PAGE_INVALID })
+  .default(1);
 
-const DISCOVER_SORTS = [
-  "popularity.desc",
-  "popularity.asc",
-  "vote_average.desc",
-  "vote_average.asc",
-  "release_date.desc",
-  "release_date.asc",
-  "first_air_date.desc",
-  "first_air_date.asc",
-] as const;
-
-// Deliberately forgiving: a genre, year or sort this route can't use is
-// dropped rather than rejected, so the search page's other filters still apply.
+// Deliberately forgiving: a filter this route can't use is dropped rather than
+// rejected, so the page's other filters still apply.
 export const discoverContentSchemas = {
   query: z.object({
-    type: contentType.optional(),
+    type: z.enum(["all", "movie", "tv"]).default("all").catch("all"),
+    genre: q.list(z.enum(GENRE_KEYS), { dropInvalid: true }).default([]),
+    released: z
+      .string()
+      .refine(isReleased)
+      .optional()
+      .catch(undefined),
+    services: z.literal("1").optional().catch(undefined),
+    sort: z.enum(DISCOVER_SORTS).default("popular").catch("popular"),
     page,
-    genre: q.int({ min: 1 }).optional().catch(undefined),
-    year: year.optional().catch(undefined),
-    sort_by: z.enum(DISCOVER_SORTS).optional().catch(undefined),
   }),
 };
 
 export const searchContentSchemas = {
-  query: z
-    .object({
-      q: z
-        .string("Search query is required")
-        .trim()
-        .min(1, "Search query is required"),
-      // An unknown type falls back to searching everything, as it always has.
-      type: z.enum(["all", "movie", "tv"]).default("all").catch("all"),
-      year: year.optional(),
-      page,
-    })
-    .superRefine((query, context) => {
-      if (query.year !== undefined && query.type === "all") {
-        context.addIssue({
-          code: "custom",
-          path: ["year"],
-          message: "Year cannot be used with multi search",
-        });
-      }
-    }),
+  query: z.object({
+    q: z
+      .string("Search query is required")
+      .trim()
+      .min(1, "Search query is required"),
+    // An unknown type falls back to searching everything, as it always has.
+    type: z.enum(["all", "movie", "tv"]).default("all").catch("all"),
+    page,
+  }),
 };
```

`src/lib/tmdb/contract.ts`:

```diff
@@ -3,5 +3,4 @@ import type { TMDBContentSearchResult } from "../content-status/types";
 import type {
   TMDBEpisode,
-  TMDBGenre,
   TMDBMovieDetails,
   TMDBSeason,
@@ -13,5 +12,4 @@ import type {
   getContentWatchProvidersSchemas,
   getCreditsSchemas,
-  getGenresSchemas,
   getRegionWatchProvidersSchemas,
   getSeasonOrEpisodeSchemas,
@@ -43,12 +41,4 @@ export const getCredits = defineContract({
 });
 
-export const getGenres = defineContract({
-  method: "GET",
-  path: "/api/tmdb/genres",
-  label: "TMDB genres",
-  schemas: schemas<typeof getGenresSchemas>(),
-  response: type<{ genres: TMDBGenre[] }>(),
-});
-
 export const getSeasonOrEpisode = defineContract({
   method: "GET",
```

`src/app/api/tmdb/discover/route.ts`, the whole file:

```ts
import { authedRoute } from "@/lib/api/route";
import { withType } from "@/lib/discover/filters";
import { discover } from "@/lib/discover/service";
import * as tmdbApi from "@/lib/tmdb/contract";
import { discoverContentSchemas } from "@/lib/tmdb/schemas";

// GET /api/tmdb/discover - Browse movies, TV shows, or both, with the user's
// watch status on each result
export const GET = authedRoute(
  tmdbApi.discoverContent,
  discoverContentSchemas,
  ({ user, query }) => {
    const { type, genre, released, services, sort, page } = query;
    const filters = withType(
      {
        type,
        genres: [...new Set(genre)],
        released: released ?? null,
        services: services === "1",
        sort,
      },
      type,
    );
    return discover(user, filters, page);
  },
);
```

`src/app/api/tmdb/search/route.ts`:

```diff
@@ -18,5 +18,4 @@ export const GET = authedRoute(
           query.q,
           query.page,
-          query.year,
         );
         break;
@@ -25,5 +24,4 @@ export const GET = authedRoute(
           query.q,
           query.page,
-          query.year,
         );
         break;
```

Delete `src/app/api/tmdb/genres/route.ts`.

- [ ] **Step 4: Change the page**

`src/components/search/SearchClient.tsx`, the whole file:

```tsx
"use client";

import {
  keepPreviousData,
  useInfiniteQuery,
  useQuery,
} from "@tanstack/react-query";
import { TrendingUp } from "lucide-react";

import { SearchInput } from "@/components/search/SearchInput";
import { Button } from "@/components/ui/Button";
import { useDiscoverFilters } from "@/hooks/useDiscoverFilters";
import { api } from "@/lib/api/client";
import type { TMDBContent } from "@/lib/content-status/types";
import {
  countFilters,
  filterParams,
  NO_FILTERS,
  withType,
} from "@/lib/discover/filters";
import * as tmdbApi from "@/lib/tmdb/contract";
import { cn } from "@/lib/utils";

import { ContentCard } from "../content/ContentCard";
import { PosterGrid } from "../content/PosterGrid";
import { TypeFilter } from "../content/TypeFilter";
import { useStreamingPreferences } from "../providers/AuthProvider";
import { PageHeading } from "../shell/PageHeading";
import { DesktopFilters } from "./DesktopFilters";
import { PhoneFilters } from "./PhoneFilters";

const titleKey = ({ contentType, tmdbId }: TMDBContent) =>
  `${contentType}-${tmdbId}`;

/** Popularity moves between requests, so a page can repeat a title. */
const withoutRepeats = (titles: TMDBContent[]) => [
  ...new Map(titles.map((title) => [titleKey(title), title])).values(),
];

/** Names of the services saved for the user's country, once known. */
function useSavedServices(): string[] | undefined {
  const { streamingPreferences } = useStreamingPreferences();
  return streamingPreferences?.providers
    .filter(({ region }) => region === streamingPreferences.country?.toUpperCase())
    .map(({ name }) => name ?? "Unnamed service");
}

export interface SearchClientProps {
  /** In the user's time zone. */
  thisYear: number;
  children: React.ReactNode;
}

export function SearchClient({ thisYear, children }: SearchClientProps) {
  const address = useDiscoverFilters();
  const { setFilters, search, setSearch } = address;
  const services = useSavedServices();
  // The server ignores it too, when there are no services to filter by.
  const filters = {
    ...address.filters,
    services: address.filters.services && services?.length !== 0,
  };
  const { type, ...params } = filterParams(filters);

  const discovered = useInfiniteQuery({
    queryKey: ["tmdb", "discover", { type, ...params }],
    enabled: !search,
    queryFn: ({ pageParam, signal }) =>
      api(
        tmdbApi.discoverContent,
        { query: { type, ...params, page: pageParam } },
        { signal },
      ),
    initialPageParam: 1,
    getNextPageParam: ({ page, totalPages }) =>
      page < totalPages ? page + 1 : undefined,
    placeholderData: keepPreviousData,
  });
  const found = useQuery({
    queryKey: ["tmdb", "search", { search, type: filters.type }],
    enabled: !!search,
    queryFn: ({ signal }) =>
      api(
        tmdbApi.searchContent,
        { query: { q: search, type: filters.type } },
        { signal },
      ),
  });

  const { isPending, isPlaceholderData, refetch } = search ? found : discovered;
  const titles = search
    ? found.data?.results
    : discovered.data &&
      withoutRepeats(discovered.data.pages.flatMap(({ results }) => results));
  const isFiltered = type !== undefined || countFilters(filters) > 0;
  const showsTrending = !search && !isFiltered && filters.sort === "popular";

  const controls = {
    filters,
    onChange: setFilters,
    thisYear,
    services,
  };

  return (
    <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <PageHeading title="Discover" />

      <div className="mb-4">
        <SearchInput
          value={search}
          onSearch={setSearch}
          placeholder="Search movies and TV shows..."
          aria-label="Search movies and TV shows"
          loading={!!search && found.isFetching}
        />
      </div>

      <div className="mb-8">
        {search ? (
          <div className="flex">
            <TypeFilter
              value={filters.type}
              onChange={(next) => setFilters(withType(filters, next))}
            />
          </div>
        ) : (
          <>
            <div className="hidden md:block">
              <DesktopFilters {...controls} />
            </div>
            <div className="md:hidden">
              <PhoneFilters {...controls} />
            </div>
          </>
        )}
      </div>

      <section>
        {search && (
          <h2 className="mb-6 text-xl font-semibold text-gray-100">
            Search Results for “{search}”
          </h2>
        )}
        {/* Always mounted, or screen readers miss the changes. */}
        <p role="status" className="sr-only">
          {titles && !isPlaceholderData && `${titles.length} titles shown`}
        </p>

        {titles?.length ? (
          <div
            className={cn(
              "transition-opacity",
              isPlaceholderData && "opacity-50",
            )}
          >
            <PosterGrid>
              {titles.map((title, index) => (
                <ContentCard
                  key={titleKey(title)}
                  content={title}
                  className="card-in"
                  style={{ "--i": index } as React.CSSProperties}
                />
              ))}
            </PosterGrid>

            {!search && discovered.hasNextPage && (
              <div className="mt-8 flex flex-col items-center gap-3">
                {discovered.isFetchNextPageError && (
                  <p role="alert" className="text-sm text-red-400">
                    Couldn&apos;t load more. Please try again.
                  </p>
                )}
                <Button
                  onClick={() => void discovered.fetchNextPage()}
                  variant="outline"
                  loading={discovered.isFetchingNextPage}
                >
                  Load More
                </Button>
              </div>
            )}
          </div>
        ) : isPending ? (
          <PosterGrid skeletonCount={20} />
        ) : titles ? (
          <NoTitles
            search={search}
            onClear={
              isFiltered
                ? () => setFilters({ ...NO_FILTERS, sort: filters.sort })
                : undefined
            }
          />
        ) : (
          <div className="py-12 text-center">
            <p className="mb-4 text-gray-300">Couldn&apos;t load titles</p>
            <Button variant="outline" onClick={() => void refetch()}>
              Try Again
            </Button>
          </div>
        )}
      </section>

      {showsTrending && children && (
        <section className="mt-12">
          <div className="mb-6 flex items-center gap-2">
            <TrendingUp className="h-5 w-5 text-red-400" />
            <h2 className="text-xl font-semibold text-gray-100">
              Trending Today
            </h2>
          </div>
          <PosterGrid>{children}</PosterGrid>
        </section>
      )}
    </main>
  );
}

function NoTitles({
  search,
  onClear,
}: {
  search: string;
  /** Left out when no filter is on. */
  onClear?: () => void;
}) {
  if (search) {
    return (
      <p className="py-12 text-center text-gray-400">
        No results found for “{search}”
      </p>
    );
  }
  return (
    <div className="py-12 text-center">
      <p className="mb-1 font-semibold text-gray-100">
        Nothing matches those filters
      </p>
      <p className="mb-4 text-gray-400">Remove one or two and try again.</p>
      {onClear && (
        <Button variant="outline" onClick={onClear}>
          Clear All
        </Button>
      )}
    </div>
  );
}
```

`src/app/(authenticated)/(shell)/search/page.tsx`, the whole file:

```tsx
import { Suspense } from "react";

import { ContentCardSkeleton } from "@/components/content/ContentCardSkeleton";
import TrendingStrip from "@/components/content/TrendingStrip";
import { SearchClient } from "@/components/search/SearchClient";
import { getTimezoneDateKey } from "@/lib/time";

import { requireUser } from "../../requireUser";

interface SearchPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function SearchPage({ searchParams }: SearchPageProps) {
  const query = new URLSearchParams(
    Object.entries(await searchParams).flatMap(([key, value]) =>
      [value ?? []].flat().map((item) => [key, item]),
    ),
  ).toString();
  const user = await requireUser(query ? `/search?${query}` : "/search");
  const today = getTimezoneDateKey(new Date(), user.timezone);

  return (
    <SearchClient thisYear={Number(today.slice(0, 4))}>
      <Suspense
        fallback={Array.from({ length: 20 }).map((_, i) => (
          <ContentCardSkeleton key={i} index={i} />
        ))}
      >
        <TrendingStrip items={20} userId={user.id} />
      </Suspense>
    </SearchClient>
  );
}
```

- [ ] **Step 5: Update the docs**

`docs/api/openapi.yaml`:

```diff
@@ -3466,11 +3466,4 @@ paths:
             default: all
             enum: [all, movie, tv]
-        - in: query
-          name: year
-          required: false
-          schema:
-            type: integer
-            minimum: 1900
-            description: "At most five years from now. Not allowed when type is all."
         - in: query
           name: page
@@ -3479,5 +3472,5 @@ paths:
             type: integer
             minimum: 1
-            maximum: 1000
+            maximum: 500
             default: 1
       responses:
@@ -3522,4 +3515,7 @@ paths:
       tags: [TMDB]
       summary: Discover content (enriched with content status)
+      description: >-
+        Unknown filter values are ignored. With no type, a page of movies and a
+        page of TV shows are merged by the sort.
       security:
         - cookieAuth: []
@@ -3530,34 +3526,58 @@ paths:
           schema:
             type: string
-            enum: [movie, tv]
+            default: all
+            enum: [all, movie, tv]
         - in: query
           name: genre
           required: false
+          description: Matches any of them.
           schema:
-            type: integer
-            minimum: 1
-            description: Ignored when invalid.
+            type: array
+            items:
+              type: string
+              enum:
+                - action
+                - adventure
+                - animation
+                - comedy
+                - crime
+                - documentary
+                - drama
+                - family
+                - fantasy
+                - history
+                - horror
+                - kids
+                - music
+                - mystery
+                - reality
+                - romance
+                - sci-fi
+                - thriller
+                - war
+                - western
         - in: query
-          name: year
+          name: released
           required: false
           schema:
-            type: integer
-            minimum: 1900
-            description: At most five years from now. Ignored when invalid.
+            type: string
+            pattern: "^((19|20)[0-9]{2}|(19|20)[0-9]0s|older)$"
+            description: A year, a decade such as 1990s, or older.
+        - in: query
+          name: services
+          required: false
+          schema:
+            type: string
+            enum: ["1"]
+            description: >-
+              Only titles on the user's saved streaming services in their country.
+              Ignored when there are none.
         - in: query
-          name: sort_by
+          name: sort
           required: false
           schema:
             type: string
-            enum:
-              - popularity.desc
-              - popularity.asc
-              - vote_average.desc
-              - vote_average.asc
-              - release_date.desc
-              - release_date.asc
-              - first_air_date.desc
-              - first_air_date.asc
-            description: Ignored when invalid.
+            default: popular
+            enum: [popular, rated, newest]
         - in: query
           name: page
@@ -3566,5 +3586,5 @@ paths:
             type: integer
             minimum: 1
-            maximum: 1000
+            maximum: 500
             default: 1
       responses:
@@ -3766,54 +3786,4 @@ paths:
               schema:
                 $ref: "#/components/schemas/ErrorResponse"
-  /api/tmdb/genres:
-    get:
-      tags: [TMDB]
-      summary: Get genres
-      security:
-        - cookieAuth: []
-      parameters:
-        - in: query
-          name: type
-          required: false
-          schema:
-            type: string
-            enum: [movie, tv, all]
-      responses:
-        "200":
-          description: Genres list
-          content:
-            application/json:
-              schema:
-                type: object
-                required: [genres]
-                properties:
-                  genres:
-                    type: array
-                    items:
-                      type: object
-                      required: [id, name]
-                      properties:
-                        id:
-                          type: integer
-                        name:
-                          type: string
-        "400":
-          description: Validation error
-          content:
-            application/json:
-              schema:
-                $ref: "#/components/schemas/ErrorResponse"
-        "401":
-          description: Authentication required
-          content:
-            application/json:
-              schema:
-                $ref: "#/components/schemas/ErrorResponse"
-        "500":
-          description: Error
-          content:
-            application/json:
-              schema:
-                $ref: "#/components/schemas/ErrorResponse"
   /api/tmdb/episodes/{tvId}:
     parameters:
```

`content/help/discover/browse-by-genre-and-filters.md`, the whole file:

```markdown
---
title: Browse by Genre and Filters
description: Narrow Discover by type, genre, release date, and what you can stream.
order: 2
lastUpdated: 2027-01-01
---

Filters narrow down what you see in **Discover**.

## Where to Find Them

- **On a computer or tablet**, they’re in a row under the search box. Each change applies straight away.
- **On a phone**, type and sorting are always in view. Select **Filters** for the rest, make your choices, then select **Show Results**. The filters you’ve turned on appear above the results. Select one to remove it.

## Filter Options

- **All**, **Shows** or **Movies**.
- **Genre**: pick as many as you like. Results match any of them. Some genres only exist for one type: **Horror**, for example, only finds movies.
- **Released**: this year, last year, a decade, or **Older**. A show counts by when it first aired, even if it’s still running.
- **On My Services**: only titles included with your streaming services, or free on them with ads. Choose your country and services in your profile first. Read: [Set Your Region and Streaming Providers](/help/getting-started/set-your-region-and-streaming-providers).

## Sorting

- **Popular**: what people are looking at now.
- **Top Rated**: the highest ratings, leaving out titles with few votes.
- **Newest**: the latest releases, leaving out titles almost nobody has rated yet.

## Clear Filters

Select **Clear All**. Your sorting stays as it was.

## Keep or Share Your Filters

Your filters are part of the page’s address, so they’re still there when you go back or reload. Bookmark the address to keep them, or send it to someone else who uses WatchThis.

## While You’re Searching

Only **All**, **Shows** and **Movies** work with a search. Your other filters come back when you clear the search box.

## Related Articles

- [Find Movies and TV Shows](/help/discover/find-movies-and-tv-shows)
- [View Details](/help/discover/view-details)
```

`content/help/discover/find-movies-and-tv-shows.md`:

```diff
@@ -3,5 +3,5 @@ title: "Find Movies and TV Shows: Search and Trending"
 description: Use Discover to search for titles or browse trending content.
 order: 1
-lastUpdated: 2026-02-04
+lastUpdated: 2027-01-01
 ---
 
@@ -21,12 +21,12 @@ You can reach Discover from:
 3. Results update as you search.
 
-When you’re searching, WatchThis focuses on matching titles and limits some filters (see [Browse by Genre and Filters](/help/discover/browse-by-genre-and-filters)).
+You can narrow a search to **Shows** or **Movies**. Other filters are for browsing: [Browse by Genre and Filters](/help/discover/browse-by-genre-and-filters).
 
 ## Browse Trending Today
 
-If the search box is empty, Discover shows **Trending Today** plus a browsable grid of content.
+If the search box is empty, Discover shows a grid of titles to browse. **Trending Today** is below it until you filter or sort.
 
 - Scroll to explore, then use **Load More** to fetch additional pages.
-- If you don’t see anything, check that your filters are cleared (or try again later).
+- If nothing matches, remove a filter or select **Clear All**.
 
 ## Next Step
```

Delete `public/help/discover/discover-filters.png`, which shows the old panel.

- [ ] **Step 6: Run everything**

Run: `pnpm typecheck && pnpm lint:ci && pnpm test`
Expected: PASS. If types complain about `tmdb/genres` in `.next/types`, that folder is from an old build: delete `.next/types`.

- [ ] **Step 7: Commit**

```bash
git add -A
git commit -m "feat: rebuild Discover around filters that are always in reach

Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"
```

### Task 6: Try it, and finish

**Files:**
- Delete: `docs/superpowers/specs/2026-12-30-redesign-briefs.md`, once PRs #82 and #83 are merged

- [ ] **Step 1: Run every check on the final code**

```bash
pnpm typecheck
pnpm lint:ci
pnpm test
pnpm test:db
pnpm build
```

- [ ] **Step 2: Try the page in a browser**, on `pnpm dev` (Strict Mode, so dialogs are tested at their hardest) against the real TMDB, at 390, 820 and 1280px. Use two users: one with a country and two saved services, one with a country and none.

| Try | Expect |
| --- | --- |
| Each sort with All, Shows and Movies | Top Rated is not led by titles with one vote. Newest has nothing after today. All is in order within a page. |
| Sci-Fi and Mystery, then On My Services | Both types, matching any. The results change, and dim while they load. |
| Horror with All, then Shows | Films only, then Horror is dropped |
| Filter, open Lists, go back. Then reload. | Same filters both times |
| Select Discover in the navigation while filtered | Filters cleared |
| On a phone: open Filters, pick, Show Results | Applied. Nothing changes before. |
| On a phone: open Filters, pick, go back | Dialog closes, filters unchanged, still on Discover |
| On a phone: remove a chip | Focus moves to the next chip, or to Filters |
| Open a title while filtered, and close it | Filters kept |
| `/search?genre=western&released=older&type=tv&sort=rated&services=1` | "Nothing matches those filters" and Clear All |
| Search for "amélie", then clear it | Only the type filter while searching. The filters come back. |
| The user with no services | Switch disabled, with Choose Your Services |
| The console, over several loads | No hydration warnings |

No sideways scroll at any width.

- [ ] **Step 3: Run the end-to-end suite** (`pnpm e2e:all`, ports 3100 and 5433, about six minutes). It does not cover Discover, but its pages share the card and the TMDB client. Never loosen a check to make it pass.

- [ ] **Step 4: Remove the briefs**, if both pull requests have merged. This was the last piece. Fix any link to the file:

```bash
git grep -n "redesign-briefs"
```

- [ ] **Step 5: Push the branch.** Do not open a pull request without asking. When there is one, its description says there is no migration and no new secret, and that a Discover tab left open across the deploy shows unfiltered results until it is reloaded.
