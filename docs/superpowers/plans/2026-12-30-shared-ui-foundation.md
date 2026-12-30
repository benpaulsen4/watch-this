# Shared UI Foundation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. Tasks run in the waves below, with 2-3 agents at once.

**Goal:** Give every signed-in page one navigation and one heading, and replace the content card, list card, poster grid and button sizes they share.

**Architecture:** A `(shell)` route group gets a server layout that reads the session and renders a client `AppShell` (top bar, top nav, phone tab bar). It never redirects; `requireUser` in each page stays the auth boundary. Pages draw their own title and actions with `PageHeading`. `PosterGrid`, `ContentCard` and `ListCard` are plain components with no data of their own.

**Tech Stack:** Next.js 16 (app router), React 19.2, Tailwind 4, react-aria, lucide-react, Vitest + Testing Library (jsdom), Playwright.

**Spec:** `docs/superpowers/specs/2026-12-30-shared-ui-foundation-design.md`

## Global Constraints

- No database, API or TMDB changes. No new dependencies.
- No URL changes.
- Secondary buttons are the same height as primary ones, 40px. `size="sm"` stays only for controls repeated inside dense rows.
- The tab bar shows below `md` (768px), the top nav from `md`. The top bar is 64px; the tab bar is 68px plus `env(safe-area-inset-bottom)`.
- Shell layers stay below modals: the shell is `z-40`, modals are `z-50`.
- Selected navigation items use `bg-red-500/20`, `border-red-500/30`, `text-red-400` and `aria-current="page"`.
- The shell layout must never redirect.
- No Calendar item, not even disabled, until that page exists.
- Comments are concise, add something the code does not say, and do not describe state that goes stale.
- Commit messages end with `Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>`.
- Before each commit: the task's tests, `pnpm typecheck` and `pnpm lint:ci`.

## Running the tasks in parallel

| Wave | Track A | Track B | Track C |
| --- | --- | --- | --- |
| 1 | Task 1, then Task 2 | Task 3, then Task 4 | Task 5, then Task 6 |
| 2 | Task 7 | | |
| 3 | Task 8, then Task 9 | Task 10 | |
| 4 | Task 11 | | |

- Tracks in a wave change no common files and need nothing from each other. One agent takes a whole track. A wave starts when the one before it is merged and passing.
- Give each track its own worktree and branch, made from the current tip of `homepage-for-you-release-calendar`, and run `pnpm install` there. Agents sharing one checkout would see each other's half-finished types and commit each other's files.
- After a wave, cherry-pick each track onto `homepage-for-you-release-calendar` in the order A, B, C. Then run `pnpm typecheck`, `pnpm lint:ci` and `pnpm test` once on the result.
- Only Task 11 uses port 3100 and the end-to-end database, so nothing competes for them.

## How this plan was checked

The code below was written and run in a throwaway copy of the repo, then copied here by script.

- **Checked:** each task's tests fail before its code and pass after it, with types clean. The three wave 1 tracks each pass on their own, from the same starting commit. The finished code passes the full unit suite, lint, types and a production build. My Lists, a list, My Profile and the signed-out bar were rendered at 390, 820 and 1280px with stand-in posters and match the mockups, with no sideways scroll.
- **Not checked:** the end-to-end suite, real TMDB posters, the card-to-modal morph, the dashboard, Discover, Activity and recap pages by eye, and a real iPhone. Task 11 covers these.

## Applying the diffs

Each diff is against the task's starting point. Save it to a file outside the repo and run `git apply <file>`, or make the edit by hand. If one does not apply, the file has changed since this was written: read it and make the same change.

## Deviations from the spec (decided while planning)

- **Ratings stay percentages** ("83%"), as the app shows them today. The mockups drew "8.4".
- **List facts keep their icons** beside the words ("Public", "3 collaborators", "24 items") instead of being joined with bullets. They wrap cleanly on a phone.
- **`PageHeading` also takes `stackActions`**, for the full-width row of actions a list has on phones.
- **Four more buttons grow to 40px** than the spec names: the two in the empty activity feed, and the ones under the "No Series Finale" and "could not be loaded" notices. They follow the same rule.
- **Help's back link gets an accessible name.** It looks the same.
- **More end-to-end files change** than `70-share-button.e2e.ts`: specs 40, 41 and 90 and `support/profile.ts` also look for things that move or are renamed.
- **Three help screenshots are retaken**: `recap-top.webp`, `recap-phone.webp` and `no-series-finale.webp`. None of the others shows a header or card this changes, apart from the two the spec leaves for later.

## File Map

| File | Change | Responsibility |
| --- | --- | --- |
| `src/lib/auth/session-user.ts` | Create | The signed-in user, looked up once per server render |
| `src/lib/auth/signed-out.ts` | Create | Tells "no session" from "the check failed" |
| `src/lib/auth/client.ts`, `AuthProvider.tsx` | Modify | Use it |
| `src/components/content/PosterGrid.tsx` | Create | The one grid for content cards and their skeletons |
| `src/components/content/ContentCard.tsx`, `ContentCardSkeleton.tsx` | Modify | New look, `readOnly` |
| `src/components/lists/ListCard.tsx` | Rewrite | New look |
| `src/components/shell/PageHeading.tsx`, `ClampedText.tsx` | Create | Title, back link, facts, description, actions |
| `src/components/shell/nav.ts` | Create | The navigation items, and which one a path belongs to |
| `src/components/shell/TopBar.tsx` | Create | The bar alone, for the auth and invite pages to reuse |
| `src/components/shell/AppShell.tsx` | Create | Bar, navs, profile button or Sign In |
| `src/app/(authenticated)/(shell)/` | Create, move | Layout, and every signed-in page but the story |
| `src/components/{lists,search,profile,activity,series-finale}/` | Modify | Headings, tabs, button sizes |
| `src/components/ui/PageHeader.tsx` | Modify | Help Center only |
| `e2e/series-finale/` | Modify | Find things where they moved to |
| `content/help/`, `docs/architecture/`, `.design-sync/` | Modify | Documentation |


---

### Task 1: One session lookup, and an honest session check

**Depends on:** nothing

**Files:**
- Create: `src/lib/auth/signed-out.ts`, `src/lib/auth/session-user.ts`
- Modify: `src/lib/auth/client.ts`, `src/components/providers/AuthProvider.tsx`, `src/app/(authenticated)/requireUser.ts`, `src/components/lists/ListItems.tsx`, `src/components/lists/ListRecommendations.tsx`
- Test: `src/lib/auth/client.test.ts`

**Interfaces:**
- Produces: `isSignedOut(error: unknown): boolean`; `getSessionUser(): Promise<User | null>` (the database user, one lookup per server render); `getCurrentSession()` returns `null` only when the server says there is no session and throws for every other failure.

- [ ] **Step 1: Write the failing test**

Create `src/lib/auth/client.test.ts`:

```ts
import { afterEach, describe, expect, it, vi } from "vitest";

import { getCurrentSession } from "./client";

function answer(status: number, body: unknown) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => Response.json(body, { status })),
  );
}

describe("getCurrentSession", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("returns the session when there is one", async () => {
    answer(200, { user: { id: "u1", username: "alice" } });

    await expect(getCurrentSession()).resolves.toEqual({
      user: { id: "u1", username: "alice" },
    });
  });

  it.each(["unauthenticated", "invalidSession"])(
    "returns null when the server answers %s",
    async (code) => {
      answer(401, { error: "Authentication required", code });

      await expect(getCurrentSession()).resolves.toBeNull();
    },
  );

  it.each([429, 500])("rethrows a %i", async (status) => {
    answer(status, { error: "Nope" });

    await expect(getCurrentSession()).rejects.toMatchObject({ status });
  });

  it("rethrows a request that never got an answer", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("offline")));

    await expect(getCurrentSession()).rejects.toThrow();
  });
});
```

- [ ] **Step 2: Run it to see it fail**

Run: `pnpm vitest run src/lib/auth/client.test.ts`
Expected: FAIL, 3 of 6: `rethrows a 429`, `rethrows a 500` and `rethrows a request that never got an answer`.

- [ ] **Step 3: Tell signed out from failed**

`isSignedOut` gets its own file because `AuthProvider.test.tsx` mocks all of `@/lib/auth/client`.

Create `src/lib/auth/signed-out.ts`:

```ts
import { ApiError } from "@/lib/api/client";

/** Whether the server said there is no session, as opposed to the request failing. */
export function isSignedOut(error: unknown) {
  return (
    error instanceof ApiError &&
    (error.code === "unauthenticated" || error.code === "invalidSession")
  );
}
```

Apply to `src/lib/auth/client.ts`:

```diff
diff --git a/src/lib/auth/client.ts b/src/lib/auth/client.ts
--- a/src/lib/auth/client.ts
+++ b/src/lib/auth/client.ts
@@ -9,6 +9,8 @@ import * as authApi from "@/lib/auth/contract";
 import type { SessionUser } from "@/lib/auth/types";
 import * as devicesApi from "@/lib/profile/devices/contract";
 
+import { isSignedOut } from "./signed-out";
+
 export interface RegistrationOptions {
   username: string;
   deviceName?: string;
@@ -100,12 +102,13 @@ export function verifyClaimRegistration({
   });
 }
 
-// Get current user session, or null when signed out or unreachable
+/** The current session, or null when signed out. Throws when the check fails. */
 export async function getCurrentSession() {
   try {
     return await api(authApi.getSession);
-  } catch {
-    return null;
+  } catch (error) {
+    if (isSignedOut(error)) return null;
+    throw error;
   }
 }
 
```

Apply to `src/components/providers/AuthProvider.tsx`:

```diff
diff --git a/src/components/providers/AuthProvider.tsx b/src/components/providers/AuthProvider.tsx
--- a/src/components/providers/AuthProvider.tsx
+++ b/src/components/providers/AuthProvider.tsx
@@ -16,6 +16,7 @@ import { useProgressRouter } from "@/hooks/useProgressRouter";
 import { api, ApiError, errorMessage } from "@/lib/api/client";
 import { getCurrentSession, User } from "@/lib/auth/client";
 import * as authApi from "@/lib/auth/contract";
+import { isSignedOut } from "@/lib/auth/signed-out";
 import * as streamingApi from "@/lib/profile/streaming/contract";
 import { StreamingPreferences } from "@/lib/profile/streaming/types";
 
@@ -40,14 +41,6 @@ interface AuthContextType extends AuthState {
   clearAuth: () => void;
 }
 
-/** The answer to a request made without a valid session. */
-function isSignedOut(error: unknown) {
-  return (
-    error instanceof ApiError &&
-    (error.code === "unauthenticated" || error.code === "invalidSession")
-  );
-}
-
 const AuthContext = createContext<AuthContextType | undefined>(undefined);
 
 export function AuthProvider({ children }: { children: React.ReactNode }) {
```

- [ ] **Step 4: Look the user up once per render**

React's `cache` only de-duplicates inside a server render, so the unit tests cannot show it. Task 11 checks it by hand.

Create `src/lib/auth/session-user.ts`:

```ts
import { cookies } from "next/headers";
import { cache } from "react";

import { getCurrentUser } from "@/lib/auth/webauthn";

/**
 * The signed-in user, or null. Looked up once per server render, however many
 * layouts, pages and components ask.
 */
export const getSessionUser = cache(async () => {
  const session = (await cookies()).get("session");
  return getCurrentUser(session?.value);
});
```

Apply to `src/app/(authenticated)/requireUser.ts`:

```diff
diff --git a/src/app/(authenticated)/requireUser.ts b/src/app/(authenticated)/requireUser.ts
--- a/src/app/(authenticated)/requireUser.ts
+++ b/src/app/(authenticated)/requireUser.ts
@@ -1,8 +1,7 @@
-import { cookies } from "next/headers";
 import { redirect } from "next/navigation";
 
 import type { User as ClientUser } from "@/lib/auth/client";
-import { getCurrentUser } from "@/lib/auth/webauthn";
+import { getSessionUser } from "@/lib/auth/session-user";
 import type { User as DbUser } from "@/lib/db";
 
 /**
@@ -15,9 +14,7 @@ import type { User as DbUser } from "@/lib/db";
  * also have to narrow `user` to non-null before they can use it.
  */
 export async function requireUser(pathname: string) {
-  const resolvedCookies = await cookies();
-  const sessionCookie = resolvedCookies.get("session");
-  const user = await getCurrentUser(sessionCookie?.value);
+  const user = await getSessionUser();
 
   if (user === null) {
     redirect(`/auth?redirect=${encodeURIComponent(pathname)}`);
```

Apply to `src/components/lists/ListItems.tsx`:

```diff
diff --git a/src/components/lists/ListItems.tsx b/src/components/lists/ListItems.tsx
--- a/src/components/lists/ListItems.tsx
+++ b/src/components/lists/ListItems.tsx
@@ -1,9 +1,8 @@
 import { Plus } from "lucide-react";
-import { cookies } from "next/headers";
 import Link from "next/link";
 
 import { Button } from "@/components/ui/Button";
-import { getCurrentUser } from "@/lib/auth/webauthn";
+import { getSessionUser } from "@/lib/auth/session-user";
 import { WatchStatusEnum } from "@/lib/db/schema";
 import { getListItems } from "@/lib/lists/service";
 
@@ -20,9 +19,7 @@ export default async function ListItems({
   watchStatus,
   sortOrder,
 }: ListItemsProps) {
-  const resolvedCookies = await cookies();
-  const sessionCookie = resolvedCookies.get("session");
-  const user = await getCurrentUser(sessionCookie?.value);
+  const user = await getSessionUser();
 
   if (!user) return null;
 
```

Apply to `src/components/lists/ListRecommendations.tsx`:

```diff
diff --git a/src/components/lists/ListRecommendations.tsx b/src/components/lists/ListRecommendations.tsx
--- a/src/components/lists/ListRecommendations.tsx
+++ b/src/components/lists/ListRecommendations.tsx
@@ -1,6 +1,5 @@
-import { cookies } from "next/headers";
 
-import { getCurrentUser } from "@/lib/auth/webauthn";
+import { getSessionUser } from "@/lib/auth/session-user";
 import { getListRecommendations } from "@/lib/lists/recommendations";
 
 import { ListItemWrapper } from "./ListItemWrapper";
@@ -12,9 +11,7 @@ interface ListRecommendationsProps {
 export default async function ListRecommendations({
   listId,
 }: ListRecommendationsProps) {
-  const resolvedCookies = await cookies();
-  const sessionCookie = resolvedCookies.get("session");
-  const user = await getCurrentUser(sessionCookie?.value);
+  const user = await getSessionUser();
 
   if (!user) return null;
 
```

- [ ] **Step 5: Run the tests, types and lint**

Run: `pnpm vitest run src/lib/auth src/components/providers src/components/lists "src/app/(authenticated)"`
Expected: PASS, including all 6 in `client.test.ts`.

Run: `pnpm typecheck && pnpm lint:ci`
Expected: no errors, no warnings.

- [ ] **Step 6: Commit**

```bash
git add src/lib/auth src/components/providers src/components/lists "src/app/(authenticated)"
git commit -m "fix: treat only a missing session as signed out, and read it once per render" -m "Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"
```


---

### Task 2: One poster grid

**Depends on:** Task 1 (both change `ListItems` and `ListRecommendations`)

**Files:**
- Create: `src/components/content/PosterGrid.tsx`
- Modify: `src/app/(authenticated)/dashboard/page.tsx`, `src/app/(authenticated)/lists/[id]/page.tsx`, `src/components/lists/ListItems.tsx`, `src/components/lists/ListRecommendations.tsx`, `src/components/search/SearchClient.tsx`
- Test: `src/components/content/PosterGrid.test.tsx`

**Interfaces:**
- Produces: `<PosterGrid skeletonCount?: number className?: string>{children}</PosterGrid>`. With `skeletonCount` it draws that many `ContentCardSkeleton`s instead of its children.

- [ ] **Step 1: Write the failing test**

Create `src/components/content/PosterGrid.test.tsx`:

```tsx
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { PosterGrid } from "./PosterGrid";

describe("PosterGrid", () => {
  it("lays out its children", () => {
    render(
      <PosterGrid>
        <p>Card</p>
      </PosterGrid>,
    );

    expect(screen.getByText("Card").parentElement).toHaveClass("grid");
  });

  it("draws loading cards in the same grid", () => {
    const { container, rerender } = render(<PosterGrid skeletonCount={3} />);
    expect(screen.getAllByLabelText("Loading content")).toHaveLength(3);
    const loading = container.firstElementChild!.className;

    rerender(
      <PosterGrid>
        <p>Card</p>
      </PosterGrid>,
    );

    expect(container.firstElementChild!.className).toBe(loading);
  });
});
```

- [ ] **Step 2: Run it to see it fail**

Run: `pnpm vitest run src/components/content/PosterGrid.test.tsx`
Expected: FAIL, `Failed to resolve import "./PosterGrid"`.

- [ ] **Step 3: Create the grid**

Create `src/components/content/PosterGrid.tsx`:

```tsx
import { cn } from "@/lib/utils";

import { ContentCardSkeleton } from "./ContentCardSkeleton";

interface PosterGridProps {
  children?: React.ReactNode;
  /** Draws this many loading cards instead of children. */
  skeletonCount?: number;
  className?: string;
}

/** The grid for content cards, loading or loaded. */
export function PosterGrid({
  children,
  skeletonCount,
  className,
}: PosterGridProps) {
  return (
    <div
      className={cn(
        "grid grid-cols-2 gap-6 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6",
        className,
      )}
    >
      {skeletonCount === undefined
        ? children
        : Array.from({ length: skeletonCount }, (_, i) => (
            <ContentCardSkeleton key={i} index={i} />
          ))}
    </div>
  );
}
```

- [ ] **Step 4: Use it for all eight copies**

Apply to `src/app/(authenticated)/dashboard/page.tsx`:

```diff
diff --git a/src/app/(authenticated)/dashboard/page.tsx b/src/app/(authenticated)/dashboard/page.tsx
--- a/src/app/(authenticated)/dashboard/page.tsx
+++ b/src/app/(authenticated)/dashboard/page.tsx
@@ -3,7 +3,7 @@ import Link from "next/link";
 import { Suspense } from "react";
 
 import { ActivityFeed } from "@/components/activity/ActivityFeed";
-import { ContentCardSkeleton } from "@/components/content/ContentCardSkeleton";
+import { PosterGrid } from "@/components/content/PosterGrid";
 import TrendingStrip from "@/components/content/TrendingStrip";
 import { SeriesFinaleBanner } from "@/components/series-finale/SeriesFinaleBanner";
 import { Button } from "@/components/ui/Button";
@@ -12,6 +12,9 @@ import { ProfileImage } from "@/components/ui/ProfileImage";
 
 import { requireUser } from "../requireUser";
 
+// Six cards would leave a half-empty second row in the four-column grid.
+const TRENDING = "md:max-xl:[&>*:nth-child(n+5)]:hidden";
+
 export default async function DashboardPage() {
   const user = await requireUser("/dashboard");
 
@@ -59,15 +62,13 @@ export default async function DashboardPage() {
             </Button>
           </div>
 
-          <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-6">
-            <Suspense
-              fallback={Array.from({ length: 6 }).map((_, i) => (
-                <ContentCardSkeleton key={i} index={i} />
-              ))}
-            >
+          <Suspense
+            fallback={<PosterGrid skeletonCount={6} className={TRENDING} />}
+          >
+            <PosterGrid className={TRENDING}>
               <TrendingStrip items={6} userId={user.id} />
-            </Suspense>
-          </div>
+            </PosterGrid>
+          </Suspense>
         </section>
       </main>
     </div>
```

Apply to `src/app/(authenticated)/lists/[id]/page.tsx`:

```diff
diff --git a/src/app/(authenticated)/lists/[id]/page.tsx b/src/app/(authenticated)/lists/[id]/page.tsx
--- a/src/app/(authenticated)/lists/[id]/page.tsx
+++ b/src/app/(authenticated)/lists/[id]/page.tsx
@@ -1,7 +1,7 @@
 import { notFound } from "next/navigation";
 import { Suspense } from "react";
 
-import { ContentCardSkeleton } from "@/components/content/ContentCardSkeleton";
+import { PosterGrid } from "@/components/content/PosterGrid";
 import { ListFilters } from "@/components/lists/ListFilters";
 import ListHeader from "@/components/lists/ListHeader";
 import ListItems from "@/components/lists/ListItems";
@@ -64,13 +64,9 @@ export default async function ListDetailsPage({
         <Suspense
           key={JSON.stringify({ watchStatus, sortOrder })}
           fallback={
-            <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-6">
-              {Array.from({
-                length: Math.max(1, Math.min(list.itemCount || 12, 12)),
-              }).map((_, i) => (
-                <ContentCardSkeleton key={i} index={i} />
-              ))}
-            </div>
+            <PosterGrid
+              skeletonCount={Math.max(1, Math.min(list.itemCount || 12, 12))}
+            />
           }
         >
           <ListItems
@@ -87,11 +83,7 @@ export default async function ListDetailsPage({
                 <h2 className="text-xl font-semibold text-gray-100 mb-6">
                   Recommended
                 </h2>
-                <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-6">
-                  {Array.from({ length: 6 }).map((_, i) => (
-                    <ContentCardSkeleton key={i} index={i} />
-                  ))}
-                </div>
+                <PosterGrid skeletonCount={6} />
               </div>
             }
           >
```

Apply to `src/components/lists/ListItems.tsx`:

```diff
diff --git a/src/components/lists/ListItems.tsx b/src/components/lists/ListItems.tsx
--- a/src/components/lists/ListItems.tsx
+++ b/src/components/lists/ListItems.tsx
@@ -1,6 +1,7 @@
 import { Plus } from "lucide-react";
 import Link from "next/link";
 
+import { PosterGrid } from "@/components/content/PosterGrid";
 import { Button } from "@/components/ui/Button";
 import { getSessionUser } from "@/lib/auth/session-user";
 import { WatchStatusEnum } from "@/lib/db/schema";
@@ -56,7 +57,7 @@ export default async function ListItems({
   }
 
   return (
-    <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-6">
+    <PosterGrid>
       {items.map((item, index) => {
         const { listItemId, createdAt, ...contentData } = item;
         return (
@@ -71,6 +72,6 @@ export default async function ListItems({
           />
         );
       })}
-    </div>
+    </PosterGrid>
   );
 }
```

Apply to `src/components/lists/ListRecommendations.tsx`:

```diff
diff --git a/src/components/lists/ListRecommendations.tsx b/src/components/lists/ListRecommendations.tsx
--- a/src/components/lists/ListRecommendations.tsx
+++ b/src/components/lists/ListRecommendations.tsx
@@ -1,4 +1,5 @@
 
+import { PosterGrid } from "@/components/content/PosterGrid";
 import { getSessionUser } from "@/lib/auth/session-user";
 import { getListRecommendations } from "@/lib/lists/recommendations";
 
@@ -30,7 +31,7 @@ export default async function ListRecommendations({
         </div>
       </div>
 
-      <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-6">
+      <PosterGrid>
         {recommendations.map((content) => (
           <ListItemWrapper
             key={`${content.contentType}:${content.tmdbId}`}
@@ -39,7 +40,7 @@ export default async function ListRecommendations({
             showWatchStatus={true}
           />
         ))}
-      </div>
+      </PosterGrid>
     </section>
   );
 }
```

Apply to `src/components/search/SearchClient.tsx`:

```diff
diff --git a/src/components/search/SearchClient.tsx b/src/components/search/SearchClient.tsx
--- a/src/components/search/SearchClient.tsx
+++ b/src/components/search/SearchClient.tsx
@@ -13,7 +13,7 @@ import type { TMDBGenre } from "@/lib/tmdb/client";
 import * as tmdbApi from "@/lib/tmdb/contract";
 
 import { ContentCard } from "../content/ContentCard";
-import { ContentCardSkeleton } from "../content/ContentCardSkeleton";
+import { PosterGrid } from "../content/PosterGrid";
 import { PageHeader } from "../ui/PageHeader";
 
 type ContentType = "all" | "movie" | "tv";
@@ -245,14 +245,10 @@ export function SearchClient({ genres, children }: SearchClientProps) {
           </div>
 
           {searchLoading || contentLoading ? (
-            <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-6">
-              {Array.from({ length: 20 }).map((_, i) => (
-                <ContentCardSkeleton key={i} index={i} />
-              ))}
-            </div>
+            <PosterGrid skeletonCount={20} />
           ) : displayContent.length > 0 ? (
             <>
-              <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-6">
+              <PosterGrid>
                 {/* Content type is part of the key because a TMDB id is only
                     unique within a type, and this list is "all" by default. */}
                 {displayContent.map((item, index) => (
@@ -263,7 +259,7 @@ export function SearchClient({ genres, children }: SearchClientProps) {
                     style={{ "--i": index } as React.CSSProperties}
                   />
                 ))}
-              </div>
+              </PosterGrid>
 
               {!searchQuery && discoverQuery.hasNextPage && (
                 <div className="flex justify-center mt-8">
@@ -297,9 +293,7 @@ export function SearchClient({ genres, children }: SearchClientProps) {
                 Trending Today
               </h3>
             </div>
-            <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-6">
-              {children}
-            </div>
+            <PosterGrid>{children}</PosterGrid>
           </section>
         )}
       </main>
```

Run: `grep -rn 'xl:grid-cols-6' src --include='*.tsx'`
Expected: only `PosterGrid.tsx` (and its test).

- [ ] **Step 5: Run the tests, types and lint**

Run: `pnpm vitest run src/components/content/PosterGrid.test.tsx src/components/lists src/components/search "src/app/(authenticated)"`
Expected: PASS, including both `PosterGrid` tests.

Run: `pnpm typecheck && pnpm lint:ci`
Expected: no errors, no warnings.

- [ ] **Step 6: Commit**

```bash
git add src/components "src/app/(authenticated)"
git commit -m "refactor: draw every poster grid with one component" -m "Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"
```


---

### Task 3: Content card

**Depends on:** nothing

**Files:**
- Modify: `src/components/content/ContentCard.tsx`, `src/components/content/ContentCardSkeleton.tsx`, `src/lib/utils.ts`
- Test: `src/components/content/ContentCard.test.tsx`, `src/components/content/ContentCardSkeleton.test.tsx`

**Interfaces:**
- Produces: `ContentCard` gains `readOnly?: boolean`; every other prop is unchanged. `formatReleaseYear` in `src/lib/utils.ts` returns the year, or `"TBA"` for the epoch and for an invalid date.

- [ ] **Step 1: Write the failing tests**

Apply to `src/components/content/ContentCard.test.tsx`:

```diff
diff --git a/src/components/content/ContentCard.test.tsx b/src/components/content/ContentCard.test.tsx
--- a/src/components/content/ContentCard.test.tsx
+++ b/src/components/content/ContentCard.test.tsx
@@ -115,10 +115,48 @@ describe("ContentCard", () => {
 
     renderWithQuery(<ContentCard content={movie} />);
     expect(screen.getByText(/Test Movie/i)).toBeInTheDocument();
-    expect(screen.getByText("2024")).toBeInTheDocument();
-    const genreLabels = screen.getAllByText(/Movie/i);
-    expect(genreLabels.length).toBeGreaterThan(0);
+    expect(screen.getByText("Movie · 2024")).toBeInTheDocument();
     expect(screen.getByText("83%")).toBeInTheDocument();
+    expect(screen.getByText("Planning")).toBeInTheDocument();
+  });
+
+  const unreleased: TMDBContent = {
+    tmdbId: 5,
+    contentType: "movie",
+    title: "Someday",
+    overview: "",
+    posterPath: null,
+    backdropPath: null,
+    releaseDate: new Date(0).toISOString(),
+    voteAverage: 0,
+    voteCount: 0,
+    genreIds: [],
+    popularity: 0,
+    adult: false,
+    watchStatus: "planning",
+    statusUpdatedAt: null,
+  };
+
+  it("shows no rating and no year for an undated, unrated title", () => {
+    renderWithQuery(<ContentCard content={unreleased} />);
+
+    expect(screen.getByText("Movie · TBA")).toBeInTheDocument();
+    expect(screen.queryByText("N/A")).not.toBeInTheDocument();
+  });
+
+  it("neither shows nor changes a status when read-only", () => {
+    renderWithQuery(<ContentCard content={unreleased} readOnly />);
+    const card = screen.getByRole("button", { name: "Someday, movie" });
+
+    expect(screen.queryByText("Planning")).not.toBeInTheDocument();
+    expect(card).not.toHaveAccessibleDescription();
+
+    longPress(card);
+
+    expect(fetchMock).not.toHaveBeenCalledWith(
+      expect.stringContaining("/api/status"),
+      expect.anything(),
+    );
   });
 
   it("keeps the poster slot loading until the image arrives", () => {
```

Apply to `src/components/content/ContentCardSkeleton.test.tsx`:

```diff
diff --git a/src/components/content/ContentCardSkeleton.test.tsx b/src/components/content/ContentCardSkeleton.test.tsx
--- a/src/components/content/ContentCardSkeleton.test.tsx
+++ b/src/components/content/ContentCardSkeleton.test.tsx
@@ -8,7 +8,6 @@ describe("ContentCardSkeleton", () => {
     render(<ContentCardSkeleton />);
     const card = screen.getByLabelText("Loading content");
     expect(card).toBeInTheDocument();
-    // Contains placeholder artwork (Play icon container)
-    expect(card.querySelector(".h-64.w-full")).toBeTruthy();
+    expect(card.querySelector(".aspect-2\\/3 svg")).toBeTruthy();
   });
 });
```

- [ ] **Step 2: Run them to see them fail**

Run: `pnpm vitest run src/components/content/ContentCard.test.tsx src/components/content/ContentCardSkeleton.test.tsx`
Expected: FAIL, 4 of 13: the title and badges test, the undated title, read-only, and the skeleton label.

- [ ] **Step 3: Restyle the card**

The card no longer uses `Card`, so it sets `role` and `tabIndex` itself. The `data-morph` attributes stay: `src/lib/morph.ts` finds the poster by them.

Apply to `src/lib/utils.ts`:

```diff
diff --git a/src/lib/utils.ts b/src/lib/utils.ts
--- a/src/lib/utils.ts
+++ b/src/lib/utils.ts
@@ -19,3 +19,13 @@ export function formatVoteAverage(
   }
   return `${Math.round(voteAverage * 10)}%`;
 }
+
+/**
+ * The year of a release, or "TBA" without one. A cached title with no date is
+ * stored as the epoch.
+ */
+export function formatReleaseYear(releaseDate: string): string {
+  const date = new Date(releaseDate);
+  const time = date.getTime();
+  return Number.isNaN(time) || time === 0 ? "TBA" : `${date.getUTCFullYear()}`;
+}
```

Apply to `src/components/content/ContentCard.tsx`:

```diff
diff --git a/src/components/content/ContentCard.tsx b/src/components/content/ContentCard.tsx
--- a/src/components/content/ContentCard.tsx
+++ b/src/components/content/ContentCard.tsx
@@ -12,10 +12,8 @@ import type { WatchStatusEnum } from "@/lib/db/schema";
 import * as episodesApi from "@/lib/episodes/contract";
 import { morph } from "@/lib/morph";
 import { getImageUrl } from "@/lib/tmdb/client";
-import { cn, formatVoteAverage } from "@/lib/utils";
+import { cn, formatReleaseYear, formatVoteAverage } from "@/lib/utils";
 
-import { Badge } from "../ui/Badge";
-import { Card } from "../ui/Card";
 import { ContentDetailsModal } from "./ContentDetailsModal";
 import { StatusBadge } from "./StatusBadge";
 
@@ -32,6 +30,8 @@ export interface ContentCardProps extends Omit<
   currentListId?: string;
   // Watch status props
   showWatchStatus?: boolean;
+  /** For signed-out visitors: opens the details, but shows and changes no status. */
+  readOnly?: boolean;
 }
 
 const ContentCard = forwardRef<HTMLDivElement, ContentCardProps>(
@@ -43,6 +43,7 @@ const ContentCard = forwardRef<HTMLDivElement, ContentCardProps>(
       showAddedDate = false,
       currentListId,
       showWatchStatus = true,
+      readOnly = false,
       className,
       onListInclusionChanged,
       ...props
@@ -145,6 +146,7 @@ const ContentCard = forwardRef<HTMLDivElement, ContentCardProps>(
 
     const { longPressProps } = useLongPress({
       pointerType: "touch",
+      isDisabled: readOnly,
       onLongPress: () => {
         void handleQuickComplete();
       },
@@ -173,17 +175,15 @@ const ContentCard = forwardRef<HTMLDivElement, ContentCardProps>(
       posterRef.current?.closest<HTMLElement>("[data-morph=card]") ?? null;
 
     const posterUrl = getImageUrl(content.posterPath, "w342");
-    const year = new Date(content.releaseDate).getFullYear();
 
     return (
       <>
-        <Card
+        <div
           ref={ref}
-          variant="entertainment"
-          hover="lift"
-          size="sm"
+          role="button"
+          tabIndex={0}
           className={cn(
-            "group cursor-pointer overflow-hidden select-none [-webkit-touch-callout:none]",
+            "group min-w-0 cursor-pointer select-none rounded-xl transition-transform [-webkit-touch-callout:none] hover:-translate-y-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500 focus-visible:ring-offset-2 focus-visible:ring-offset-gray-950",
             className,
           )}
           data-morph="card"
@@ -192,12 +192,12 @@ const ContentCard = forwardRef<HTMLDivElement, ContentCardProps>(
           }`}
           {...mergeProps(props, pressProps, longPressProps)}
         >
-          <div className="relative">
+          <div className="relative aspect-2/3 overflow-hidden rounded-xl ring-1 ring-gray-800">
             <div
               ref={posterRef}
               data-morph="poster"
               className={cn(
-                "relative h-64 w-full rounded-lg bg-gray-700",
+                "relative h-full w-full bg-gray-700",
                 posterUrl && !isPosterLoaded && "animate-pulse",
               )}
             >
@@ -208,16 +208,16 @@ const ContentCard = forwardRef<HTMLDivElement, ContentCardProps>(
                 <Image
                   src={posterUrl}
                   alt={content.title}
-                  width={200}
-                  height={300}
+                  fill
+                  sizes="(min-width: 1280px) 190px, (min-width: 768px) 25vw, (min-width: 640px) 33vw, 50vw"
                   onLoad={() => setIsPosterLoaded(true)}
                   className={cn(
-                    "relative w-full h-64 object-cover rounded-lg transition-opacity duration-200",
+                    "object-cover transition-opacity duration-200",
                     isPosterLoaded ? "opacity-100" : "opacity-0",
                   )}
                 />
               ) : (
-                <div className="flex h-64 w-full items-center justify-center rounded-lg bg-gray-700">
+                <div className="flex h-full w-full items-center justify-center">
                   <Play className="h-12 w-12 text-gray-400" />
                 </div>
               )}
@@ -227,7 +227,7 @@ const ContentCard = forwardRef<HTMLDivElement, ContentCardProps>(
             {showTickAnimation && (
               <div
                 className={cn(
-                  "absolute inset-0 bg-green-500/80 rounded-lg flex items-center justify-center backdrop-blur-sm",
+                  "absolute inset-0 bg-green-500/80 flex items-center justify-center backdrop-blur-sm",
                   isOverlayLeaving ? "animate-fade-out" : "animate-fade-in",
                 )}
               >
@@ -263,15 +263,17 @@ const ContentCard = forwardRef<HTMLDivElement, ContentCardProps>(
             )}
 
             {/* Rating badge */}
-            <div className="absolute top-2 left-2 flex items-center gap-1 bg-black/70 rounded-lg px-2 py-1">
-              <Star className="h-3 w-3 text-yellow-400 fill-current" />
-              <span className="text-xs text-white font-medium">
-                {formatVoteAverage(content.voteAverage)}
-              </span>
-            </div>
+            {content.voteAverage > 0 && (
+              <div className="absolute top-2 left-2 flex items-center gap-1 bg-black/70 rounded-lg px-2 py-1">
+                <Star className="h-3 w-3 text-yellow-400 fill-current" />
+                <span className="text-xs text-white font-medium">
+                  {formatVoteAverage(content.voteAverage)}
+                </span>
+              </div>
+            )}
 
             {/* Watch status badge */}
-            {showWatchStatus && watchStatus && (
+            {showWatchStatus && !readOnly && watchStatus && (
               <div className="absolute bottom-2 right-2">
                 <StatusBadge
                   status={watchStatus}
@@ -282,7 +284,7 @@ const ContentCard = forwardRef<HTMLDivElement, ContentCardProps>(
             )}
           </div>
 
-          <div className="mt-4">
+          <div className="mt-3">
             <h3
               data-morph="title"
               className="font-semibold text-gray-100 truncate group-hover:text-red-400 transition-colors"
@@ -290,22 +292,18 @@ const ContentCard = forwardRef<HTMLDivElement, ContentCardProps>(
               {content.title}
             </h3>
 
-            <div className="flex items-center gap-2 mt-2">
-              <Badge variant="year" size="sm">
-                {year || "TBA"}
-              </Badge>
-              <Badge variant="genre" size="sm">
-                {content.contentType === "movie" ? "Movie" : "TV Show"}
-              </Badge>
-            </div>
+            <p className="text-sm text-gray-400">
+              {content.contentType === "movie" ? "Movie" : "TV Show"} ·{" "}
+              {formatReleaseYear(content.releaseDate)}
+            </p>
 
             {showAddedDate && addedDate && (
-              <span className="text-xs text-gray-500">
+              <span className="text-xs text-gray-400">
                 Added {new Date(addedDate).toLocaleDateString()}
               </span>
             )}
           </div>
-        </Card>
+        </div>
 
         <ContentDetailsModal
           content={content}
```

Replace the contents of `src/components/content/ContentCardSkeleton.tsx`:

```tsx
import { Play } from "lucide-react";

/** Matches ContentCard's shape. */
export function ContentCardSkeleton({ index = 0 }: { index?: number }) {
  return (
    <div
      className="min-w-0 skeleton-in"
      style={{ "--i": index } as React.CSSProperties}
      aria-label="Loading content"
    >
      <div className="animate-pulse">
        <div className="flex aspect-2/3 items-center justify-center rounded-xl bg-gray-700">
          <Play className="h-12 w-12 text-gray-400" />
        </div>
        <div className="mt-3 space-y-2">
          <div className="h-5 w-3/4 rounded bg-gray-700" />
          <div className="h-4 w-1/2 rounded bg-gray-700" />
        </div>
      </div>
    </div>
  );
}
```

- [ ] **Step 4: Run the tests, types and lint**

Run: `pnpm vitest run src/components/content src/lib/morph.test.ts`
Expected: PASS, including all 13 in the two card files.

Run: `pnpm typecheck && pnpm lint:ci`
Expected: no errors, no warnings.

- [ ] **Step 5: Commit**

```bash
git add src/components/content src/lib/utils.ts
git commit -m "feat: show whole posters on content cards" -m "Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"
```


---

### Task 4: List card

**Depends on:** Task 3 only for the matching look; there is no code dependency

**Files:**
- Modify: `src/components/lists/ListCard.tsx`, `src/components/lists/ListsClient.tsx`
- Test: `src/components/lists/ListCard.test.tsx`

**Interfaces:**
- Produces: `ListCard` keeps its props (`list`, `onClick`, `className`, `style`).

- [ ] **Step 1: Write the failing test**

Replace the contents of `src/components/lists/ListCard.test.tsx`:

```tsx
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import type { ListListsResponse } from "@/lib/lists/types";

import { ListCard } from "./ListCard";

// Mock next/image to a plain img for test environment
vi.mock("next/image", () => ({
  default: (props: any) => {
    // eslint-disable-next-line jsx-a11y/alt-text
    return <img {...props} />;
  },
}));

// Mock TMDB client image helper
vi.mock("@/lib/tmdb/client", () => ({
  getImageUrl: (path: string) => `http://image.test${path}`,
}));

function makeList(
  overrides: Partial<ListListsResponse> = {},
): ListListsResponse {
  return {
    id: "l1",
    name: "Weekend Picks",
    description: null,
    listType: "mixed" as any,
    isPublic: true,
    syncWatchStatus: true,
    ownerId: "u1",
    ownerUsername: "alice" as any,
    ownerProfilePictureUrl: null as any,
    createdAt: "2024-01-01T00:00:00.000Z",
    updatedAt: "2024-01-02T00:00:00.000Z",
    itemCount: 3,
    collaborators: 2,
    posterPaths: ["/a.jpg", "/b.jpg", "/c.jpg"],
    ...overrides,
  } as unknown as ListListsResponse;
}

const images = (container: HTMLElement) =>
  Array.from(container.querySelectorAll("img"));

describe("ListCard", () => {
  it("names the list and its type and size", () => {
    const { rerender } = render(<ListCard list={makeList()} />);
    expect(
      screen.getByRole("heading", { name: "Weekend Picks" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Mixed · 3 items")).toBeInTheDocument();

    rerender(<ListCard list={makeList({ listType: "tv", itemCount: 1 })} />);
    expect(screen.getByText("TV Shows · 1 item")).toBeInTheDocument();

    rerender(<ListCard list={makeList({ listType: "movies" })} />);
    expect(screen.getByText("Movies · 3 items")).toBeInTheDocument();
  });

  it("marks a list as public, synced and shared", () => {
    render(<ListCard list={makeList({ collaborators: 1 })} />);

    expect(screen.getByText("Public")).toBeInTheDocument();
    expect(screen.getByText("Sync")).toBeInTheDocument();
    expect(screen.getByText("collaborator")).toBeInTheDocument();
  });

  it("marks nothing on a private list of one's own", () => {
    render(
      <ListCard
        list={makeList({
          isPublic: false,
          syncWatchStatus: false,
          collaborators: 0,
        })}
      />,
    );

    expect(screen.queryByText("Public")).not.toBeInTheDocument();
    expect(screen.queryByText("Private")).not.toBeInTheDocument();
    expect(screen.queryByText("Sync")).not.toBeInTheDocument();
    expect(screen.queryByText(/collaborator/)).not.toBeInTheDocument();
  });

  it("shows four posters with nothing behind them", () => {
    const { container } = render(
      <ListCard
        list={makeList({ posterPaths: ["/a.jpg", "/b.jpg", "/c.jpg", "/d.jpg"] })}
      />,
    );

    expect(images(container)).toHaveLength(4);
    expect(screen.queryByTestId("poster-backdrop")).not.toBeInTheDocument();
  });

  it.each([1, 3])("sets %i posters over a backdrop of the same art", (count) => {
    const posterPaths = ["/a.jpg", "/b.jpg", "/c.jpg"].slice(0, count);
    render(<ListCard list={makeList({ posterPaths })} />);

    const backdrop = screen.getByTestId("poster-backdrop");
    expect(backdrop).toHaveAttribute("aria-hidden", "true");
    expect(images(backdrop)).toHaveLength(count);
    expect(images(backdrop.parentElement!)).toHaveLength(count * 2);
  });

  it("says when a list is empty", () => {
    render(<ListCard list={makeList({ posterPaths: [], itemCount: 0 })} />);
    expect(screen.getByText("Nothing here")).toBeInTheDocument();
  });

  // UI-03: opening a list was mouse-only - the card was a bare div with onClick.
  it("can be opened from the keyboard", async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    render(<ListCard list={makeList()} onClick={onClick} />);

    screen.getByRole("button", { name: "Open list Weekend Picks" }).focus();
    await user.keyboard("{Enter}");

    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("keeps each poster slot loading until its poster arrives", () => {
    const { container } = render(
      <ListCard
        list={makeList({ posterPaths: ["/a.jpg", "/b.jpg", "/c.jpg", "/d.jpg"] })}
      />,
    );
    const poster = images(container)[0]!;
    expect(poster.parentElement).toHaveClass("animate-pulse");

    fireEvent.load(poster);

    expect(poster.parentElement).not.toHaveClass("animate-pulse");
    expect(poster).toHaveClass("opacity-100");
  });
});
```

- [ ] **Step 2: Run it to see it fail**

Run: `pnpm vitest run src/components/lists/ListCard.test.tsx`
Expected: FAIL, 5 of 9.

- [ ] **Step 3: Rewrite the card**

Replace the contents of `src/components/lists/ListCard.tsx`:

```tsx
"use client";

import { Globe, Popcorn, RefreshCw, Users } from "lucide-react";
import Image from "next/image";
import { forwardRef, useState } from "react";
import { usePress } from "react-aria";

import type { ListListsResponse } from "@/lib/lists/types";
import { getImageUrl } from "@/lib/tmdb/client";
import { cn } from "@/lib/utils";

export interface ListCardProps {
  list: ListListsResponse;
  onClick?: () => void;
  className?: string;
  style?: React.CSSProperties;
}

const MAX_POSTERS = 4;

const TYPE_LABEL: Record<string, string> = {
  mixed: "Mixed",
  movies: "Movies",
  tv: "TV Shows",
};

function Poster({ path }: { path: string }) {
  const [isLoaded, setIsLoaded] = useState(false);
  return (
    <div
      className={cn(
        "relative aspect-2/3 w-[calc((100%-6px)/4)] flex-none bg-gray-700",
        !isLoaded && "animate-pulse",
      )}
    >
      <Image
        src={getImageUrl(path, "w342")!}
        alt=""
        fill
        sizes="(min-width: 1024px) 100px, (min-width: 768px) 13vw, 25vw"
        onLoad={() => setIsLoaded(true)}
        className={cn(
          "object-cover transition-opacity duration-200",
          isLoaded ? "opacity-100" : "opacity-0",
        )}
      />
    </div>
  );
}

function Artwork({ posterPaths }: { posterPaths: string[] }) {
  if (posterPaths.length === 0) {
    return (
      <div className="flex aspect-8/3 flex-col items-center justify-center gap-2 rounded-xl bg-gray-900 text-sm text-gray-400 ring-1 ring-gray-800">
        <Popcorn className="h-7 w-7" />
        Nothing here
      </div>
    );
  }

  return (
    <div className="relative overflow-hidden rounded-xl bg-gray-950 ring-1 ring-gray-800">
      {posterPaths.length < MAX_POSTERS && (
        <div
          aria-hidden="true"
          data-testid="poster-backdrop"
          className="absolute inset-0 flex scale-125 blur-2xl brightness-50"
        >
          {posterPaths.map((path) => (
            <div key={path} className="relative flex-1">
              <Image
                src={getImageUrl(path, "w342")!}
                alt=""
                fill
                sizes="100px"
                className="object-cover"
              />
            </div>
          ))}
        </div>
      )}
      <div className="relative flex justify-center gap-0.5">
        {posterPaths.map((path) => (
          <Poster key={path} path={path} />
        ))}
      </div>
    </div>
  );
}

export const ListCard = forwardRef<HTMLDivElement, ListCardProps>(
  ({ list, onClick, className, style }, ref) => {
    const { pressProps } = usePress({ onPress: onClick, isDisabled: !onClick });

    return (
      <div
        ref={ref}
        {...(onClick && {
          ...pressProps,
          role: "button",
          tabIndex: 0,
          "aria-label": `Open list ${list.name}`,
        })}
        className={cn(
          "min-w-0 rounded-xl",
          onClick &&
            "group cursor-pointer transition-transform hover:-translate-y-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500 focus-visible:ring-offset-2 focus-visible:ring-offset-gray-950",
          className,
        )}
        style={style}
      >
        <Artwork posterPaths={(list.posterPaths ?? []).slice(0, MAX_POSTERS)} />

        <h3 className="mt-3 truncate font-semibold text-gray-100 transition-colors group-hover:text-red-400">
          {list.name}
        </h3>
        <div className="flex items-center justify-between gap-3 text-sm text-gray-400">
          <span>
            {TYPE_LABEL[list.listType]} · {list.itemCount}{" "}
            {list.itemCount === 1 ? "item" : "items"}
          </span>
          <span className="flex items-center gap-3">
            {list.isPublic && (
              <span className="flex items-center gap-1">
                <Globe aria-hidden="true" className="h-3.5 w-3.5" />
                Public
              </span>
            )}
            {list.syncWatchStatus && (
              <span className="flex items-center gap-1">
                <RefreshCw aria-hidden="true" className="h-3.5 w-3.5" />
                Sync
              </span>
            )}
            {list.collaborators > 0 && (
              <span className="flex items-center gap-1">
                <Users aria-hidden="true" className="h-3.5 w-3.5" />
                {list.collaborators}
                <span className="sr-only">
                  {list.collaborators === 1 ? "collaborator" : "collaborators"}
                </span>
              </span>
            )}
          </span>
        </div>
      </div>
    );
  },
);

ListCard.displayName = "ListCard";
```

Apply to `src/components/lists/ListsClient.tsx`:

```diff
diff --git a/src/components/lists/ListsClient.tsx b/src/components/lists/ListsClient.tsx
--- a/src/components/lists/ListsClient.tsx
+++ b/src/components/lists/ListsClient.tsx
@@ -87,7 +87,7 @@ export default function ListsClient({
             )}
           </div>
         ) : (
-          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
+          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-8">
             {lists.map((list, index) => {
               return (
                 <ListCard
```

- [ ] **Step 4: Run the tests, types and lint**

Run: `pnpm vitest run src/components/lists`
Expected: PASS, including all 9 in `ListCard.test.tsx`.

Run: `pnpm typecheck && pnpm lint:ci`
Expected: no errors, no warnings.

- [ ] **Step 5: Commit**

```bash
git add src/components/lists
git commit -m "feat: match list cards to the content card" -m "Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"
```


---

### Task 5: Page heading

**Depends on:** nothing

**Files:**
- Create: `src/components/shell/ClampedText.tsx`, `src/components/shell/PageHeading.tsx`
- Test: `src/components/shell/PageHeading.test.tsx`

**Interfaces:**
- Produces: `<PageHeading title back?={{ href, label }} meta?: ReactNode description?: string | null actions?: ReactNode stackActions?: boolean />`. It has its own bottom margin (`mb-6`). `stackActions` gives the actions a full-width row of equal buttons on phones.

- [ ] **Step 1: Write the failing test**

Create `src/components/shell/PageHeading.test.tsx`:

```tsx
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { PageHeading } from "./PageHeading";

/** jsdom does no layout, so says how tall the text is against its box. */
function stubTextHeight(scrollHeight: number, clientHeight: number) {
  vi.spyOn(Element.prototype, "scrollHeight", "get").mockReturnValue(scrollHeight);
  vi.spyOn(Element.prototype, "clientHeight", "get").mockReturnValue(clientHeight);
}

describe("PageHeading", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("titles the page, with only what it is given", () => {
    render(<PageHeading title="Discover" />);

    expect(
      screen.getByRole("heading", { level: 1, name: "Discover" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });

  it("shows the way back, the facts and the actions", () => {
    render(
      <PageHeading
        title="Friday movie night"
        back={{ href: "/lists", label: "Back to My Lists" }}
        meta={<p>24 items</p>}
        actions={<button type="button">Share</button>}
      />,
    );

    expect(
      screen.getByRole("link", { name: "Back to My Lists" }),
    ).toHaveAttribute("href", "/lists");
    expect(screen.getByText("24 items")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Share" })).toBeInTheDocument();
  });

  it("offers no more of a description that fits", () => {
    stubTextHeight(48, 48);
    render(<PageHeading title="List" description="Short." />);

    expect(screen.getByText("Short.")).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("opens and closes a description that does not", async () => {
    const user = userEvent.setup();
    stubTextHeight(200, 72);
    render(<PageHeading title="List" description="Long." />);

    await user.click(screen.getByRole("button", { name: "Show more" }));
    expect(screen.getByText("Long.")).not.toHaveClass("max-md:line-clamp-3");

    await user.click(screen.getByRole("button", { name: "Show less" }));
    expect(screen.getByText("Long.")).toHaveClass("max-md:line-clamp-3");
  });
});
```

- [ ] **Step 2: Run it to see it fail**

Run: `pnpm vitest run src/components/shell/PageHeading.test.tsx`
Expected: FAIL, `Failed to resolve import "./PageHeading"`.

- [ ] **Step 3: Create the heading**

Create `src/components/shell/ClampedText.tsx`:

```tsx
"use client";

import { useEffect, useRef, useState } from "react";

import { cn } from "@/lib/utils";

/** Text cut to three lines on a phone, with a button to read the rest. */
export function ClampedText({ children }: { children: string }) {
  const textRef = useRef<HTMLParagraphElement>(null);
  const [expanded, setExpanded] = useState(false);
  const [overflows, setOverflows] = useState(false);

  useEffect(() => {
    if (expanded) return;
    const measure = () => {
      const el = textRef.current;
      if (el) setOverflows(el.scrollHeight > el.clientHeight);
    };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [children, expanded]);

  return (
    <div>
      <p
        ref={textRef}
        className={cn(
          "max-w-[65ch] whitespace-pre-line text-gray-300",
          !expanded && "max-md:line-clamp-3",
        )}
      >
        {children}
      </p>
      {overflows && (
        <button
          type="button"
          aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}
          className="min-h-11 text-sm font-medium text-red-400 hover:text-red-300 md:hidden"
        >
          {expanded ? "Show less" : "Show more"}
        </button>
      )}
    </div>
  );
}
```

Create `src/components/shell/PageHeading.tsx`:

```tsx
import { ArrowLeft } from "lucide-react";
import Link from "next/link";

import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/utils";

import { ClampedText } from "./ClampedText";

interface PageHeadingProps {
  title: string;
  back?: { href: string; label: string };
  /** A line of facts under the title. */
  meta?: React.ReactNode;
  description?: string | null;
  actions?: React.ReactNode;
  /** On a phone, gives the actions their own row, below the description. */
  stackActions?: boolean;
}

export function PageHeading({
  title,
  back,
  meta,
  description,
  actions,
  stackActions = false,
}: PageHeadingProps) {
  return (
    <div className="mb-6 flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
      <div className="flex min-w-0 flex-1 items-start gap-1.5">
        {back && (
          <Button variant="ghost" size="icon" className="-ml-2.5 flex-none" asChild>
            <Link href={back.href} aria-label={back.label}>
              <ArrowLeft className="h-5 w-5" />
            </Link>
          </Button>
        )}
        <div className="min-w-0">
          <h1 className="py-1 text-2xl font-bold break-words text-gray-100">
            {title}
          </h1>
          {meta}
        </div>
      </div>
      {description && (
        <div className={cn("order-2 w-full", back && "md:pl-9")}>
          <ClampedText>{description}</ClampedText>
        </div>
      )}
      {actions && (
        <div
          className={cn(
            "flex items-center gap-3",
            stackActions
              ? "order-3 w-full sm:order-1 sm:w-auto [&>*]:flex-1 sm:[&>*]:flex-none"
              : "order-1 flex-none",
          )}
        >
          {actions}
        </div>
      )}
    </div>
  );
}
```

- [ ] **Step 4: Run the tests, types and lint**

Run: `pnpm vitest run src/components/shell`
Expected: PASS, 4 tests in `PageHeading.test.tsx`.

Run: `pnpm typecheck && pnpm lint:ci`
Expected: no errors, no warnings.

- [ ] **Step 5: Commit**

```bash
git add src/components/shell
git commit -m "feat: add a page heading for signed-in pages" -m "Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"
```


---

### Task 6: Navigation shell

**Depends on:** nothing in code; it shares a folder with Task 5, so the same agent does both

**Files:**
- Create: `src/components/shell/nav.ts`, `src/components/shell/TopBar.tsx`, `src/components/shell/AppShell.tsx`
- Modify: `src/app/layout.tsx`
- Test: `src/components/shell/nav.test.ts`, `src/components/shell/AppShell.test.tsx`

**Interfaces:**
- Consumes: `useAuth()` from `AuthProvider` (`user`, `loading`, `error`). Task 1 makes `error` trustworthy, but this task compiles and passes without it.
- Produces: `<AppShell user={ClientUser | null} selected?={NavKey | null}>`; `<TopBar homeHref center? right? />`; `NavKey = "home" | "lists" | "discover" | "profile"`; `navKeyFor(pathname): NavKey | null`; `NAV_ITEMS`.

- [ ] **Step 1: Write the failing tests**

Create `src/components/shell/nav.test.ts`:

```ts
import { describe, expect, it } from "vitest";

import { navKeyFor } from "./nav";

describe("navKeyFor", () => {
  it.each([
    ["/dashboard", "home"],
    ["/activity", "home"],
    ["/lists", "lists"],
    ["/lists/archived", "lists"],
    ["/lists/abc", "lists"],
    ["/search", "discover"],
    ["/profile", "profile"],
    ["/series-finale/2026", "profile"],
    ["/help", null],
    ["/listsomething", null],
  ])("places %s under %s", (pathname, key) => {
    expect(navKeyFor(pathname)).toBe(key);
  });
});
```

Create `src/components/shell/AppShell.test.tsx`:

```tsx
import { render, screen, within } from "@testing-library/react";
import { usePathname, useSearchParams } from "next/navigation";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { useAuth } from "@/components/providers/AuthProvider";

import { AppShell } from "./AppShell";

vi.mock("next/navigation", () => ({
  usePathname: vi.fn(),
  useSearchParams: vi.fn(),
}));
vi.mock("@/components/providers/AuthProvider", () => ({ useAuth: vi.fn() }));

const alice = {
  id: "u1",
  username: "alice",
  profilePictureUrl: null,
  timezone: "UTC",
  createdAt: "2024-01-01T00:00:00.000Z",
  shareStatsWithCollaborators: true,
};

function auth(state: { user?: unknown; loading?: boolean; error?: string }) {
  (useAuth as any).mockReturnValue({
    user: null,
    loading: false,
    error: null,
    ...state,
  });
}

function at(pathname: string, query = "") {
  (usePathname as any).mockReturnValue(pathname);
  (useSearchParams as any).mockReturnValue(new URLSearchParams(query));
}

/** Both navs render; CSS shows one. */
const navs = () => screen.getAllByRole("navigation", { name: "Main" });

describe("AppShell", () => {
  beforeEach(() => {
    auth({ user: alice });
    at("/dashboard");
  });

  it("links every section from both navs", () => {
    render(<AppShell user={alice}>Page</AppShell>);

    expect(navs()).toHaveLength(2);
    for (const nav of navs()) {
      const link = (name: string) => within(nav).getByRole("link", { name });
      expect(link("Home")).toHaveAttribute("href", "/dashboard");
      expect(link("Lists")).toHaveAttribute("href", "/lists");
      expect(link("Discover")).toHaveAttribute("href", "/search");
    }
    expect(screen.getByText("Page")).toBeInTheDocument();
  });

  it("marks the current section in both navs", () => {
    at("/lists/abc");
    render(<AppShell user={alice}>Page</AppShell>);

    for (const nav of navs()) {
      expect(within(nav).getByRole("link", { current: "page" })).toHaveTextContent(
        "Lists",
      );
    }
  });

  it("marks the profile button on the profile page", () => {
    at("/profile");
    render(<AppShell user={alice}>Page</AppShell>);

    expect(screen.getByRole("link", { current: "page" })).toHaveAccessibleName(
      "Profile for alice",
    );
  });

  it("can be told to mark nothing", () => {
    at("/lists/abc");
    render(
      <AppShell user={alice} selected={null}>
        Page
      </AppShell>,
    );

    expect(
      screen.queryByRole("link", { current: "page" }),
    ).not.toBeInTheDocument();
  });

  it("shows a renamed user without a reload", () => {
    auth({ user: { ...alice, username: "alicia" } });
    render(<AppShell user={alice}>Page</AppShell>);

    expect(
      screen.getByRole("link", { name: "Profile for alicia" }),
    ).toHaveAttribute("href", "/profile");
  });

  it.each([
    ["is still running", { loading: true }],
    ["failed", { error: "Failed to load session" }],
  ])("keeps the navigation when the session check %s", (_name, state) => {
    auth(state);
    render(<AppShell user={alice}>Page</AppShell>);

    expect(navs()).toHaveLength(2);
    expect(
      screen.queryByRole("link", { name: "Sign In" }),
    ).not.toBeInTheDocument();
  });

  it("offers a visitor only the way in, and back to where they were", () => {
    auth({});
    at("/lists/abc", "sortOrder=descending");
    render(<AppShell user={null}>Page</AppShell>);

    expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "WatchThis" })).toHaveAttribute(
      "href",
      "/",
    );
    expect(screen.getByRole("link", { name: "Sign In" })).toHaveAttribute(
      "href",
      "/auth?redirect=%2Flists%2Fabc%3FsortOrder%3Ddescending",
    );
  });
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `pnpm vitest run src/components/shell/nav.test.ts src/components/shell/AppShell.test.tsx`
Expected: FAIL, neither `./nav` nor `./AppShell` can be resolved.

- [ ] **Step 3: Create the shell**

The selected item is worked out in `AppShell` and handed to both navs, so `selected` can override it. Both navs are in the page and CSS shows one, which also keeps the other away from screen readers.

Create `src/components/shell/nav.ts`:

```ts
import { House, List, type LucideIcon, Search } from "lucide-react";

export type NavKey = "home" | "lists" | "discover" | "profile";

export const NAV_ITEMS: Array<{
  key: NavKey;
  label: string;
  href: string;
  icon: LucideIcon;
}> = [
  { key: "home", label: "Home", href: "/dashboard", icon: House },
  { key: "lists", label: "Lists", href: "/lists", icon: List },
  { key: "discover", label: "Discover", href: "/search", icon: Search },
];

const SECTIONS: Array<[path: string, key: NavKey]> = [
  ["/dashboard", "home"],
  ["/activity", "home"],
  ["/lists", "lists"],
  ["/search", "discover"],
  ["/profile", "profile"],
  ["/series-finale", "profile"],
];

/** The navigation item a page belongs to, or null for none. */
export function navKeyFor(pathname: string): NavKey | null {
  const section = SECTIONS.find(
    ([path]) => pathname === path || pathname.startsWith(`${path}/`),
  );
  return section ? section[1] : null;
}
```

Create `src/components/shell/TopBar.tsx`:

```tsx
import Image from "next/image";
import Link from "next/link";

interface TopBarProps {
  /** Where the logo leads. */
  homeHref: string;
  center?: React.ReactNode;
  right?: React.ReactNode;
}

/** The bar across the top of the app. With no slots filled, just the logo. */
export function TopBar({ homeHref, center, right }: TopBarProps) {
  return (
    <header className="sticky top-0 z-40 border-b border-gray-800 bg-gray-900/50 backdrop-blur-sm">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
        <div className="flex flex-1">
          <Link
            href={homeHref}
            className="rounded-md focus-visible:ring-2 focus-visible:ring-red-500 focus-visible:outline-none"
          >
            <Image
              src="/logo-master.svg"
              alt="WatchThis"
              width={179}
              height={50}
            />
          </Link>
        </div>
        {center}
        <div className="flex flex-1 justify-end">{right}</div>
      </div>
    </header>
  );
}
```

Create `src/components/shell/AppShell.tsx`:

```tsx
"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Suspense } from "react";

import { useAuth } from "@/components/providers/AuthProvider";
import { Button } from "@/components/ui/Button";
import { ProfileImage } from "@/components/ui/ProfileImage";
import type { User } from "@/lib/auth/client";
import { cn } from "@/lib/utils";

import { NAV_ITEMS, type NavKey, navKeyFor } from "./nav";
import { TopBar } from "./TopBar";

const SELECTED = "border-red-500/30 bg-red-500/20 text-red-400";
const UNSELECTED = "border-transparent text-gray-300";

interface AppShellProps {
  /** The user the server rendered this page for. */
  user: User | null;
  /** Replaces the item worked out from the path. Null selects none. */
  selected?: NavKey | null;
  children: React.ReactNode;
}

export function AppShell({ user: serverUser, selected, children }: AppShellProps) {
  const { user: contextUser, loading, error } = useAuth();
  const pathname = usePathname();

  // A check that is running or failed says nothing about who is signed in.
  const user = contextUser ?? (loading || error ? serverUser : null);

  if (!user) {
    return (
      <>
        <TopBar
          homeHref="/"
          right={
            <Suspense>
              <SignInLink pathname={pathname} />
            </Suspense>
          }
        />
        {children}
      </>
    );
  }

  const current = selected === undefined ? navKeyFor(pathname) : selected;

  return (
    <>
      <TopBar
        homeHref="/dashboard"
        center={<TopNav current={current} />}
        right={<ProfileLink user={user} selected={current === "profile"} />}
      />
      <div className="max-md:pb-[calc(68px+env(safe-area-inset-bottom))]">
        {children}
      </div>
      <TabBar current={current} />
    </>
  );
}

function SignInLink({ pathname }: { pathname: string }) {
  const query = useSearchParams().toString();
  const here = query ? `${pathname}?${query}` : pathname;
  return (
    <Button variant="outline" asChild>
      <Link href={`/auth?redirect=${encodeURIComponent(here)}`}>Sign In</Link>
    </Button>
  );
}

function ProfileLink({ user, selected }: { user: User; selected: boolean }) {
  return (
    <Button
      variant="secondary"
      className={cn("h-12 px-2", selected && SELECTED)}
      asChild
    >
      <Link
        href="/profile"
        aria-label={`Profile for ${user.username}`}
        aria-current={selected ? "page" : undefined}
      >
        <ProfileImage
          src={user.profilePictureUrl}
          username={user.username}
          size="sm"
        />
        <span className="ml-2 hidden max-w-32 truncate sm:block">
          {user.username}
        </span>
      </Link>
    </Button>
  );
}

function TopNav({ current }: { current: NavKey | null }) {
  return (
    <nav aria-label="Main" className="hidden gap-1 md:flex">
      {NAV_ITEMS.map(({ key, label, href, icon: Icon }) => (
        <Link
          key={key}
          href={href}
          aria-current={key === current ? "page" : undefined}
          className={cn(
            "flex h-10 items-center gap-2 rounded-lg border px-3.5 text-sm font-medium transition-colors focus-visible:ring-2 focus-visible:ring-red-500 focus-visible:outline-none",
            key === current ? SELECTED : cn(UNSELECTED, "hover:text-white"),
          )}
        >
          <Icon aria-hidden="true" className="h-4.5 w-4.5" />
          {label}
        </Link>
      ))}
    </nav>
  );
}

function TabBar({ current }: { current: NavKey | null }) {
  return (
    <nav
      aria-label="Main"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-gray-800 bg-gray-900 pb-[env(safe-area-inset-bottom)] md:hidden"
    >
      <div className="flex h-17">
        {NAV_ITEMS.map(({ key, label, href, icon: Icon }) => (
          <Link
            key={key}
            href={href}
            aria-current={key === current ? "page" : undefined}
            className={cn(
              "flex flex-1 flex-col items-center justify-center gap-1 text-xs font-medium focus-visible:ring-2 focus-visible:ring-red-500 focus-visible:outline-none focus-visible:ring-inset",
              key === current ? "text-red-400" : "text-gray-300",
            )}
          >
            <span
              className={cn(
                "rounded-lg border px-4 py-0.5",
                key === current ? SELECTED : UNSELECTED,
              )}
            >
              <Icon aria-hidden="true" className="h-5 w-5" />
            </span>
            {label}
          </Link>
        ))}
      </div>
    </nav>
  );
}
```

- [ ] **Step 4: Let the page reach the phone's edges**

Without this, `env(safe-area-inset-bottom)` is always 0.

Apply to `src/app/layout.tsx`:

```diff
diff --git a/src/app/layout.tsx b/src/app/layout.tsx
--- a/src/app/layout.tsx
+++ b/src/app/layout.tsx
@@ -52,6 +52,7 @@ export const metadata: Metadata = {
 export const viewport: Viewport = {
   width: "device-width",
   initialScale: 1,
+  viewportFit: "cover",
   themeColor: "#030712",
 };
 
```

- [ ] **Step 5: Run the tests, types and lint**

Run: `pnpm vitest run src/components/shell`
Expected: PASS, 18 in these two files.

Run: `pnpm typecheck && pnpm lint:ci`
Expected: no errors, no warnings.

- [ ] **Step 6: Commit**

```bash
git add src/components/shell src/app/layout.tsx
git commit -m "feat: add the app navigation shell" -m "Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"
```


---

### Task 7: Put every signed-in page in the shell

**Depends on:** Tasks 1, 2, 4, 5 and 6

**Files:**
- Move (no URL changes) into `src/app/(authenticated)/(shell)/`: `dashboard`, `activity`, `lists`, `search`, `profile`, `series-finale/[period]/page.tsx` and its test
- Create: `src/app/(authenticated)/(shell)/layout.tsx`
- Modify: every moved page; `ActivityTimelineClient`, `ListHeader`, `ListsClient`, `ProfileClient`, `SearchClient`, `RecapClient`, `ShareButton`, `ui/PageHeader`; `src/app/(public)/help/layout.tsx`; `tools/page-bundle-baseline.json`
- Test: `src/app/(authenticated)/(shell)/layout.test.tsx` (create), the nine unit tests in Step 2, and four Series Finale e2e specs

**Interfaces:**
- Consumes: `getSessionUser` (Task 1), `PageHeading` (Task 5), `AppShell` (Task 6), `toClientUser` from `requireUser.ts`.
- Produces: pages render inside `AppShell`. `PageHeader` is now `{ title: string; backLinkHref: string; backLinkLabel: string }`, for the Help Center only. `ShareButton`'s `size` is `"default" | "lg"`.

- [ ] **Step 1: Move the pages**

`series-finale/[period]/story` stays where it is: it is full screen, without navigation.

```bash
A="src/app/(authenticated)"
S="$A/(shell)"
mkdir -p "$S/series-finale/[period]"
git mv "$A/dashboard" "$A/activity" "$A/lists" "$A/search" "$A/profile" "$S/"
git mv "$A/series-finale/[period]/page.tsx" "$A/series-finale/[period]/page.test.tsx" "$S/series-finale/[period]/"
```

The diffs below are against the moved files.

- [ ] **Step 2: Update the unit tests**

Apply to `src/app/(authenticated)/requireUser.test.tsx`:

```diff
diff --git a/src/app/(authenticated)/requireUser.test.tsx b/src/app/(authenticated)/requireUser.test.tsx
--- a/src/app/(authenticated)/requireUser.test.tsx
+++ b/src/app/(authenticated)/requireUser.test.tsx
@@ -7,15 +7,15 @@ import { beforeEach, describe, expect, it, vi } from "vitest";
 
 import { getCurrentUser } from "@/lib/auth/webauthn";
 
-import ActivityPage from "./activity/page";
-import DashboardPage from "./dashboard/page";
-import ListDetailsPage from "./lists/[id]/page";
-import ArchivedListsPage from "./lists/archived/page";
-import ListsPage from "./lists/page";
-import ProfilePage from "./profile/page";
+import ActivityPage from "./(shell)/activity/page";
+import DashboardPage from "./(shell)/dashboard/page";
+import ListDetailsPage from "./(shell)/lists/[id]/page";
+import ArchivedListsPage from "./(shell)/lists/archived/page";
+import ListsPage from "./(shell)/lists/page";
+import ProfilePage from "./(shell)/profile/page";
+import SearchPage from "./(shell)/search/page";
+import SeriesFinalePage from "./(shell)/series-finale/[period]/page";
 import { requireUser, toClientUser } from "./requireUser";
-import SearchPage from "./search/page";
-import SeriesFinalePage from "./series-finale/[period]/page";
 import SeriesFinaleStoryPage from "./series-finale/[period]/story/page";
 
 vi.mock("next/headers", () => ({ cookies: vi.fn() }));
@@ -187,13 +187,14 @@ describe("authenticated pages with no session", () => {
     };
     walk(groupRoot);
 
-    // Normalise to a route path: strip the group root, drop "/page.tsx", and
-    // leave dynamic segments as their bracket form.
+    // Normalise to a route path: strip the group root and the nested group,
+    // drop "/page.tsx", and leave dynamic segments as their bracket form.
     const discovered = pageFiles
       .map((file) =>
         file
           .slice(groupRoot.length)
           .replace(/\\/g, "/")
+          .replace("/(shell)", "")
           .replace(/\/page\.tsx$/, ""),
       )
       .map((route) => (route === "" ? "/" : route))
```

Replace the contents of `src/app/(authenticated)/(shell)/dashboard/page.test.tsx`:

```tsx
import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { requireUser } from "../../requireUser";
import DashboardPage from "./page";

vi.mock("../../requireUser", () => ({ requireUser: vi.fn() }));
vi.mock("@/components/content/TrendingStrip", () => ({ default: () => null }));
vi.mock("@/components/activity/ActivityFeed", () => ({
  ActivityFeed: () => null,
}));
vi.mock("@/components/series-finale/SeriesFinaleBanner", () => ({
  SeriesFinaleBanner: () => null,
}));

describe("DashboardPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    (requireUser as any).mockResolvedValue({ id: "u1", username: "alice" });
  });

  it("leaves navigation to the shell and links trending to Discover", async () => {
    render(await DashboardPage());

    expect(screen.queryByRole("banner")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "View All" })).toHaveAttribute(
      "href",
      "/search",
    );
  });
});
```

Create `src/app/(authenticated)/(shell)/layout.test.tsx`:

```tsx
import { redirect } from "next/navigation";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { getSessionUser } from "@/lib/auth/session-user";

import ShellLayout from "./layout";

vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("@/lib/auth/session-user", () => ({ getSessionUser: vi.fn() }));
vi.mock("@/components/shell/AppShell", () => ({ AppShell: () => null }));

describe("ShellLayout", () => {
  beforeEach(() => vi.clearAllMocks());

  it("hands the shell the user, narrowed to what clients may see", async () => {
    (getSessionUser as any).mockResolvedValue({
      id: "u1",
      username: "alice",
      profilePictureUrl: null,
      timezone: "UTC",
      tokenVersion: 3,
      createdAt: new Date("2024-01-01T00:00:00.000Z"),
      shareStatsWithCollaborators: true,
    });

    const shell = await ShellLayout({ children: "Page" });

    expect(shell.props.user).toMatchObject({ id: "u1", username: "alice" });
    expect(shell.props.user).not.toHaveProperty("tokenVersion");
    expect(shell.props.children).toBe("Page");
  });

  it("renders signed out instead of redirecting", async () => {
    (getSessionUser as any).mockResolvedValue(null);

    const shell = await ShellLayout({ children: "Page" });

    expect(shell.props.user).toBeNull();
    expect(redirect).not.toHaveBeenCalled();
  });
});
```

Apply to `src/app/(authenticated)/(shell)/series-finale/[period]/page.test.tsx`:

```diff
diff --git a/src/app/(authenticated)/(shell)/series-finale/[period]/page.test.tsx b/src/app/(authenticated)/(shell)/series-finale/[period]/page.test.tsx
--- a/src/app/(authenticated)/(shell)/series-finale/[period]/page.test.tsx
+++ b/src/app/(authenticated)/(shell)/series-finale/[period]/page.test.tsx
@@ -2,7 +2,7 @@ import { render, screen } from "@testing-library/react";
 import { notFound } from "next/navigation";
 import { beforeEach, describe, expect, it, vi } from "vitest";
 
-import { requireUser } from "../../requireUser";
+import { requireUser } from "../../../requireUser";
 import SeriesFinalePage from "./page";
 
 vi.mock("next/navigation", () => ({
@@ -12,7 +12,7 @@ vi.mock("next/navigation", () => ({
 }));
 // The real module reaches the database at import. The client projection is
 // passed through unchanged: this suite is about what the page hands down.
-vi.mock("../../requireUser", () => ({
+vi.mock("../../../requireUser", () => ({
   requireUser: vi.fn(),
   toClientUser: (user: unknown) => user,
 }));
```

Apply to `src/components/lists/ListHeader.test.tsx`:

```diff
diff --git a/src/components/lists/ListHeader.test.tsx b/src/components/lists/ListHeader.test.tsx
--- a/src/components/lists/ListHeader.test.tsx
+++ b/src/components/lists/ListHeader.test.tsx
@@ -83,8 +83,22 @@ describe("ListHeader", () => {
     expect(screen.getByText("Desc")).toBeInTheDocument();
     expect(screen.getByText("Public")).toBeInTheDocument();
     expect(screen.getByText("Sync")).toBeInTheDocument();
-    expect(screen.getByText("2")).toBeInTheDocument(); // collaborators
-    expect(screen.getByText("5")).toBeInTheDocument(); // items
+    expect(screen.getByText("2 collaborators")).toBeInTheDocument();
+    expect(screen.getByText("5 items")).toBeInTheDocument();
+    expect(
+      screen.getByRole("link", { name: "Back to My Lists" }),
+    ).toHaveAttribute("href", "/lists");
+  });
+
+  it("counts one collaborator and one item in the singular", () => {
+    render(
+      <ListHeader
+        initialList={{ ...initialList, collaborators: 1, itemCount: 1 } as any}
+      />,
+    );
+
+    expect(screen.getByText("1 collaborator")).toBeInTheDocument();
+    expect(screen.getByText("1 item")).toBeInTheDocument();
   });
 
   it("opens collaboration modal on share click", async () => {
@@ -117,8 +131,7 @@ describe("ListHeader", () => {
     expect(mockRouter.push).toHaveBeenCalledWith("/search");
   });
 
-  // UI-04: Share, Settings and Add Content are icon-only below sm, and their
-  // labels live in `hidden sm:block` spans, so they had no accessible name there.
+  // "Content" is hidden on a phone, so the name cannot come from the text.
   it("names the header actions when their visible labels are hidden", () => {
     render(<ListHeader initialList={initialList as any} />);
     hideLabelsBelowSmBreakpoint();
```

Apply to `src/components/lists/ListsClient.test.tsx`:

```diff
diff --git a/src/components/lists/ListsClient.test.tsx b/src/components/lists/ListsClient.test.tsx
--- a/src/components/lists/ListsClient.test.tsx
+++ b/src/components/lists/ListsClient.test.tsx
@@ -56,7 +56,7 @@ function hideLabelsBelowSmBreakpoint() {
 }
 
 describe("ListsClient", () => {
-  // UI-04: both header actions are icon-only below sm.
+  // Archive is icon-only below sm.
   it("names the header actions when their visible labels are hidden", () => {
     renderWithClient(<ListsClient initialLists={[initialList]} />);
     hideLabelsBelowSmBreakpoint();
@@ -164,23 +164,19 @@ describe("ListsClient", () => {
     ).not.toBeInTheDocument();
   });
 
-  it("renders back link correctly in archived view", () => {
+  it("leads back to My Lists from the archive", () => {
     renderWithClient(<ListsClient initialLists={[]} isArchivedView />);
 
-    // PageHeader renders a back button with an arrow icon.
-    // The link inside should point to /lists
-    const backLink = screen
-      .getAllByRole("link")
-      .find((link) => link.getAttribute("href") === "/lists");
-    expect(backLink).toBeInTheDocument();
+    expect(
+      screen.getByRole("link", { name: "Back to My Lists" }),
+    ).toHaveAttribute("href", "/lists");
   });
 
-  it("renders back link correctly in normal view", () => {
+  it("has no back link on My Lists, which is in the navigation", () => {
     renderWithClient(<ListsClient initialLists={[]} />);
 
-    const backLink = screen
-      .getAllByRole("link")
-      .find((link) => link.getAttribute("href") === "/dashboard");
-    expect(backLink).toBeInTheDocument();
+    expect(
+      screen.queryByRole("link", { name: /back/i }),
+    ).not.toBeInTheDocument();
   });
 });
```

Apply to `src/components/search/SearchClient.test.tsx`:

```diff
diff --git a/src/components/search/SearchClient.test.tsx b/src/components/search/SearchClient.test.tsx
--- a/src/components/search/SearchClient.test.tsx
+++ b/src/components/search/SearchClient.test.tsx
@@ -145,7 +145,9 @@ describe("SearchClient", () => {
       </SearchClient>
     );
 
-    expect(screen.getByText(/Discover Content/i)).toBeInTheDocument();
+    expect(
+      screen.getByRole("heading", { level: 1, name: "Discover" }),
+    ).toBeInTheDocument();
     expect(screen.getByText(/Trending Today/i)).toBeInTheDocument();
     expect(screen.getByText(/Mock Trending Content/i)).toBeInTheDocument();
 
```

Apply to `src/components/series-finale/RecapClient.test.tsx`:

```diff
diff --git a/src/components/series-finale/RecapClient.test.tsx b/src/components/series-finale/RecapClient.test.tsx
--- a/src/components/series-finale/RecapClient.test.tsx
+++ b/src/components/series-finale/RecapClient.test.tsx
@@ -665,7 +665,7 @@ describe("RecapClient", () => {
     );
   });
 
-  it("folds the header's actions to icons below sm, so the title fits beside them", async () => {
+  it("folds the heading's actions to icons below sm, so the title fits beside them", async () => {
     mockFetch({ payload: payload() });
     renderRecap();
 
@@ -678,7 +678,7 @@ describe("RecapClient", () => {
     expect(screen.getByText("Share")).toHaveClass("sr-only", "sm:not-sr-only");
   });
 
-  it("says a card could not be made below the header, not inside it", async () => {
+  it("says a card could not be made outside the row of actions", async () => {
     vi.stubGlobal(
       "fetch",
       vi.fn((url: string) =>
@@ -699,11 +699,13 @@ describe("RecapClient", () => {
     expect(alert).toHaveTextContent(
       "That card could not be made. Try again in a moment.",
     );
-    expect(screen.getByRole("banner")).not.toContainElement(alert);
-    // The Share button stays where it was.
-    expect(screen.getByRole("banner")).toContainElement(
+    const actions = screen.getByRole("link", {
+      name: "Play as story",
+    }).parentElement;
+    expect(actions).toContainElement(
       screen.getByRole("button", { name: "Share" }),
     );
+    expect(actions).not.toContainElement(alert);
   });
 
   it("says plainly when the period is not available", async () => {
```

Apply to `src/components/series-finale/ShareButton.test.tsx`:

```diff
diff --git a/src/components/series-finale/ShareButton.test.tsx b/src/components/series-finale/ShareButton.test.tsx
--- a/src/components/series-finale/ShareButton.test.tsx
+++ b/src/components/series-finale/ShareButton.test.tsx
@@ -47,7 +47,7 @@ const stubDownload = () => {
 };
 
 const renderButton = (
-  props: Partial<{ label: string; size: "sm" | "lg" }> = {},
+  props: Partial<{ label: string; size: "default" | "lg" }> = {},
 ) =>
   render(<ShareButton period="2026" username="ben" {...props} />, { wrapper });
 
```

Replace the contents of `src/components/ui/PageHeader.test.tsx`:

```tsx
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { PageHeader } from "@/components/ui/PageHeader";

describe("PageHeader", () => {
  it("shows the title beside a named back link", () => {
    render(
      <PageHeader
        title="Help Center"
        backLinkHref="/"
        backLinkLabel="Back to home"
      />,
    );

    expect(
      screen.getByRole("heading", { level: 1, name: "Help Center" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back to home" })).toHaveAttribute(
      "href",
      "/",
    );
  });
});
```

- [ ] **Step 3: Run them to see them fail**

Run: `pnpm vitest run "src/app/(authenticated)" src/components/lists src/components/search src/components/series-finale src/components/profile src/components/activity src/components/ui`
Expected: FAIL. The files under `(shell)` cannot resolve `../requireUser` or `./layout`; in `ListHeader.test.tsx` and `ListsClient.test.tsx`, three tests miss the new wording and back link.

- [ ] **Step 4: Add the shell layout**

Create `src/app/(authenticated)/(shell)/layout.tsx`:

```tsx
import { AppShell } from "@/components/shell/AppShell";
import { getSessionUser } from "@/lib/auth/session-user";

import { toClientUser } from "../requireUser";

// Never redirects: each page guards itself with requireUser, and a page that is
// readable without an account gets the signed-out bar.
export default async function ShellLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await getSessionUser();

  return <AppShell user={user && toClientUser(user)}>{children}</AppShell>;
}
```

- [ ] **Step 5: Dashboard and Activity**

Apply to `src/app/(authenticated)/(shell)/dashboard/page.tsx`:

```diff
diff --git a/src/app/(authenticated)/(shell)/dashboard/page.tsx b/src/app/(authenticated)/(shell)/dashboard/page.tsx
--- a/src/app/(authenticated)/(shell)/dashboard/page.tsx
+++ b/src/app/(authenticated)/(shell)/dashboard/page.tsx
@@ -1,4 +1,3 @@
-import { List, Search } from "lucide-react";
 import Link from "next/link";
 import { Suspense } from "react";
 
@@ -7,10 +6,8 @@ import { PosterGrid } from "@/components/content/PosterGrid";
 import TrendingStrip from "@/components/content/TrendingStrip";
 import { SeriesFinaleBanner } from "@/components/series-finale/SeriesFinaleBanner";
 import { Button } from "@/components/ui/Button";
-import { PageHeader } from "@/components/ui/PageHeader";
-import { ProfileImage } from "@/components/ui/ProfileImage";
 
-import { requireUser } from "../requireUser";
+import { requireUser } from "../../requireUser";
 
 // Six cards would leave a half-empty second row in the four-column grid.
 const TRENDING = "md:max-xl:[&>*:nth-child(n+5)]:hidden";
@@ -19,32 +16,6 @@ export default async function DashboardPage() {
   const user = await requireUser("/dashboard");
 
   return (
-    <div className="min-h-screen bg-gray-950">
-      <PageHeader>
-        <Button variant="outline" size="sm" asChild>
-          <Link href="/lists" aria-label="My Lists">
-            <List className="h-4 w-4" />
-            <span className="ml-2 hidden sm:block">My Lists</span>
-          </Link>
-        </Button>
-        <Button variant="outline" size="sm" asChild>
-          <Link href="/search" aria-label="Discover">
-            <Search className="h-4 w-4" />
-            <span className="ml-2 hidden sm:block">Discover</span>
-          </Link>
-        </Button>
-        <Button variant="secondary" className="px-2 h-12" asChild>
-          <Link href="/profile" aria-label={`Profile for ${user.username}`}>
-            <ProfileImage
-              src={user.profilePictureUrl}
-              username={user.username}
-              size="sm"
-            />
-            <span className="ml-2 hidden sm:block">{user.username}</span>
-          </Link>
-        </Button>
-      </PageHeader>
-
       <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
         <SeriesFinaleBanner />
 
@@ -71,6 +42,5 @@ export default async function DashboardPage() {
           </Suspense>
         </section>
       </main>
-    </div>
   );
 }
```

Apply to `src/app/(authenticated)/(shell)/activity/page.tsx`:

```diff
diff --git a/src/app/(authenticated)/(shell)/activity/page.tsx b/src/app/(authenticated)/(shell)/activity/page.tsx
--- a/src/app/(authenticated)/(shell)/activity/page.tsx
+++ b/src/app/(authenticated)/(shell)/activity/page.tsx
@@ -1,15 +1,18 @@
 import { ActivityTimelineClient } from "@/components/activity/ActivityTimelineClient";
-import { PageHeader } from "@/components/ui/PageHeader";
+import { PageHeading } from "@/components/shell/PageHeading";
 
-import { requireUser } from "../requireUser";
+import { requireUser } from "../../requireUser";
 
 export default async function ActivityPage() {
   await requireUser("/activity");
 
   return (
-    <div className="min-h-screen bg-gray-950">
-      <PageHeader title="Activity Timeline" backLinkHref="/dashboard" />
+    <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
+      <PageHeading
+        title="Activity Timeline"
+        back={{ href: "/dashboard", label: "Back to home" }}
+      />
       <ActivityTimelineClient />
-    </div>
+    </main>
   );
 }
```

Apply to `src/components/activity/ActivityTimelineClient.tsx`:

```diff
diff --git a/src/components/activity/ActivityTimelineClient.tsx b/src/components/activity/ActivityTimelineClient.tsx
--- a/src/components/activity/ActivityTimelineClient.tsx
+++ b/src/components/activity/ActivityTimelineClient.tsx
@@ -83,7 +83,7 @@ export function ActivityTimelineClient() {
   }
 
   return (
-    <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
+    <div>
       {activities.length === 0 ? (
         <div className="text-center py-12">
           <p className="text-gray-600 dark:text-gray-400">
@@ -121,6 +121,6 @@ export function ActivityTimelineClient() {
           )}
         </div>
       )}
-    </main>
+    </div>
   );
 }
```

- [ ] **Step 6: Lists**

Apply to `src/app/(authenticated)/(shell)/lists/page.tsx`:

```diff
diff --git a/src/app/(authenticated)/(shell)/lists/page.tsx b/src/app/(authenticated)/(shell)/lists/page.tsx
--- a/src/app/(authenticated)/(shell)/lists/page.tsx
+++ b/src/app/(authenticated)/(shell)/lists/page.tsx
@@ -1,7 +1,7 @@
 import ListsClient from "@/components/lists/ListsClient";
 import { listLists } from "@/lib/lists/service";
 
-import { requireUser } from "../requireUser";
+import { requireUser } from "../../requireUser";
 
 export default async function ListsPage() {
   const user = await requireUser("/lists");
```

Apply to `src/app/(authenticated)/(shell)/lists/archived/page.tsx`:

```diff
diff --git a/src/app/(authenticated)/(shell)/lists/archived/page.tsx b/src/app/(authenticated)/(shell)/lists/archived/page.tsx
--- a/src/app/(authenticated)/(shell)/lists/archived/page.tsx
+++ b/src/app/(authenticated)/(shell)/lists/archived/page.tsx
@@ -1,7 +1,7 @@
 import ListsClient from "@/components/lists/ListsClient";
 import { listArchivedLists } from "@/lib/lists/service";
 
-import { requireUser } from "../../requireUser";
+import { requireUser } from "../../../requireUser";
 
 export default async function ArchivedListsPage() {
   const user = await requireUser("/lists/archived");
```

Apply to `src/app/(authenticated)/(shell)/lists/[id]/page.tsx`:

```diff
diff --git a/src/app/(authenticated)/(shell)/lists/[id]/page.tsx b/src/app/(authenticated)/(shell)/lists/[id]/page.tsx
--- a/src/app/(authenticated)/(shell)/lists/[id]/page.tsx
+++ b/src/app/(authenticated)/(shell)/lists/[id]/page.tsx
@@ -9,7 +9,7 @@ import ListRecommendations from "@/components/lists/ListRecommendations";
 import { WatchStatusEnum } from "@/lib/db/schema";
 import { getList } from "@/lib/lists/service";
 
-import { requireUser } from "../../requireUser";
+import { requireUser } from "../../../requireUser";
 
 interface ListDetailsPageProps {
   params: Promise<{
@@ -55,10 +55,9 @@ export default async function ListDetailsPage({
     sortOrderParam === "descending" ? "descending" : "ascending";
 
   return (
-    <div className="min-h-screen bg-gray-950">
-      <ListHeader initialList={list} />
+    <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
+        <ListHeader initialList={list} />
 
-      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
         <ListFilters listType={list.listType} />
 
         <Suspense
@@ -91,6 +90,5 @@ export default async function ListDetailsPage({
           </Suspense>
         )}
       </main>
-    </div>
   );
 }
```

Apply to `src/components/lists/ListsClient.tsx`:

```diff
diff --git a/src/components/lists/ListsClient.tsx b/src/components/lists/ListsClient.tsx
--- a/src/components/lists/ListsClient.tsx
+++ b/src/components/lists/ListsClient.tsx
@@ -9,7 +9,7 @@ import { Button } from "@/components/ui/Button";
 import { useProgressRouter } from "@/hooks/useProgressRouter";
 import { ListListsResponse } from "@/lib/lists/types";
 
-import { PageHeader } from "../ui/PageHeader";
+import { PageHeading } from "../shell/PageHeading";
 import { ListCard } from "./ListCard";
 
 export default function ListsClient({
@@ -26,31 +26,32 @@ export default function ListsClient({
   const [showCreateModal, setShowCreateModal] = useState(false);
 
   return (
-    <div className="min-h-screen bg-gray-950">
-      <PageHeader
-        title={title}
-        backLinkHref={isArchivedView ? "/lists" : "/dashboard"}
-      >
-        {!isArchivedView && (
-          <>
-            <Button variant="outline" size="sm" asChild>
-              <Link href="/lists/archived" aria-label="Archive">
-                <Archive className="h-5 w-5" />
-                <span className="ml-2 hidden sm:block">Archive</span>
-              </Link>
-            </Button>
-            <Button
-              onClick={() => setShowCreateModal(true)}
-              aria-label="Create List"
-            >
-              <Plus className="h-5 w-5" />
-              <span className="ml-2 hidden sm:block">Create List</span>
-            </Button>
-          </>
-        )}
-      </PageHeader>
+    <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
+        <PageHeading
+          title={title}
+          back={isArchivedView ? { href: "/lists", label: "Back to My Lists" } : undefined}
+          actions={
+            !isArchivedView && (
+              <>
+                <Button
+                  variant="outline"
+                  className="w-10 px-0 sm:w-auto sm:px-4"
+                  asChild
+                >
+                  <Link href="/lists/archived" aria-label="Archive">
+                    <Archive className="h-5 w-5" />
+                    <span className="ml-2 hidden sm:block">Archive</span>
+                  </Link>
+                </Button>
+                <Button onClick={() => setShowCreateModal(true)}>
+                  <Plus className="mr-2 h-5 w-5" />
+                  Create List
+                </Button>
+              </>
+            )
+          }
+        />
 
-      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
         <ListSettingsModal
           isOpen={showCreateModal}
           onClose={() => setShowCreateModal(false)}
@@ -102,6 +103,5 @@ export default function ListsClient({
           </div>
         )}
       </main>
-    </div>
   );
 }
```

Apply to `src/components/lists/ListHeader.tsx`:

```diff
diff --git a/src/components/lists/ListHeader.tsx b/src/components/lists/ListHeader.tsx
--- a/src/components/lists/ListHeader.tsx
+++ b/src/components/lists/ListHeader.tsx
@@ -14,12 +14,11 @@ import {
 import { useState } from "react";
 
 import { Button } from "@/components/ui/Button";
-import { Card, CardContent } from "@/components/ui/Card";
 import { useProgressRouter } from "@/hooks/useProgressRouter";
 import { GetListResponse } from "@/lib/lists/types";
 
 import { useUser } from "../providers/AuthProvider";
-import { PageHeader } from "../ui/PageHeader";
+import { PageHeading } from "../shell/PageHeading";
 import CollaborationModal from "./CollaborationModal";
 import ListSettingsModal from "./ListSettingsModal";
 
@@ -52,89 +51,36 @@ export default function ListHeader({ initialList }: ListHeaderProps) {
 
   return (
     <>
-      <PageHeader
+      <PageHeading
         title={list.name}
-        backLinkHref="/lists"
-        subheaderSlot={
-          <div className="flex items-center gap-2 text-sm text-gray-400">
-            {list.isArchived && (
-              <>
-                <Archive className="h-3 w-3" />
-                <span className="hidden sm:block">Archived</span>
-                <span>•</span>
-              </>
-            )}
-            {list.isPublic ? (
-              <>
-                <Globe className="h-3 w-3" />
-                <span className="hidden sm:block">Public</span>
-              </>
-            ) : (
-              <>
-                <Lock className="h-3 w-3" />
-                <span className="hidden sm:block">Private</span>
-              </>
-            )}
-            {list.syncWatchStatus && (
-              <>
-                <span>•</span>
-                <div className="flex items-center gap-1">
-                  <RefreshCw className="h-3 w-3" />
-                  <span className="hidden sm:block">Sync</span>
-                </div>
-              </>
-            )}
-            {list.collaborators > 0 && (
-              <>
-                <span>•</span>
-                <div className="flex items-center gap-1">
-                  <Users className="h-3 w-3" />
-                  <span>{list.collaborators}</span>
-                  <span className="hidden sm:block">collaborators</span>
-                </div>
-              </>
-            )}
-            <span>•</span>
-            <div className="flex items-center gap-1">
-              <FileStack className="h-3 w-3" />
-              <span>{list.itemCount}</span>
-              <span className="hidden sm:block">items</span>
-            </div>
-          </div>
+        back={{ href: "/lists", label: "Back to My Lists" }}
+        meta={<ListFacts list={list} />}
+        description={list.description}
+        stackActions
+        actions={
+          <>
+            <Button
+              variant="outline"
+              onClick={() => setShowCollaborationModal(true)}
+            >
+              <Share className="mr-2 h-4 w-4" />
+              Share
+            </Button>
+            <Button variant="outline" onClick={() => setShowSettingsModal(true)}>
+              <Settings className="mr-2 h-4 w-4" />
+              Settings
+            </Button>
+            <Button
+              onClick={() => router.push("/search")}
+              aria-label="Add Content"
+            >
+              <Plus className="mr-2 h-5 w-5" />
+              Add
+              <span className="ml-1 hidden sm:inline">Content</span>
+            </Button>
+          </>
         }
-      >
-        <Button
-          variant="outline"
-          size="sm"
-          onClick={() => setShowCollaborationModal(true)}
-          aria-label="Share"
-        >
-          <Share className="h-4 w-4" />
-          <span className="ml-2 hidden sm:block">Share</span>
-        </Button>
-        <Button
-          variant="outline"
-          size="sm"
-          onClick={() => setShowSettingsModal(true)}
-          aria-label="Settings"
-        >
-          <Settings className="h-4 w-4" />
-          <span className="ml-2 hidden sm:block">Settings</span>
-        </Button>
-        <Button onClick={() => router.push("/search")} aria-label="Add Content">
-          <Plus className="h-5 w-5" />
-          <span className="ml-2 hidden sm:block">Add Content</span>
-        </Button>
-      </PageHeader>
-
-      {/* List Description */}
-      {list.description && (
-        <Card className="sm:max-w-7xl sm:mx-auto mx-4 mt-6 bg-gray-900 border-gray-800">
-          <CardContent>
-            <p className="text-gray-300">{list.description}</p>
-          </CardContent>
-        </Card>
-      )}
+      />
 
       {/* Collaboration Modal */}
       <CollaborationModal
@@ -161,3 +107,32 @@ export default function ListHeader({ initialList }: ListHeaderProps) {
     </>
   );
 }
+
+function ListFacts({ list }: { list: GetListResponse }) {
+  const facts = [
+    list.isArchived && { icon: Archive, text: "Archived" },
+    list.isPublic
+      ? { icon: Globe, text: "Public" }
+      : { icon: Lock, text: "Private" },
+    list.syncWatchStatus && { icon: RefreshCw, text: "Sync" },
+    list.collaborators > 0 && {
+      icon: Users,
+      text: `${list.collaborators} ${list.collaborators === 1 ? "collaborator" : "collaborators"}`,
+    },
+    {
+      icon: FileStack,
+      text: `${list.itemCount} ${list.itemCount === 1 ? "item" : "items"}`,
+    },
+  ].filter((fact) => !!fact);
+
+  return (
+    <ul className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-gray-400">
+      {facts.map(({ icon: Icon, text }) => (
+        <li key={text} className="flex items-center gap-1.5">
+          <Icon aria-hidden="true" className="h-3.5 w-3.5" />
+          {text}
+        </li>
+      ))}
+    </ul>
+  );
+}
```

- [ ] **Step 7: Discover and My Profile**

Apply to `src/app/(authenticated)/(shell)/search/page.tsx`:

```diff
diff --git a/src/app/(authenticated)/(shell)/search/page.tsx b/src/app/(authenticated)/(shell)/search/page.tsx
--- a/src/app/(authenticated)/(shell)/search/page.tsx
+++ b/src/app/(authenticated)/(shell)/search/page.tsx
@@ -5,7 +5,7 @@ import TrendingStrip from "@/components/content/TrendingStrip";
 import { SearchClient } from "@/components/search/SearchClient";
 import { tmdbClient } from "@/lib/tmdb/client";
 
-import { requireUser } from "../requireUser";
+import { requireUser } from "../../requireUser";
 
 export default async function SearchPage() {
   const user = await requireUser("/search");
```

Apply to `src/components/search/SearchClient.tsx`:

```diff
diff --git a/src/components/search/SearchClient.tsx b/src/components/search/SearchClient.tsx
--- a/src/components/search/SearchClient.tsx
+++ b/src/components/search/SearchClient.tsx
@@ -14,7 +14,7 @@ import * as tmdbApi from "@/lib/tmdb/contract";
 
 import { ContentCard } from "../content/ContentCard";
 import { PosterGrid } from "../content/PosterGrid";
-import { PageHeader } from "../ui/PageHeader";
+import { PageHeading } from "../shell/PageHeading";
 
 type ContentType = "all" | "movie" | "tv";
 type SortBy =
@@ -114,19 +114,20 @@ export function SearchClient({ genres, children }: SearchClientProps) {
   const contentLoading = discoverQuery.isLoading && displayContent.length === 0;
 
   return (
-    <div className="min-h-screen bg-gray-950">
-      <PageHeader title="Discover" backLinkHref="/dashboard">
-        <Button
-          variant={showFilters ? "default" : "outline"}
-          size="sm"
-          onClick={() => setShowFilters(!showFilters)}
-        >
-          <Filter className="h-4 w-4 mr-2" />
-          Filters
-        </Button>
-      </PageHeader>
+    <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
+        <PageHeading
+          title="Discover"
+          actions={
+            <Button
+              variant={showFilters ? "default" : "outline"}
+              onClick={() => setShowFilters(!showFilters)}
+            >
+              <Filter className="mr-2 h-4 w-4" />
+              Filters
+            </Button>
+          }
+        />
 
-      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
         {/* Search */}
         <div className="mb-8">
           <SearchInput
@@ -236,13 +237,11 @@ export function SearchClient({ genres, children }: SearchClientProps) {
 
         {/* Results */}
         <section>
-          <div className="flex items-center justify-between mb-6">
-            <h2 className="text-2xl font-bold text-gray-100">
-              {searchQuery
-                ? `Search Results for "${searchQuery}"`
-                : "Discover Content"}
+          {searchQuery && (
+            <h2 className="mb-6 text-xl font-semibold text-gray-100">
+              {`Search Results for "${searchQuery}"`}
             </h2>
-          </div>
+          )}
 
           {searchLoading || contentLoading ? (
             <PosterGrid skeletonCount={20} />
@@ -284,19 +283,18 @@ export function SearchClient({ genres, children }: SearchClientProps) {
           )}
         </section>
 
-        {/* Trending Sidebar */}
+        {/* Trending */}
         {!searchQuery && children && (
           <section className="mt-12">
             <div className="flex items-center gap-2 mb-6">
               <TrendingUp className="h-5 w-5 text-red-400" />
-              <h3 className="text-xl font-semibold text-gray-100">
+              <h2 className="text-xl font-semibold text-gray-100">
                 Trending Today
-              </h3>
+              </h2>
             </div>
             <PosterGrid>{children}</PosterGrid>
           </section>
         )}
       </main>
-    </div>
   );
 }
```

Apply to `src/app/(authenticated)/(shell)/profile/page.tsx`:

```diff
diff --git a/src/app/(authenticated)/(shell)/profile/page.tsx b/src/app/(authenticated)/(shell)/profile/page.tsx
--- a/src/app/(authenticated)/(shell)/profile/page.tsx
+++ b/src/app/(authenticated)/(shell)/profile/page.tsx
@@ -1,6 +1,6 @@
 import { ProfileClient } from "@/components/profile/ProfileClient";
 
-import { requireUser, toClientUser } from "../requireUser";
+import { requireUser, toClientUser } from "../../requireUser";
 
 export default async function ProfilePage() {
   // The resolved user is handed down as a prop rather than discarded. Without
```

Apply to `src/components/profile/ProfileClient.tsx`:

```diff
diff --git a/src/components/profile/ProfileClient.tsx b/src/components/profile/ProfileClient.tsx
--- a/src/components/profile/ProfileClient.tsx
+++ b/src/components/profile/ProfileClient.tsx
@@ -13,7 +13,7 @@ import type { User } from "@/lib/auth/client";
 import * as authApi from "@/lib/auth/contract";
 
 import { useAuth } from "../providers/AuthProvider";
-import { PageHeader } from "../ui/PageHeader";
+import { PageHeading } from "../shell/PageHeading";
 import { DataExportImport } from "./DataExportImport";
 import { PasskeyDevicesViewer } from "./PasskeyDevicesViewer";
 import { ProfilePictureManager } from "./ProfilePictureManager";
@@ -73,15 +73,17 @@ export function ProfileClient({ initialUser }: { initialUser: User }) {
   const handleUserUpdate = async () => await refreshSession();
 
   return (
-    <div className="min-h-screen bg-gray-950">
-      <PageHeader title="My Profile" backLinkHref="/dashboard">
-        <Button variant="destructive" onClick={handleLogout}>
-          <LogOut className="h-5 w-5 mr-2" />
-          Logout
-        </Button>
-      </PageHeader>
-
-      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
+    <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
+        <PageHeading
+          title="My Profile"
+          actions={
+            <Button variant="destructive" onClick={handleLogout}>
+              <LogOut className="mr-2 h-5 w-5" />
+              Logout
+            </Button>
+          }
+        />
+
         <div className="grid grid-cols-1 lg:grid-cols-4 gap-8">
           {/* Sidebar Navigation */}
           <div className="lg:col-span-1">
@@ -229,6 +231,5 @@ export function ProfileClient({ initialUser }: { initialUser: User }) {
           </div>
         </div>
       </main>
-    </div>
   );
 }
```

- [ ] **Step 8: Series Finale recap**

The heading stays outside `<main>`. Three `RecapClient` tests read `<main>` as "the recap is showing", which a phone being sent to the story must never see.

Apply to `src/app/(authenticated)/(shell)/series-finale/[period]/page.tsx`:

```diff
diff --git a/src/app/(authenticated)/(shell)/series-finale/[period]/page.tsx b/src/app/(authenticated)/(shell)/series-finale/[period]/page.tsx
--- a/src/app/(authenticated)/(shell)/series-finale/[period]/page.tsx
+++ b/src/app/(authenticated)/(shell)/series-finale/[period]/page.tsx
@@ -3,7 +3,7 @@ import { notFound } from "next/navigation";
 import { RecapClient } from "@/components/series-finale/RecapClient";
 import { parsePeriodLabel } from "@/lib/series-finale/periods";
 
-import { requireUser, toClientUser } from "../../requireUser";
+import { requireUser, toClientUser } from "../../../requireUser";
 
 interface SeriesFinalePageProps {
   params: Promise<{ period: string }>;
@@ -19,9 +19,5 @@ export default async function SeriesFinalePage({
   // it would come back as a 400 and read as "try again in a moment".
   if (!parsePeriodLabel(period)) notFound();
 
-  return (
-    <div className="min-h-screen bg-gray-950">
-      <RecapClient period={period} user={toClientUser(user)} />
-    </div>
-  );
+  return <RecapClient period={period} user={toClientUser(user)} />;
 }
```

Apply to `src/components/series-finale/RecapClient.tsx`:

```diff
diff --git a/src/components/series-finale/RecapClient.tsx b/src/components/series-finale/RecapClient.tsx
--- a/src/components/series-finale/RecapClient.tsx
+++ b/src/components/series-finale/RecapClient.tsx
@@ -11,11 +11,11 @@ import {
   useState,
 } from "react";
 
+import { PageHeading } from "@/components/shell/PageHeading";
 import { Badge } from "@/components/ui/Badge";
 import { Button } from "@/components/ui/Button";
 import { Card } from "@/components/ui/Card";
 import { LoadingSpinner } from "@/components/ui/LoadingSpinner";
-import { PageHeader } from "@/components/ui/PageHeader";
 import { usePhoneViewport } from "@/hooks/usePhoneViewport";
 import { useProgressRouter } from "@/hooks/useProgressRouter";
 import {
@@ -116,44 +116,42 @@ export function RecapClient({ period, user }: RecapClientProps) {
     if (handOver) router.replace(`/series-finale/${period}/story`);
   }, [handOver, router, period]);
 
-  // The header's bar is a fixed height, so a failed share is said below it.
   const [shareFailed, setShareFailed] = useState(false);
 
-  // The header is there from the first render, a full page load's included;
+  // The heading is there from the first render, a full page load's included;
   // its actions wait for a year to act on, and never appear for a phone being
   // handed on to the story (Share would prefetch a card for nothing).
   const actions = showPage && payload !== undefined && !payload.thin;
 
   return (
     <>
-      <PageHeader
-        title={`Series Finale ${period}`}
-        backLinkHref={PROFILE_DATA_TAB}
-        backLinkLabel="Back to profile"
-      >
-        {actions ? (
-          <>
-            {/* Below sm, both fold to icons so the title keeps its line. */}
-            <Button
-              variant="outline"
-              size="sm"
-              className="px-2.5 sm:px-3"
-              asChild
-            >
-              <Link href={`/series-finale/${period}/story`}>
-                <Play aria-hidden="true" className="h-4 w-4 sm:hidden" />
-                <span className="sr-only sm:not-sr-only">Play as story</span>
-              </Link>
-            </Button>
-            <ShareButton
-              period={period}
-              username={user.username}
-              collapse
-              onFailureChange={setShareFailed}
-            />
-          </>
-        ) : null}
-      </PageHeader>
+      <Container className="pt-8">
+        <PageHeading
+          title={`Series Finale ${period}`}
+          back={{ href: PROFILE_DATA_TAB, label: "Back to profile" }}
+          actions={
+            actions && (
+              <>
+                {/* Below sm, both fold to icons so the title keeps its line. */}
+                <Button variant="outline" className="px-3 sm:px-4" asChild>
+                  <Link href={`/series-finale/${period}/story`}>
+                    <Play aria-hidden="true" className="h-4 w-4 sm:hidden" />
+                    <span className="sr-only sm:not-sr-only">
+                      Play as story
+                    </span>
+                  </Link>
+                </Button>
+                <ShareButton
+                  period={period}
+                  username={user.username}
+                  collapse
+                  onFailureChange={setShareFailed}
+                />
+              </>
+            )
+          }
+        />
+      </Container>
       {actions && shareFailed ? <ShareFailureNotice /> : null}
       {showPage ? (
         <main>
@@ -184,9 +182,8 @@ function PageSpinner() {
 }
 
 /**
- * A failed share, said just under the header and kept there as the page
- * scrolls. It takes no room in the page: it floats over the hero's top
- * padding, or over whatever has scrolled beneath the header.
+ * A failed share, said under the heading and kept under the top bar as the
+ * page scrolls. It takes no room in the page: it floats over whatever is there.
  */
 function ShareFailureNotice() {
   return (
```

Apply to `src/components/series-finale/ShareButton.tsx`:

```diff
diff --git a/src/components/series-finale/ShareButton.tsx b/src/components/series-finale/ShareButton.tsx
--- a/src/components/series-finale/ShareButton.tsx
+++ b/src/components/series-finale/ShareButton.tsx
@@ -61,18 +61,17 @@ interface ShareButtonProps {
   period: string;
   /** The viewer's username, which the server draws on the card. */
   username: string;
-  /** "Share" in the recap header, "Share your card" on the story's close. */
+  /** "Share" in the recap heading, "Share your card" on the story's close. */
   label?: string;
-  size?: "sm" | "lg";
+  size?: "default" | "lg";
   /**
    * Below `sm`, show only the icon; the label stays the button's accessible
-   * name. For the recap header, where a phone has no room for the words.
+   * name. For the recap heading, where a phone has no room for the words.
    */
   collapse?: boolean;
   /**
    * When given, a failure is the caller's to show (with
-   * `SHARE_FAILURE_LINE`), and the button draws no line of its own: the recap
-   * header's bar has a fixed height, so the line goes below it. Called with
+   * `SHARE_FAILURE_LINE`), and the button draws no line of its own. Called with
    * true on a failure and false when the next attempt starts.
    */
   onFailureChange?: (failed: boolean) => void;
@@ -95,7 +94,7 @@ export function ShareButton({
   period,
   username,
   label = "Share",
-  size = "sm",
+  size = "default",
   collapse = false,
   onFailureChange,
 }: ShareButtonProps) {
@@ -162,7 +161,7 @@ export function ShareButton({
       <Button
         variant="gradient"
         size={size}
-        className={cn(collapse && "px-2.5 sm:px-3")}
+        className={cn(collapse && "px-3 sm:px-4")}
         onClick={() => void share()}
         disabled={busy}
       >
```

- [ ] **Step 9: Cut `PageHeader` down to what Help uses**

Its back link had no accessible name, so it gets one.

Replace the contents of `src/components/ui/PageHeader.tsx`:

```tsx
import { ArrowLeft } from "lucide-react";
import Link from "next/link";

import { Button } from "@/components/ui/Button";

interface PageHeaderProps {
  title: string;
  backLinkHref: string;
  /** Accessible name for the icon-only back link, e.g. "Back to home". */
  backLinkLabel: string;
}

/** The Help Center's bar. Signed-in pages use AppShell and PageHeading. */
export function PageHeader({
  title,
  backLinkHref,
  backLinkLabel,
}: PageHeaderProps) {
  return (
    <header className="border-b border-gray-800 bg-gray-900/50 backdrop-blur-sm sticky top-0 z-50">
      <div className="mx-auto flex h-16 max-w-7xl items-center gap-2 px-4 sm:gap-4 sm:px-6 lg:px-8">
        <Button variant="ghost" size="icon" asChild>
          <Link href={backLinkHref} aria-label={backLinkLabel}>
            <ArrowLeft className="h-4 w-4" />
          </Link>
        </Button>
        <h1 className="truncate text-xl font-bold text-gray-100">{title}</h1>
      </div>
    </header>
  );
}
```

Apply to `src/app/(public)/help/layout.tsx`:

```diff
diff --git a/src/app/(public)/help/layout.tsx b/src/app/(public)/help/layout.tsx
--- a/src/app/(public)/help/layout.tsx
+++ b/src/app/(public)/help/layout.tsx
@@ -14,7 +14,11 @@ export default async function HelpLayout({
 
   return (
     <div className="min-h-screen">
-      <PageHeader title="Help Center" backLinkHref="/" />
+      <PageHeader
+        title="Help Center"
+        backLinkHref="/"
+        backLinkLabel="Back to home"
+      />
       <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
         <div className="grid grid-cols-1 md:grid-cols-[260px_1fr] gap-8">
           <aside className="md:sticky md:top-24 h-fit rounded-lg border border-gray-800 bg-gray-900/30 p-4">
```

- [ ] **Step 10: Update the end-to-end specs and the bundle baseline**

The recap's actions left the page's `banner`, so these specs find them on the page instead. The layout checks now ask that the title and Share sit clear of the top bar. They run in Task 11.

The baseline's keys are route paths, so they follow the move. Its sizes do not change.

Apply to `e2e/series-finale/specs/40-recap.e2e.ts`:

```diff
diff --git a/e2e/series-finale/specs/40-recap.e2e.ts b/e2e/series-finale/specs/40-recap.e2e.ts
--- a/e2e/series-finale/specs/40-recap.e2e.ts
+++ b/e2e/series-finale/specs/40-recap.e2e.ts
@@ -421,12 +421,11 @@ test("compare: the closest peer first, then every peer swapped in, each with the
   }
 });
 
-test("header actions and the TMDB footer", async ({ page }) => {
+test("heading actions and the TMDB footer", async ({ page }) => {
   await openAvaRecap(page);
-  const header = page.getByRole("banner");
-  const story = header.getByRole("link", { name: "Play as story" });
-  check("recap-header-play-as-story", "the header links 'Play as story' to the 2025 story", "/series-finale/2025/story", await story.getAttribute("href", { timeout: 1_000 }).catch(() => null));
-  check("recap-header-share", "the header has a 'Share' button", true, await header.getByRole("button", { name: "Share" }).isVisible());
+  const story = page.getByRole("link", { name: "Play as story" });
+  check("recap-header-play-as-story", "the heading links 'Play as story' to the 2025 story", "/series-finale/2025/story", await story.getAttribute("href", { timeout: 1_000 }).catch(() => null));
+  check("recap-header-share", "the heading has a 'Share' button", true, await page.getByRole("button", { name: "Share" }).isVisible());
 
   const footer = recapSection(page, "footer");
   check("recap-footer-tmdb-logo", "the footer carries the TMDB logo", true, await footer.getByRole("img", { name: "TMDB" }).isVisible());
```

Apply to `e2e/series-finale/specs/41-recap-visual.e2e.ts`:

```diff
diff --git a/e2e/series-finale/specs/41-recap-visual.e2e.ts b/e2e/series-finale/specs/41-recap-visual.e2e.ts
--- a/e2e/series-finale/specs/41-recap-visual.e2e.ts
+++ b/e2e/series-finale/specs/41-recap-visual.e2e.ts
@@ -90,17 +90,16 @@ for (const { user, slug, year } of RECAPS) {
       await shot(page, `recap/${name}/full`, { fullPage: true });
       if (!rendered) return;
 
-      // Layout: nothing may push the page sideways, and the header's title
-      // must sit inside the header bar rather than spill out of it -- whole,
-      // not cut to an ellipsis (PageHeader truncates a title that cannot fit).
+      // Layout: nothing may push the page sideways, and the title must sit
+      // clear of the top bar, whole.
       const layout = await page.evaluate(() => {
-        const header = document.querySelector("header")?.getBoundingClientRect();
-        const h1 = document.querySelector("header h1");
+        const bar = document.querySelector("header")?.getBoundingClientRect();
+        const h1 = document.querySelector("h1");
         const title = h1?.getBoundingClientRect();
         return {
           viewportWidth: document.documentElement.clientWidth,
           pageWidth: document.documentElement.scrollWidth,
-          titleInsideHeader: !!header && !!title && title.top >= header.top && title.bottom <= header.bottom,
+          titleBelowBar: !!bar && !!title && title.top >= bar.bottom,
           titleWhole: !!h1 && h1.scrollWidth <= h1.clientWidth,
         };
       });
@@ -112,9 +111,9 @@ for (const { user, slug, year } of RECAPS) {
       );
       check(
         `visual-${name}-header-title-fits`,
-        "the header's 'Series Finale <year>' title fits inside the header bar, whole (not truncated)",
-        { insideHeader: true, whole: true },
-        { insideHeader: layout.titleInsideHeader, whole: layout.titleWhole },
+        "the 'Series Finale <year>' title sits below the top bar, whole",
+        { belowBar: true, whole: true },
+        { belowBar: layout.titleBelowBar, whole: layout.titleWhole },
       );
 
       const shown: Record<string, boolean> = {};
```

Apply to `e2e/series-finale/specs/70-share-button.e2e.ts`:

```diff
diff --git a/e2e/series-finale/specs/70-share-button.e2e.ts b/e2e/series-finale/specs/70-share-button.e2e.ts
--- a/e2e/series-finale/specs/70-share-button.e2e.ts
+++ b/e2e/series-finale/specs/70-share-button.e2e.ts
@@ -116,9 +116,9 @@ async function directCard(page: Page): Promise<Buffer> {
   return (await page.request.get(CARD_PATH)).body();
 }
 
-/** The recap header's Share button. */
-function headerShare(page: Page): Locator {
-  return page.getByRole("banner").getByRole("button", { name: "Share", exact: true });
+/** The recap heading's Share button. */
+function headingShare(page: Page): Locator {
+  return page.getByRole("button", { name: "Share", exact: true });
 }
 
 /** Opens ava's 2025 recap; logs whether it rendered, and stops the test if it did not. */
@@ -163,7 +163,7 @@ test("desktop: Share downloads series-finale-2025.png, the card prefetched on mo
   );
 
   const downloaded = page.waitForEvent("download", { timeout: 15_000 });
-  await headerShare(page).click();
+  await headingShare(page).click();
   const download = await downloaded.catch(() => null);
   check("share-desktop-download", `clicking Share starts a download named ${CARD_NAME}`, CARD_NAME, download?.suggestedFilename() ?? null);
   if (!download) return;
@@ -188,7 +188,7 @@ test("phone: Share hands navigator.share exactly one PNG file, and nothing else"
   await prefetched;
   check("share-phone-prefetch", "the card was requested as the button mounted, before the tap", 1, cardRequests.length);
 
-  await press(headerShare(page), hasTouch);
+  await press(headingShare(page), hasTouch);
   const called = await shareCalled(page);
   const calls = await shareCalls(page);
   check(
@@ -215,11 +215,11 @@ test("phone: cancelling the share sheet is not a failure", async ({ page, hasTou
   await openAvaRecap(page, "share-cancel-recap");
   await prefetched;
 
-  await press(headerShare(page), hasTouch);
+  await press(headingShare(page), hasTouch);
   check("share-cancel-called", "the tap reached navigator.share, which rejected with an AbortError", true, await shareCalled(page));
   check("share-cancel-no-failure-line", "after the cancel there is no failure line", 0, await failureLineAfterSettling(page));
   check("share-cancel-no-download", "a cancel does not fall back to a download", [], downloads);
-  check("share-cancel-button-enabled", "the button is usable again", true, await headerShare(page).isEnabled());
+  check("share-cancel-button-enabled", "the button is usable again", true, await headingShare(page).isEnabled());
 });
 
 test("a card that cannot be made shows the failure line", async ({ page, hasTouch }) => {
@@ -238,7 +238,7 @@ test("a card that cannot be made shows the failure line", async ({ page, hasTouc
     check("share-failure-prefetch-failed", "the mount-time prefetch got the forced 500", 1, served);
     check("share-failure-no-line-before", "no failure line before anyone asks to share", 0, await page.getByText(FAILURE_LINE).count());
 
-    await press(headerShare(page), hasTouch);
+    await press(headingShare(page), hasTouch);
     const shown = await becomesVisible(page.getByText(FAILURE_LINE), 10_000);
     check("share-failure-line", `after Share: "${FAILURE_LINE}"`, true, shown);
     check("share-failure-refetched", "Share asked for the card again rather than giving up on the failed prefetch", 2, served);
@@ -246,29 +246,28 @@ test("a card that cannot be made shows the failure line", async ({ page, hasTouc
       downloads,
       shareCalls: (await shareCalls(page)).length,
     });
-    // APP FINDING F6, fixed: the line used to sit under the button inside the
-    // header's fixed-height bar, pushing the button off its top. Now the
-    // button stays in the bar and the line is set below the bar, outside it
-    // (RecapClient's ShareFailureNotice), where it is visible.
+    // APP FINDING F6, fixed: the line used to push the button off the top of
+    // the header. It now floats below the button (RecapClient's
+    // ShareFailureNotice).
     const span = async (element: Locator) => {
       const box = await element.boundingBox({ timeout: 2_000 }).catch(() => null);
       return box && { top: Math.round(box.y), bottom: Math.round(box.y + box.height) };
     };
-    const [bar, button, line] = await Promise.all([span(page.getByRole("banner")), span(headerShare(page)), span(page.getByText(FAILURE_LINE))]);
-    const inside = (box: { top: number; bottom: number } | null) => !!bar && !!box && box.top >= bar.top && box.bottom <= bar.bottom;
-    const below = !!bar && !!line && line.top >= bar.bottom;
+    const [bar, button, line] = await Promise.all([span(page.getByRole("banner")), span(headingShare(page)), span(page.getByText(FAILURE_LINE))]);
+    const buttonBelowBar = !!bar && !!button && button.top >= bar.bottom;
+    const lineBelowButton = !!button && !!line && line.top >= button.bottom;
     check(
       "share-failure-layout",
-      "with the failure line shown, the Share button lies inside the header bar and the line sits below the bar, visible",
-      { buttonInsideBar: true, lineBelowBar: true, lineVisible: true },
-      { buttonInsideBar: inside(button), lineBelowBar: below, lineVisible: await page.getByText(FAILURE_LINE).isVisible() },
+      "with the failure line shown, the Share button lies clear of the top bar and the line sits below the button, visible",
+      { buttonBelowBar: true, lineBelowButton: true, lineVisible: true },
+      { buttonBelowBar, lineBelowButton, lineVisible: await page.getByText(FAILURE_LINE).isVisible() },
     );
     note(
       "share-failure-layout-boxes",
-      "vertical extents (CSS px) of the header bar, the Share button and the failure line",
-      "button within the bar, line below it",
+      "vertical extents (CSS px) of the top bar, the Share button and the failure line",
+      "button below the bar, line below the button",
       { bar, button, line },
-      inside(button) && below,
+      buttonBelowBar && lineBelowButton,
     );
     await shot(page, "share/failure-line");
   } finally {
```

Apply to `e2e/series-finale/specs/90-account-switch.e2e.ts`:

```diff
diff --git a/e2e/series-finale/specs/90-account-switch.e2e.ts b/e2e/series-finale/specs/90-account-switch.e2e.ts
--- a/e2e/series-finale/specs/90-account-switch.e2e.ts
+++ b/e2e/series-finale/specs/90-account-switch.e2e.ts
@@ -212,7 +212,7 @@ test("one tab: ava signs out, bat signs in, and bat sees only his own recap and
   mkdirSync(CARDS_DIR, { recursive: true });
   writeFileSync(join(CARDS_DIR, `ava-${YEAR}-before-switch.png`), avaCardBytes);
   const downloaded = page.waitForEvent("download", { timeout: 15_000 });
-  await page.getByRole("banner").getByRole("button", { name: "Share", exact: true }).click();
+  await page.getByRole("button", { name: "Share", exact: true }).click();
   const download = await downloaded.catch(() => null);
   check("switch-bat-download", `Share downloads ${CARD_NAME}`, CARD_NAME, download?.suggestedFilename() ?? null);
   if (download) {
```

Apply to `tools/page-bundle-baseline.json`:

```diff
diff --git a/tools/page-bundle-baseline.json b/tools/page-bundle-baseline.json
--- a/tools/page-bundle-baseline.json
+++ b/tools/page-bundle-baseline.json
@@ -1,12 +1,12 @@
 {
-  "/(authenticated)/activity": 208084,
-  "/(authenticated)/dashboard": 299787,
-  "/(authenticated)/lists/[id]": 290302,
-  "/(authenticated)/lists/archived": 262039,
-  "/(authenticated)/lists": 262039,
-  "/(authenticated)/profile": 287726,
-  "/(authenticated)/search": 279654,
-  "/(authenticated)/series-finale/[period]": 214299,
+  "/(authenticated)/(shell)/activity": 208084,
+  "/(authenticated)/(shell)/dashboard": 299787,
+  "/(authenticated)/(shell)/lists/[id]": 290302,
+  "/(authenticated)/(shell)/lists/archived": 262039,
+  "/(authenticated)/(shell)/lists": 262039,
+  "/(authenticated)/(shell)/profile": 287726,
+  "/(authenticated)/(shell)/search": 279654,
+  "/(authenticated)/(shell)/series-finale/[period]": 214299,
   "/(authenticated)/series-finale/[period]/story": 215823,
   "/(public)/auth/claim": 182795,
   "/(public)/auth": 190254,
```

- [ ] **Step 11: Run the tests, types, lint and build**

Run: `pnpm vitest run "src/app/(authenticated)" src/components/lists src/components/search src/components/series-finale src/components/profile src/components/activity src/components/ui`
Expected: PASS.

Run: `pnpm typecheck && pnpm lint:ci`
Expected: no errors, no warnings.

Run: `DATABASE_URL=postgres://x:x@localhost:1/x pnpm build`
Expected: exits 0, and the route list shows `/dashboard`, `/activity`, `/lists`, `/lists/[id]`, `/lists/archived`, `/search`, `/profile`, `/series-finale/[period]` and `/series-finale/[period]/story`. The database URL points nowhere on purpose.

Run: `grep -rn "ui/PageHeader\"" src --include='*.tsx'`
Expected: only the Help layout and `PageHeader.test.tsx`.

- [ ] **Step 12: Commit**

```bash
git add -A src e2e tools
git commit -m "feat: give every signed-in page the same navigation and heading" -m "Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"
```


---

### Task 8: My Profile on phones

**Depends on:** Task 7

**Files:**
- Modify: `src/components/profile/ProfileClient.tsx`, `src/components/profile/UsernameChanger.tsx`, `src/components/profile/TimezoneSelector.tsx`, `src/components/profile/ProfilePictureManager.tsx`, `e2e/series-finale/support/profile.ts`, `e2e/series-finale/specs/90-account-switch.e2e.ts`
- Test: `src/components/profile/ProfileClient.test.tsx`

**Interfaces:**
- Produces: one `<nav aria-label="Profile sections">`, a row of tabs below `lg` and today's sidebar from `lg`. The last button is "Data" below `lg` and "Data Management" from `lg`.

- [ ] **Step 1: Write the failing test**

Apply to `src/components/profile/ProfileClient.test.tsx`:

```diff
diff --git a/src/components/profile/ProfileClient.test.tsx b/src/components/profile/ProfileClient.test.tsx
--- a/src/components/profile/ProfileClient.test.tsx
+++ b/src/components/profile/ProfileClient.test.tsx
@@ -1,4 +1,4 @@
-import { fireEvent, render, screen, waitFor } from "@testing-library/react";
+import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
 import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
 
 import { ProfileClient } from "./ProfileClient";
@@ -138,6 +138,22 @@ describe("ProfileClient", () => {
     expect(screen.getByText("StreamingPreferences")).toBeInTheDocument();
   });
 
+  it("marks only the open section", () => {
+    render(<ProfileClient initialUser={SERVER_USER} />);
+
+    fireEvent.click(screen.getByRole("button", { name: "Security" }));
+
+    const sections = screen.getByRole("navigation", {
+      name: "Profile sections",
+    });
+    expect(
+      within(sections)
+        .getAllByRole("button")
+        .filter((button) => button.hasAttribute("aria-current"))
+        .map((button) => button.textContent),
+    ).toEqual(["Security"]);
+  });
+
   // UI-14: `validTabs` was an inline array literal, so useFragmentNavigation's
   // memoised getter changed identity every render and its popstate effect tore
   // the listener down and re-added it continuously.
```

- [ ] **Step 2: Run it to see it fail**

Run: `pnpm vitest run src/components/profile/ProfileClient.test.tsx`
Expected: FAIL, 1 of 9: `marks only the open section`.

- [ ] **Step 3: Turn the sidebar into tabs below `lg`**

Apply to `src/components/profile/ProfileClient.tsx`:

```diff
diff --git a/src/components/profile/ProfileClient.tsx b/src/components/profile/ProfileClient.tsx
--- a/src/components/profile/ProfileClient.tsx
+++ b/src/components/profile/ProfileClient.tsx
@@ -1,6 +1,13 @@
 "use client";
 
-import { LogOut, Settings, Shield, Tv,User as UserIcon } from "lucide-react";
+import {
+  LogOut,
+  type LucideIcon,
+  Settings,
+  Shield,
+  Tv,
+  User as UserIcon,
+} from "lucide-react";
 
 import { CrewComparisonToggle } from "@/components/series-finale/CrewComparisonToggle";
 import { ProfileFinaleRows } from "@/components/series-finale/ProfileFinaleRows";
@@ -11,6 +18,7 @@ import { useProgressRouter } from "@/hooks/useProgressRouter";
 import { api, isApiError } from "@/lib/api/client";
 import type { User } from "@/lib/auth/client";
 import * as authApi from "@/lib/auth/contract";
+import { cn } from "@/lib/utils";
 
 import { useAuth } from "../providers/AuthProvider";
 import { PageHeading } from "../shell/PageHeading";
@@ -23,17 +31,23 @@ import { UsernameChanger } from "./UsernameChanger";
 
 type ProfileTab = "profile" | "security" | "data" | "streaming";
 
-// Hoisted out of the component because useFragmentNavigation memoises on this
-// array's identity. An inline literal is a new array every render, so the
-// memoised callback changed identity too and the hook's popstate effect tore its
-// listener down and re-added it on every single render.
-const PROFILE_TABS: ProfileTab[] = [
-  "profile",
-  "security",
-  "data",
-  "streaming",
+const TABS: Array<{
+  key: ProfileTab;
+  label: string;
+  /** The rest of the label, where there is room for it. */
+  more?: string;
+  icon: LucideIcon;
+}> = [
+  { key: "profile", label: "Profile", icon: UserIcon },
+  { key: "security", label: "Security", icon: Shield },
+  { key: "streaming", label: "Streaming", icon: Tv },
+  { key: "data", label: "Data", more: "Management", icon: Settings },
 ];
 
+// Outside the component because useFragmentNavigation memoises on this array's
+// identity: a new array each render would re-subscribe its popstate listener.
+const PROFILE_TABS = TABS.map(({ key }) => key);
+
 export function ProfileClient({ initialUser }: { initialUser: User }) {
   const router = useProgressRouter();
   const { user: contextUser, refreshSession, clearAuth } = useAuth();
@@ -85,59 +99,38 @@ export function ProfileClient({ initialUser }: { initialUser: User }) {
         />
 
         <div className="grid grid-cols-1 lg:grid-cols-4 gap-8">
-          {/* Sidebar Navigation */}
-          <div className="lg:col-span-1">
-            <Card size="sm">
-              <CardContent>
-                <nav className="space-y-2">
-                  <button
-                    onClick={() => setActiveTab("profile")}
-                    className={`w-full flex items-center gap-3 px-3 py-2 rounded-lg text-left transition-colors ${
-                      activeTab === "profile"
-                        ? "bg-red-500/20 text-red-400 border border-red-500/30"
-                        : "text-gray-300 hover:bg-gray-800 hover:text-gray-100"
-                    }`}
-                  >
-                    <UserIcon className="h-4 w-4" />
-                    Profile
-                  </button>
-                  <button
-                    onClick={() => setActiveTab("security")}
-                    className={`w-full flex items-center gap-3 px-3 py-2 rounded-lg text-left transition-colors ${
-                      activeTab === "security"
-                        ? "bg-red-500/20 text-red-400 border border-red-500/30"
-                        : "text-gray-300 hover:bg-gray-800 hover:text-gray-100"
-                    }`}
-                  >
-                    <Shield className="h-4 w-4" />
-                    Security
-                  </button>
-                  <button
-                    onClick={() => setActiveTab("streaming")}
-                    className={`w-full flex items-center gap-3 px-3 py-2 rounded-lg text-left transition-colors ${
-                      activeTab === "streaming"
-                        ? "bg-red-500/20 text-red-400 border border-red-500/30"
-                        : "text-gray-300 hover:bg-gray-800 hover:text-gray-100"
-                    }`}
-                  >
-                    <Tv className="h-4 w-4" />
-                    Streaming
-                  </button>
-                  <button
-                    onClick={() => setActiveTab("data")}
-                    className={`w-full flex items-center gap-3 px-3 py-2 rounded-lg text-left transition-colors ${
-                      activeTab === "data"
-                        ? "bg-red-500/20 text-red-400 border border-red-500/30"
-                        : "text-gray-300 hover:bg-gray-800 hover:text-gray-100"
-                    }`}
-                  >
-                    <Settings className="h-4 w-4" />
-                    Data Management
-                  </button>
-                </nav>
-              </CardContent>
-            </Card>
-          </div>
+          {/* A row of tabs, then a sidebar from lg. */}
+          <nav
+            aria-label="Profile sections"
+            className="flex h-fit rounded-lg border border-gray-600 bg-gray-800 p-1 lg:col-span-1 lg:flex-col lg:gap-2 lg:border-gray-800 lg:bg-gray-900 lg:p-4"
+          >
+            {TABS.map(({ key, label, more, icon: Icon }) => (
+              <button
+                key={key}
+                type="button"
+                onClick={() => setActiveTab(key)}
+                aria-current={activeTab === key ? "true" : undefined}
+                className={cn(
+                  "flex flex-1 items-center justify-center rounded-md px-2 py-1.5 text-sm font-medium transition-colors focus-visible:ring-2 focus-visible:ring-red-500 focus-visible:outline-none",
+                  "lg:justify-start lg:gap-3 lg:rounded-lg lg:border lg:px-3 lg:py-2 lg:text-base lg:font-normal",
+                  activeTab === key
+                    ? "bg-red-600 text-white lg:border-red-500/30 lg:bg-red-500/20 lg:text-red-400"
+                    : "text-gray-300 hover:text-white lg:border-transparent lg:hover:bg-gray-800",
+                )}
+              >
+                <Icon aria-hidden="true" className="hidden h-4 w-4 lg:block" />
+                <span>
+                  {label}
+                  {more && (
+                    <>
+                      {" "}
+                      <span className="hidden lg:inline">{more}</span>
+                    </>
+                  )}
+                </span>
+              </button>
+            ))}
+          </nav>
 
           {/* Main Content */}
           <div className="lg:col-span-3">
```

- [ ] **Step 4: Give the settings' text more room on phones**

Apply to `src/components/profile/UsernameChanger.tsx`:

```diff
diff --git a/src/components/profile/UsernameChanger.tsx b/src/components/profile/UsernameChanger.tsx
--- a/src/components/profile/UsernameChanger.tsx
+++ b/src/components/profile/UsernameChanger.tsx
@@ -96,14 +96,14 @@ export function UsernameChanger({ user, onUserUpdate }: UsernameChangerProps) {
     <div className="space-y-4">
       <div className="flex items-start gap-6">
         {/* Username Icon */}
-        <div className="flex-shrink-0">
+        <div className="hidden flex-shrink-0 sm:block">
           <div className="w-12 h-12 rounded-full bg-gray-800 border-2 border-gray-700 flex items-center justify-center">
             <UserIcon className="h-6 w-6 text-gray-400" />
           </div>
         </div>
 
         {/* Username Management */}
-        <div className="flex-1 space-y-4">
+        <div className="min-w-0 flex-1 space-y-4">
           <div>
             <h3 className="text-lg font-medium text-gray-100 mb-2">Username</h3>
             <p className="text-sm text-gray-400">
```

Apply to `src/components/profile/TimezoneSelector.tsx`:

```diff
diff --git a/src/components/profile/TimezoneSelector.tsx b/src/components/profile/TimezoneSelector.tsx
--- a/src/components/profile/TimezoneSelector.tsx
+++ b/src/components/profile/TimezoneSelector.tsx
@@ -94,14 +94,14 @@ export function TimezoneSelector({ user, onUserUpdate }: Props) {
     <div className="space-y-4">
       <div className="flex items-start gap-6">
         {/* Timezone Icon */}
-        <div className="flex-shrink-0">
+        <div className="hidden flex-shrink-0 sm:block">
           <div className="w-12 h-12 rounded-full bg-gray-800 border-2 border-gray-700 flex items-center justify-center">
             <Globe className="h-6 w-6 text-gray-400" />
           </div>
         </div>
 
         {/* Timezone Management */}
-        <div className="flex-1 space-y-4">
+        <div className="min-w-0 flex-1 space-y-4">
           <div>
             <h3 className="text-lg font-medium text-gray-100 mb-2">Timezone</h3>
             <p className="text-sm text-gray-400">
```

Apply to `src/components/profile/ProfilePictureManager.tsx`:

```diff
diff --git a/src/components/profile/ProfilePictureManager.tsx b/src/components/profile/ProfilePictureManager.tsx
--- a/src/components/profile/ProfilePictureManager.tsx
+++ b/src/components/profile/ProfilePictureManager.tsx
@@ -90,11 +90,11 @@ export function ProfilePictureManager({
 
   return (
     <div className="space-y-4">
-      <div className="flex items-start gap-6">
+      <div className="flex items-start gap-4 sm:gap-6">
         {/* Profile Picture Display */}
         <div className="flex-shrink-0">
           <div className="relative">
-            <div className="w-24 h-24 rounded-full bg-gray-800 border-2 border-gray-700 overflow-hidden flex items-center justify-center">
+            <div className="w-16 h-16 sm:w-24 sm:h-24 rounded-full bg-gray-800 border-2 border-gray-700 overflow-hidden flex items-center justify-center">
               {user.profilePictureUrl && !previewError ? (
                 // URL could be from anywhere
                 // eslint-disable-next-line @next/next/no-img-element
@@ -113,7 +113,7 @@ export function ProfilePictureManager({
         </div>
 
         {/* Profile Picture Management */}
-        <div className="flex-1 space-y-4">
+        <div className="min-w-0 flex-1 space-y-4">
           <div>
             <h3 className="text-lg font-medium text-gray-100 mb-2">
               Profile Picture
```

- [ ] **Step 5: Update the end-to-end helpers**

The tab has a shorter name on a phone. Logout is now inside `<main>` and is red, so the check for red error text has to leave buttons out.

Apply to `e2e/series-finale/support/profile.ts`:

```diff
diff --git a/e2e/series-finale/support/profile.ts b/e2e/series-finale/support/profile.ts
--- a/e2e/series-finale/support/profile.ts
+++ b/e2e/series-finale/support/profile.ts
@@ -17,11 +17,11 @@ const TAB_TITLE: Record<ProfileTab, string> = {
   streaming: "Streaming Preferences",
 };
 
-/** Each tab's button in the profile's sidebar. */
-const TAB_BUTTON: Record<ProfileTab, string> = {
+/** Each tab's button: a sidebar from lg, a row of tabs with a shorter label below it. */
+const TAB_BUTTON: Record<ProfileTab, string | RegExp> = {
   profile: "Profile",
   security: "Security",
-  data: "Data Management",
+  data: /^Data( Management)?$/,
   streaming: "Streaming",
 };
 
@@ -49,7 +49,7 @@ export async function openProfileTab(page: Page, tab: ProfileTab): Promise<boole
   return becomesVisible(tabTitle(page, tab), 15_000);
 }
 
-/** Switches tab with the sidebar button (no page load) and says whether it rendered. */
+/** Switches tab with its button (no page load) and says whether it rendered. */
 export async function clickProfileTab(page: Page, tab: ProfileTab): Promise<boolean> {
   await page.getByRole("button", { name: TAB_BUTTON[tab], exact: true }).click();
   return becomesVisible(tabTitle(page, tab), 15_000);
@@ -112,7 +112,7 @@ export function sessionPut(page: Page): Promise<Response> {
   );
 }
 
-/** The profile header's Logout button. */
+/** The profile heading's Logout button. */
 export function logoutButton(page: Page): Locator {
   return page.getByRole("button", { name: "Logout" });
 }
```

Apply to `e2e/series-finale/specs/90-account-switch.e2e.ts`:

```diff
diff --git a/e2e/series-finale/specs/90-account-switch.e2e.ts b/e2e/series-finale/specs/90-account-switch.e2e.ts
--- a/e2e/series-finale/specs/90-account-switch.e2e.ts
+++ b/e2e/series-finale/specs/90-account-switch.e2e.ts
@@ -102,15 +102,15 @@ async function clickThroughToRecap(page: Page, username: string): Promise<boolea
 /**
  * From now until the page leaves /profile, records every distinct error line
  * the profile shows: the red text its panels use for a failed load (the
- * passkey list's box, the streaming panel's line), outside the tab bar --
- * whose active tab is red too. Also samples them once right away.
+ * passkey list's box, the streaming panel's line), outside the tabs and
+ * Logout, which are red too. Also samples them once right away.
  */
 async function watchProfileErrors(page: Page): Promise<void> {
   await page.evaluate(() => {
     const store = window as unknown as { __e2eProfileErrors: string[]; __e2eProfileErrorsNow: () => string[] };
     store.__e2eProfileErrorsNow = () =>
       Array.from(document.querySelectorAll("main .text-red-400"))
-        .filter((element) => !element.closest("nav") && element.getClientRects().length > 0)
+        .filter((element) => !element.closest("nav, button") && element.getClientRects().length > 0)
         .map((element) => element.textContent?.replace(/\s+/g, " ").trim() ?? "")
         .filter((text) => text !== "");
     store.__e2eProfileErrors = [];
```

- [ ] **Step 6: Run the tests, types and lint**

Run: `pnpm vitest run src/components/profile`
Expected: PASS, including all 9 in `ProfileClient.test.tsx`.

Run: `pnpm typecheck && pnpm lint:ci`
Expected: no errors, no warnings.

- [ ] **Step 7: Commit**

```bash
git add src/components/profile e2e
git commit -m "feat: show My Profile's sections as tabs on small screens" -m "Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"
```


---

### Task 9: Button sizes

**Depends on:** Task 8 (both change three My Profile files)

**Files:**
- Modify: `src/app/(authenticated)/(shell)/dashboard/page.tsx`, `src/components/activity/ActivityFeed.tsx`, `src/components/lists/ListFilters.tsx`, `src/components/series-finale/SeriesFinaleNotices.tsx`, and `UsernameChanger`, `TimezoneSelector`, `ProfilePictureManager`, `PasskeyDevicesViewer`, `StreamingPreferences`, `DataExportImport` in `src/components/profile/`
- Test: `src/components/lists/ListFilters.test.tsx`

**Interfaces:**
- Produces: nothing other tasks use.

- [ ] **Step 1: Write the failing test**

Apply to `src/components/lists/ListFilters.test.tsx`:

```diff
diff --git a/src/components/lists/ListFilters.test.tsx b/src/components/lists/ListFilters.test.tsx
--- a/src/components/lists/ListFilters.test.tsx
+++ b/src/components/lists/ListFilters.test.tsx
@@ -54,6 +54,20 @@ describe("ListFilters", () => {
     expect(screen.getByText("Newest first")).toBeInTheDocument();
   });
 
+  it("shrinks the sort control to its icon on phones, keeping its name", () => {
+    (useSearchParams as any).mockReturnValue(new URLSearchParams());
+
+    render(<ListFilters listType="mixed" />);
+
+    expect(
+      screen.getByRole("button", { name: "Oldest first" }),
+    ).toBeInTheDocument();
+    expect(screen.getByText("Oldest first")).toHaveClass(
+      "sr-only",
+      "sm:not-sr-only",
+    );
+  });
+
   it("updates sort order when button is clicked", async () => {
     const user = userEvent.setup();
     const searchParams = new URLSearchParams();
```

- [ ] **Step 2: Run it to see it fail**

Run: `pnpm vitest run src/components/lists/ListFilters.test.tsx`
Expected: FAIL, 1 of 5: `shrinks the sort control to its icon on phones, keeping its name`.

- [ ] **Step 3: Resize the sort control**

Apply to `src/components/lists/ListFilters.tsx`:

```diff
diff --git a/src/components/lists/ListFilters.tsx b/src/components/lists/ListFilters.tsx
--- a/src/components/lists/ListFilters.tsx
+++ b/src/components/lists/ListFilters.tsx
@@ -77,17 +77,16 @@ export function ListFilters({ listType }: ListFiltersProps) {
 
       <Button
         variant="ghost"
-        size="sm"
         onClick={toggleSortOrder}
-        className="flex items-center gap-2 text-gray-400 hover:text-white"
+        className="flex-none gap-2 px-3 text-gray-400 sm:px-4"
       >
-        <span>
+        <span className="sr-only sm:not-sr-only">
           {currentSortOrder === "ascending" ? "Oldest first" : "Newest first"}
         </span>
         {currentSortOrder === "ascending" ? (
-          <ArrowUp className="h-4 w-4" />
+          <ArrowUp aria-hidden="true" className="h-4 w-4" />
         ) : (
-          <ArrowDown className="h-4 w-4" />
+          <ArrowDown aria-hidden="true" className="h-4 w-4" />
         )}
       </Button>
     </div>
```

- [ ] **Step 4: Resize the other buttons**

`size="sm"` stays on each passkey's Delete, in `ProfileFinaleRows`, `EpisodeTracker`, `ListSelector`, `CastTab`, `CollaborationModal`, "Mark Next", the story's summary card and the public pages.

Apply to `src/app/(authenticated)/(shell)/dashboard/page.tsx`:

```diff
diff --git a/src/app/(authenticated)/(shell)/dashboard/page.tsx b/src/app/(authenticated)/(shell)/dashboard/page.tsx
--- a/src/app/(authenticated)/(shell)/dashboard/page.tsx
+++ b/src/app/(authenticated)/(shell)/dashboard/page.tsx
@@ -28,7 +28,7 @@ export default async function DashboardPage() {
         <section>
           <div className="flex items-center justify-between mb-6">
             <h2 className="text-2xl font-bold text-gray-100">Trending Today</h2>
-            <Button variant="outline" size="sm" asChild>
+            <Button variant="outline" asChild>
               <Link href="/search">View All</Link>
             </Button>
           </div>
```

Apply to `src/components/activity/ActivityFeed.tsx`:

```diff
diff --git a/src/components/activity/ActivityFeed.tsx b/src/components/activity/ActivityFeed.tsx
--- a/src/components/activity/ActivityFeed.tsx
+++ b/src/components/activity/ActivityFeed.tsx
@@ -82,7 +82,6 @@ export function ActivityFeed({ currentUsername }: ActivityFeedProps) {
           <h2 className="text-2xl font-bold text-gray-100">Activity</h2>
           <Button
             variant="outline"
-            size="sm"
             onClick={() => router.push("/activity")}
           >
             View All
@@ -107,7 +106,6 @@ export function ActivityFeed({ currentUsername }: ActivityFeedProps) {
           <h2 className="text-2xl font-bold text-gray-100">Activity</h2>
           <Button
             variant="outline"
-            size="sm"
             onClick={() => router.push("/activity")}
           >
             View All
@@ -128,7 +126,6 @@ export function ActivityFeed({ currentUsername }: ActivityFeedProps) {
         <h2 className="text-2xl font-bold text-gray-100">Activity</h2>
         <Button
           variant="outline"
-          size="sm"
           onClick={() => router.push("/activity")}
         >
           View All
@@ -167,12 +164,11 @@ export function ActivityFeed({ currentUsername }: ActivityFeedProps) {
             see activity here.
           </p>
           <div className="flex flex-col sm:flex-row gap-2 justify-center">
-            <Button asChild size="sm">
+            <Button asChild>
               <Link href="/search">Discover Content</Link>
             </Button>
             <Button
               variant="outline"
-              size="sm"
               onClick={() => setShowCreateModal(true)}
             >
               Create List
```

Apply to `src/components/profile/UsernameChanger.tsx`:

```diff
diff --git a/src/components/profile/UsernameChanger.tsx b/src/components/profile/UsernameChanger.tsx
--- a/src/components/profile/UsernameChanger.tsx
+++ b/src/components/profile/UsernameChanger.tsx
@@ -155,7 +155,6 @@ export function UsernameChanger({ user, onUserUpdate }: UsernameChangerProps) {
                     newUsername === user.username
                   }
                   loading={loading}
-                  size="sm"
                 >
                   <Check className="h-4 w-4 mr-2" />
                   Save
@@ -164,7 +163,6 @@ export function UsernameChanger({ user, onUserUpdate }: UsernameChangerProps) {
                   variant="outline"
                   onClick={handleCancel}
                   disabled={loading}
-                  size="sm"
                 >
                   <X className="h-4 w-4 mr-2" />
                   Cancel
@@ -181,7 +179,6 @@ export function UsernameChanger({ user, onUserUpdate }: UsernameChangerProps) {
               </p>
               <Button
                 variant="outline"
-                size="sm"
                 onClick={() => setIsEditing(true)}
               >
                 <Edit3 className="h-4 w-4 mr-2" />
```

Apply to `src/components/profile/TimezoneSelector.tsx`:

```diff
diff --git a/src/components/profile/TimezoneSelector.tsx b/src/components/profile/TimezoneSelector.tsx
--- a/src/components/profile/TimezoneSelector.tsx
+++ b/src/components/profile/TimezoneSelector.tsx
@@ -146,7 +146,6 @@ export function TimezoneSelector({ user, onUserUpdate }: Props) {
                   onClick={handleSave}
                   disabled={saving || timezone === user.timezone}
                   loading={saving}
-                  size="sm"
                 >
                   <Check className="h-4 w-4 mr-2" />
                   Save
@@ -155,7 +154,6 @@ export function TimezoneSelector({ user, onUserUpdate }: Props) {
                   variant="outline"
                   onClick={handleCancel}
                   disabled={saving}
-                  size="sm"
                 >
                   <X className="h-4 w-4 mr-2" />
                   Cancel
@@ -172,7 +170,6 @@ export function TimezoneSelector({ user, onUserUpdate }: Props) {
               </p>
               <Button
                 variant="outline"
-                size="sm"
                 onClick={() => setIsEditing(true)}
               >
                 <Edit3 className="h-4 w-4 mr-2" />
```

Apply to `src/components/profile/ProfilePictureManager.tsx`:

```diff
diff --git a/src/components/profile/ProfilePictureManager.tsx b/src/components/profile/ProfilePictureManager.tsx
--- a/src/components/profile/ProfilePictureManager.tsx
+++ b/src/components/profile/ProfilePictureManager.tsx
@@ -178,7 +178,6 @@ export function ProfilePictureManager({
                   onClick={handleSave}
                   disabled={!validateUrl(newUrl)}
                   loading={loading}
-                  size="sm"
                 >
                   <Check className="h-4 w-4 mr-2" />
                   Save
@@ -187,7 +186,6 @@ export function ProfilePictureManager({
                   variant="outline"
                   onClick={handleCancel}
                   disabled={loading}
-                  size="sm"
                 >
                   <X className="h-4 w-4 mr-2" />
                   Cancel
@@ -205,7 +203,6 @@ export function ProfilePictureManager({
               </p>
               <Button
                 variant="outline"
-                size="sm"
                 onClick={() => setIsEditing(true)}
               >
                 <Camera className="h-4 w-4 mr-2" />
```

Apply to `src/components/profile/PasskeyDevicesViewer.tsx`:

```diff
diff --git a/src/components/profile/PasskeyDevicesViewer.tsx b/src/components/profile/PasskeyDevicesViewer.tsx
--- a/src/components/profile/PasskeyDevicesViewer.tsx
+++ b/src/components/profile/PasskeyDevicesViewer.tsx
@@ -167,7 +167,6 @@ export function PasskeyDevicesViewer() {
           <div className="flex gap-2">
             <Button
               variant="outline"
-              size="sm"
               onClick={() => refetch()}
               disabled={isLoading}
             >
@@ -176,7 +175,6 @@ export function PasskeyDevicesViewer() {
             </Button>
             <Button
               variant="default"
-              size="sm"
               onClick={startClaim}
               disabled={isInitiating}
             >
@@ -271,7 +269,6 @@ export function PasskeyDevicesViewer() {
                 </div>
                 <Button
                   variant="outline"
-                  size="sm"
                   onClick={async () => {
                     try {
                       await navigator.clipboard.writeText(claimInfo.magicLink);
@@ -318,7 +315,6 @@ export function PasskeyDevicesViewer() {
 
               <Button
                 variant="outline"
-                size="sm"
                 onClick={async () => {
                   try {
                     await api(devicesApi.cancelClaim, {
```

Apply to `src/components/profile/StreamingPreferences.tsx`:

```diff
diff --git a/src/components/profile/StreamingPreferences.tsx b/src/components/profile/StreamingPreferences.tsx
--- a/src/components/profile/StreamingPreferences.tsx
+++ b/src/components/profile/StreamingPreferences.tsx
@@ -292,7 +292,6 @@ export function StreamingPreferences() {
                 <div className="flex items-center gap-2">
                   <Button
                     variant="outline"
-                    size="sm"
                     onClick={() => setCurrentPage(currentPage - 1)}
                     disabled={currentPage === 1}
                     className="flex items-center gap-1"
@@ -305,7 +304,6 @@ export function StreamingPreferences() {
                   </span>
                   <Button
                     variant="outline"
-                    size="sm"
                     onClick={() => setCurrentPage(currentPage + 1)}
                     disabled={currentPage === totalPages}
                     className="flex items-center gap-1"
@@ -332,7 +330,6 @@ export function StreamingPreferences() {
           {streamingError && (
             <Button
               variant="outline"
-              size="sm"
               onClick={() => {
                 setError("");
                 refreshStreamingPreferences();
```

Apply to `src/components/profile/DataExportImport.tsx`:

```diff
diff --git a/src/components/profile/DataExportImport.tsx b/src/components/profile/DataExportImport.tsx
--- a/src/components/profile/DataExportImport.tsx
+++ b/src/components/profile/DataExportImport.tsx
@@ -180,7 +180,6 @@ export function DataExportImport() {
                   onClick={() => handleExport("json")}
                   disabled={exportLoading}
                   loading={exportLoading}
-                  size="sm"
                 >
                   <Database className="h-4 w-4 mr-2" />
                   Export as JSON
@@ -190,7 +189,6 @@ export function DataExportImport() {
                   onClick={() => handleExport("csv")}
                   disabled={exportLoading}
                   loading={exportLoading}
-                  size="sm"
                 >
                   <FileText className="h-4 w-4 mr-2" />
                   Export as ZIP (CSV files)
@@ -246,7 +244,6 @@ export function DataExportImport() {
                     <Button
                       onClick={handleImport}
                       disabled={importStatus === "uploading"}
-                      size="sm"
                     >
                       {importStatus === "uploading" ? (
                         <LoadingSpinner size="sm" className="mr-2" />
@@ -325,7 +322,12 @@ export function DataExportImport() {
                   )}
                 </div>
               </div>
-              <Button variant="ghost" size="sm" onClick={clearImportResult}>
+              <Button
+                variant="ghost"
+                size="icon"
+                aria-label="Dismiss"
+                onClick={clearImportResult}
+              >
                 <X className="h-4 w-4" />
               </Button>
             </div>
```

Apply to `src/components/series-finale/SeriesFinaleNotices.tsx`:

```diff
diff --git a/src/components/series-finale/SeriesFinaleNotices.tsx b/src/components/series-finale/SeriesFinaleNotices.tsx
--- a/src/components/series-finale/SeriesFinaleNotices.tsx
+++ b/src/components/series-finale/SeriesFinaleNotices.tsx
@@ -21,7 +21,7 @@ export function UnavailableNotice({ period }: { period: string }) {
         Either that year is not over yet where you are, or you had not logged
         anything by then. Nothing to recap either way.
       </p>
-      <Button variant="outline" size="sm" className="mt-6" asChild>
+      <Button variant="outline" className="mt-6" asChild>
         <Link href={PROFILE_DATA_TAB}>Back to your profile</Link>
       </Button>
     </Card>
@@ -38,7 +38,7 @@ export function LoadFailedNotice({ onRetry }: { onRetry: () => void }) {
       <p className="text-sm text-gray-400">
         That recap could not be loaded. Try again in a moment.
       </p>
-      <Button variant="outline" size="sm" className="mt-6" onClick={onRetry}>
+      <Button variant="outline" className="mt-6" onClick={onRetry}>
         Retry
       </Button>
     </Card>
```

- [ ] **Step 5: Run the tests, types and lint**

Run: `pnpm vitest run src/components/lists src/components/profile src/components/activity src/components/series-finale "src/app/(authenticated)"`
Expected: PASS, including all 5 in `ListFilters.test.tsx`.

Run: `pnpm typecheck && pnpm lint:ci`
Expected: no errors, no warnings.

- [ ] **Step 6: Commit**

```bash
git add src
git commit -m "style: make secondary buttons as tall as primary ones" -m "Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"
```


---

### Task 10: Documentation

**Depends on:** Task 7. It touches no file that Tasks 8 and 9 touch

**Files:**
- Modify: seven help pages, two architecture pages, and `.design-sync`
- Create: `.design-sync/previews/PageHeading.tsx`, `.design-sync/previews/PosterGrid.tsx`, `.design-sync/docs/PageHeading.md`

**Interfaces:**
- Consumes: the props from Tasks 2, 5 and 7, and the "Data" tab name from Task 8.

- [ ] **Step 1: Update the help pages**

Apply to `content/help/getting-started/what-is-watchthis.md`:

```diff
diff --git a/content/help/getting-started/what-is-watchthis.md b/content/help/getting-started/what-is-watchthis.md
--- a/content/help/getting-started/what-is-watchthis.md
+++ b/content/help/getting-started/what-is-watchthis.md
@@ -9,6 +9,8 @@ WatchThis helps you find what to watch, organize it into lists, and keep your pr
 
 ## What You Can Do
 
+**Home**, **Lists** and **Discover** are always in the navigation: at the top of the page, or along the bottom on a phone. Your picture, at the top right, opens your profile.
+
 ### Discover movies and TV shows
 
 - Browse **Trending Today** or search by title.
```

Apply to `content/help/discover/find-movies-and-tv-shows.md`:

```diff
diff --git a/content/help/discover/find-movies-and-tv-shows.md b/content/help/discover/find-movies-and-tv-shows.md
--- a/content/help/discover/find-movies-and-tv-shows.md
+++ b/content/help/discover/find-movies-and-tv-shows.md
@@ -11,8 +11,8 @@ Use **Discover** to find movies and TV shows, then open any title to add it to a
 
 You can reach Discover from:
 
-- The dashboard (**Discover**)
-- A list page (**Add Content**)
+- **Discover** in the navigation, at the top of the page or along the bottom on a phone
+- A list page (**Add Content**, or **Add** on a phone)
 
 ## Search by Title
 
```

Apply to `content/help/discover/browse-by-genre-and-filters.md`:

```diff
diff --git a/content/help/discover/browse-by-genre-and-filters.md b/content/help/discover/browse-by-genre-and-filters.md
--- a/content/help/discover/browse-by-genre-and-filters.md
+++ b/content/help/discover/browse-by-genre-and-filters.md
@@ -9,7 +9,7 @@ Filters help you narrow down what you see in **Discover** when you’re browsing
 
 ## Open Filters
 
-1. Go to **Discover** (`/search`).
+1. Select **Discover** in the navigation.
 2. Click **Filters** to open the filter panel.
 
 ![Filters Panel](/help/discover/discover-filters.png)
```

Apply to `content/help/lists/create-and-manage-lists.md`:

```diff
diff --git a/content/help/lists/create-and-manage-lists.md b/content/help/lists/create-and-manage-lists.md
--- a/content/help/lists/create-and-manage-lists.md
+++ b/content/help/lists/create-and-manage-lists.md
@@ -9,7 +9,7 @@ Lists are how you organize movies and TV shows in WatchThis. You can keep lists
 
 ## Create a List
 
-1. Go to **My Lists** (`/lists`).
+1. Select **Lists** in the navigation.
 2. Click **Create List**.
 3. Fill out the list settings:
    - **List Name** (required)
```

Apply to `content/help/lists/archive-and-restore-lists.md`:

```diff
diff --git a/content/help/lists/archive-and-restore-lists.md b/content/help/lists/archive-and-restore-lists.md
--- a/content/help/lists/archive-and-restore-lists.md
+++ b/content/help/lists/archive-and-restore-lists.md
@@ -21,8 +21,8 @@ When a list is archived:
 
 ## View Archived Lists
 
-1. Go to **My Lists** (`/lists`).
-2. Click **Archive** to open **Archived Lists**.
+1. Select **Lists** in the navigation.
+2. Click **Archive** (a box icon on a phone) to open **Archived Lists**.
 
 ## Restore an Archived List
 
```

Apply to `content/help/series-finale/find-past-years.md`:

```diff
diff --git a/content/help/series-finale/find-past-years.md b/content/help/series-finale/find-past-years.md
--- a/content/help/series-finale/find-past-years.md
+++ b/content/help/series-finale/find-past-years.md
@@ -10,7 +10,7 @@ Every Series Finale you've had is kept in your profile, so you can go back to an
 ## Open a Past Year
 
 1. Go to your **Profile**.
-2. Open the **Data Management** tab.
+2. Open the **Data Management** tab (**Data** on a phone).
 3. In the **Series Finale** section, select **Open** next to the year you want.
 
 ![The Series Finale archive in your profile, listing 2025, 2024 and 2023](/help/series-finale/profile-archive.webp)
```

Apply to `content/help/series-finale/friends-in-your-series-finale.md`:

```diff
diff --git a/content/help/series-finale/friends-in-your-series-finale.md b/content/help/series-finale/friends-in-your-series-finale.md
--- a/content/help/series-finale/friends-in-your-series-finale.md
+++ b/content/help/series-finale/friends-in-your-series-finale.md
@@ -61,7 +61,7 @@ It **never** shows your hours, the rest of your history, or anything about you o
 You're included in crew comparisons by default, because the people you share lists with can already see your activity on those lists. To leave everyone else's Series Finale:
 
 1. Go to your **Profile**.
-2. Open the **Data Management** tab.
+2. Open the **Data Management** tab (**Data** on a phone).
 3. In the **Series Finale** section, turn off **Include me in crew comparisons**.
 
 ![The Series Finale section of your profile, with the crew comparison switch](/help/series-finale/profile-archive.webp)
```

- [ ] **Step 2: Update the architecture pages**

Apply to `docs/architecture/routing-and-rendering.md`:

```diff
diff --git a/docs/architecture/routing-and-rendering.md b/docs/architecture/routing-and-rendering.md
--- a/docs/architecture/routing-and-rendering.md
+++ b/docs/architecture/routing-and-rendering.md
@@ -6,8 +6,9 @@ WatchThis uses the Next.js App Router with route groups to separate public and a
 
 - **Public**: `src/app/(public)` contains public routes and layout.
 - **Authenticated**: `src/app/(authenticated)` contains protected pages, each guarded by `requireUser`.
+- **Shell**: `src/app/(authenticated)/(shell)` contains the pages with the app's navigation. The Series Finale story is full screen, so it sits outside.
 
-Route-group directory names (like `(authenticated)`) are not part of the URL path; they are only for organization. For example, `src/app/(authenticated)/dashboard/page.tsx` routes to `/dashboard`.
+Route-group directory names (like `(authenticated)`) are not part of the URL path; they are only for organization. For example, `src/app/(authenticated)/(shell)/dashboard/page.tsx` routes to `/dashboard`.
 
 ## Server Components First
 
@@ -25,9 +26,13 @@ There are two distinct enforcement layers:
 - **API protection** is enforced on the server by `authedRoute`, which authenticates through `withAuth` before validating any input.
 - **Page protection** is enforced during each authenticated page's server render by `requireUser(pathname)`, which redirects to `/auth?redirect=<path>`. If the session expires while a page is open, `AuthProvider` refreshes the route so the same check runs.
 
+The shell layout reads the same session to draw the navigation, but it never redirects: guarding stays with the page, and a page readable without an account would get the signed-out bar. Both read the session through `getSessionUser`, which is wrapped in React's `cache`, so one render does one lookup.
+
 Relevant code:
 
 - Page guard: [requireUser.ts](../../src/app/%28authenticated%29/requireUser.ts)
+- Shell layout: [layout.tsx](../../src/app/%28authenticated%29/%28shell%29/layout.tsx) and [AppShell.tsx](../../src/components/shell/AppShell.tsx)
+- Session lookup: [session-user.ts](../../src/lib/auth/session-user.ts)
 - API wrappers: [route.ts](../../src/lib/api/route.ts) and [api-middleware.ts](../../src/lib/auth/api-middleware.ts)
 
 ## Rendering Model (Mental Model)
```

Apply to `docs/architecture/state-and-data-flow.md`:

```diff
diff --git a/docs/architecture/state-and-data-flow.md b/docs/architecture/state-and-data-flow.md
--- a/docs/architecture/state-and-data-flow.md
+++ b/docs/architecture/state-and-data-flow.md
@@ -103,7 +103,7 @@ If a session expires while a page is open, `AuthProvider` refreshes the route on
 
 Server pages also use the resolved user to prefetch initial data during the server render:
 
-- Example: [lists/page.tsx](../../src/app/%28authenticated%29/lists/page.tsx)
+- Example: [lists/page.tsx](../../src/app/%28authenticated%29/%28shell%29/lists/page.tsx)
 
 ### Session Read Path
 
```

- [ ] **Step 3: Update the design system sources**

`AppShell` needs the Next router, so it cannot be in the bundle. `conventions.md` describes the navigation instead. Publishing the design system stays a separate, manual step.

Apply to `.design-sync/entry.tsx`:

```diff
diff --git a/.design-sync/entry.tsx b/.design-sync/entry.tsx
--- a/.design-sync/entry.tsx
+++ b/.design-sync/entry.tsx
@@ -5,7 +5,8 @@
 // Design: the ui/ primitives plus the domain components that render standalone.
 //
 // Deliberately excluded: async Server Components (TrendingStrip, ListItems,
-// ListRecommendations) and anything requiring the Next router or live data.
+// ListRecommendations) and anything requiring the Next router or live data
+// (AppShell; conventions.md describes the navigation instead).
 // ReactQueryProvider is exported for cfg.provider, not as a card.
 
 import "./process-shim";
@@ -13,12 +14,14 @@ import "./process-shim";
 export * from "../src/components/activity/ActivityEntry";
 export * from "../src/components/content/ContentCard";
 export * from "../src/components/content/ContentCardSkeleton";
+export * from "../src/components/content/PosterGrid";
 export * from "../src/components/content/StatusBadge";
 export * from "../src/components/content/StatusSegmentedSelector";
 export * from "../src/components/help/Markdown";
 export * from "../src/components/landing/LandingSpotlightClient";
 export * from "../src/components/lists/ListCard";
 export * from "../src/components/search/SearchInput";
+export * from "../src/components/shell/PageHeading";
 export * from "../src/components/ui/Badge";
 export * from "../src/components/ui/Button";
 export * from "../src/components/ui/Card";
```

Apply to `.design-sync/config.json`:

```diff
diff --git a/.design-sync/config.json b/.design-sync/config.json
--- a/.design-sync/config.json
+++ b/.design-sync/config.json
@@ -26,6 +26,8 @@
     "LoadingSpinner": "src/components/ui/LoadingSpinner.tsx",
     "Modal": "src/components/ui/Modal.tsx",
     "PageHeader": "src/components/ui/PageHeader.tsx",
+    "PageHeading": "src/components/shell/PageHeading.tsx",
+    "PosterGrid": "src/components/content/PosterGrid.tsx",
     "ProfileImage": "src/components/ui/ProfileImage.tsx",
     "QRCode": "src/components/ui/QRCode.tsx",
     "Switch": "src/components/ui/Switch.tsx",
@@ -62,6 +64,7 @@
     "CardContent": ".design-sync/docs/CardContent.md",
     "CardFooter": ".design-sync/docs/CardFooter.md",
     "PageHeader": ".design-sync/docs/PageHeader.md",
+    "PageHeading": ".design-sync/docs/PageHeading.md",
     "Modal": ".design-sync/docs/Modal.md",
     "Dropdown": ".design-sync/docs/Dropdown.md",
     "BrandLogo": ".design-sync/docs/BrandLogo.md",
@@ -81,6 +84,12 @@
     "PageHeader": {
       "cardMode": "column"
     },
+    "PageHeading": {
+      "cardMode": "column"
+    },
+    "PosterGrid": {
+      "cardMode": "column"
+    },
     "ProfileImage": {
       "cardMode": "column"
     },
```

Apply to `.design-sync/conventions.md`:

```diff
diff --git a/.design-sync/conventions.md b/.design-sync/conventions.md
--- a/.design-sync/conventions.md
+++ b/.design-sync/conventions.md
@@ -52,12 +52,34 @@ nothing, so stay inside the palette above.
 Use `Card` (+ `CardHeader`/`CardTitle`/`CardDescription`/`CardContent`/`CardFooter`)
 for any panel, `Button` for any action, `Badge` for any chip, `Input`/`Textarea`/
 `Switch`/`Dropdown` for any form control, `Modal` for any dialog, and
-`PageHeader` for the top bar. Domain screens compose `ContentCard`,
-`ContentCardSkeleton`, `StatusBadge`, `StatusSegmentedSelector`, `ListCard`,
-`ActivityEntry`, `SearchInput` and `Markdown`. Use utilities for **layout glue
+`PageHeading` for a page's title and actions. `PageHeader` belongs to the Help
+Center only. Domain screens compose `ContentCard` inside `PosterGrid`,
+`StatusBadge`, `StatusSegmentedSelector`, `ListCard`, `ActivityEntry`,
+`SearchInput` and `Markdown`. Use utilities for **layout glue
 between** components, not to re-style them — variants already cover the looks
 (`Button` alone has 8 variants × 7 sizes; `Badge` has 15).
 
+### Navigation
+
+Every signed-in page has the same shell, which is not in this bundle because it
+needs the router. Draw it as:
+
+- A sticky 64px bar, `border-b border-gray-800 bg-gray-900/50 backdrop-blur-sm`:
+  the wordmark on the left, the user's picture in a secondary `Button` on the
+  right.
+- From 768px, Home, Lists and Discover centred in the bar, icon beside label.
+  Below that they are a fixed 68px bar along the bottom, icon above label.
+- The selected item is `bg-red-500/20 border-red-500/30 text-red-400`.
+
+Under it, a `PageHeading` in the page's `max-w-7xl` container. Its back button is
+only for pages that are not in the navigation.
+
+### Buttons and cards
+
+Secondary buttons are the same 40px height as primary ones. `size="sm"` is for
+controls repeated inside rows. Cards of titles and lists are artwork with text
+under it: no box, border or padding.
+
 ### Brand
 
 Dark only — there is no light theme, and nothing should assume one.
@@ -72,8 +94,7 @@ never as an inline logo.
 Both marks carry the brand gradient and are built for dark ground — place them
 on `bg-gray-950`/`bg-gray-900`, never on light, never recoloured or stretched.
 Clear space of half the mark's height on all sides; minimum height 24px for the
-wordmark, 16px for the icon. `PageHeader` renders the wordmark automatically
-when you omit `title`.
+wordmark, 16px for the icon.
 
 `<BrandLogo mark="tmdb" />` and `mark="justwatch"` are other companies' marks,
 shipped because attribution is a condition of using their data — show them
```

Apply to `.design-sync/NOTES.md`:

```diff
diff --git a/.design-sync/NOTES.md b/.design-sync/NOTES.md
--- a/.design-sync/NOTES.md
+++ b/.design-sync/NOTES.md
@@ -76,9 +76,8 @@ where something is not lifted from the repo.
 - `BrandLogo` is a real, usable component, carrying five marks (`brand/logo-data.ts`):
   the `wordmark` lockup, the standalone `icon` glyph, the shipped `appIcon`
   artwork, and the `tmdb`/`justwatch` attribution marks — all as data URIs.
-  This also fixes a live gap: `PageHeader` with no `title` renders
-  `<Image src="/logo-master.svg">`, which 404s in every generated design because
-  rendered designs get only the bundle and the styles.css closure.
+  Designs need it because `/logo-master.svg` 404s there: they get only the bundle
+  and the styles.css closure.
 - **`logo-data.ts` and `mark.svg` are generated** — run
   `node .design-sync/brand/regenerate.mjs` (see `brand/README.md`) after any
   change to `public/*.svg` or `src/app/icon1.png`. Never hand-edit them.
```

Apply to `.design-sync/brand/BrandTypography.tsx`:

```diff
diff --git a/.design-sync/brand/BrandTypography.tsx b/.design-sync/brand/BrandTypography.tsx
--- a/.design-sync/brand/BrandTypography.tsx
+++ b/.design-sync/brand/BrandTypography.tsx
@@ -1,7 +1,7 @@
 const SCALE = [
   ["text-3xl", "font-bold", "Page title", "1.875rem / 30px"],
   ["text-2xl", "font-semibold", "Modal + section heading", "1.5rem / 24px"],
-  ["text-xl", "font-bold", "Card heading, PageHeader title", "1.25rem / 20px"],
+  ["text-xl", "font-bold", "Card heading", "1.25rem / 20px"],
   ["text-lg", "font-semibold", "Sub-heading, large button", "1.125rem / 18px"],
   ["text-base", "font-normal", "Input text, long-form body", "1rem / 16px"],
   ["text-sm", "font-medium", "Default UI text — the workhorse", "0.875rem / 14px"],
```

Apply to `.design-sync/brand/logo-data.ts`:

```diff
diff --git a/.design-sync/brand/logo-data.ts b/.design-sync/brand/logo-data.ts
--- a/.design-sync/brand/logo-data.ts
+++ b/.design-sync/brand/logo-data.ts
@@ -3,7 +3,7 @@
 // Brand marks, inlined as data URIs straight from the repo's own assets so
 // designs can actually place them. Rendered designs receive only the bundle
 // and the styles.css import closure -- a <img src="/logo-master.svg"> would
-// 404 there, which is exactly why PageHeader's default logo was broken.
+// 404 there.
 //
 // `ICON` is the standalone glyph, extracted from logo-master.svg's `layer1`
 // group and tight-cropped to its painted pixels. It is the same mark the
```

Apply to `.design-sync/brand/regenerate.mjs`:

```diff
diff --git a/.design-sync/brand/regenerate.mjs b/.design-sync/brand/regenerate.mjs
--- a/.design-sync/brand/regenerate.mjs
+++ b/.design-sync/brand/regenerate.mjs
@@ -105,7 +105,7 @@ const head = `// GENERATED by .design-sync/brand/regenerate.mjs — do not hand-
 // Brand marks, inlined as data URIs straight from the repo's own assets so
 // designs can actually place them. Rendered designs receive only the bundle
 // and the styles.css import closure -- a <img src="/logo-master.svg"> would
-// 404 there, which is exactly why PageHeader's default logo was broken.
+// 404 there.
 //
 // \`ICON\` is the standalone glyph, extracted from logo-master.svg's \`layer1\`
 // group and tight-cropped to its painted pixels. It is the same mark the
```

Create `.design-sync/docs/PageHeading.md`:

```markdown
---
category: Layout
---
```

Apply to `.design-sync/previews/ContentCard.tsx`:

```diff
diff --git a/.design-sync/previews/ContentCard.tsx b/.design-sync/previews/ContentCard.tsx
--- a/.design-sync/previews/ContentCard.tsx
+++ b/.design-sync/previews/ContentCard.tsx
@@ -1,4 +1,4 @@
-import { ContentCard } from "watch-this";
+import { ContentCard, PosterGrid } from "watch-this";
 
 const base = {
   backdropPath: null,
@@ -53,7 +53,7 @@ export function WithWatchStatus() {
 
 export function Grid() {
   return (
-    <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
+    <PosterGrid>
       <ContentCard content={dune} />
       <ContentCard content={severance} showWatchStatus />
       <ContentCard
@@ -71,6 +71,6 @@ export function Grid() {
         }}
         showWatchStatus
       />
-    </div>
+    </PosterGrid>
   );
 }
```

Replace the contents of `.design-sync/previews/PageHeader.tsx`:

```tsx
import { PageHeader } from "watch-this";

export function Default() {
  return (
    <PageHeader
      title="Help Center"
      backLinkHref="/"
      backLinkLabel="Back to home"
    />
  );
}
```

Create `.design-sync/previews/PageHeading.tsx`:

```tsx
import { Button, PageHeading } from "watch-this";

export function WithActions() {
  return (
    <PageHeading
      title="My Lists"
      actions={
        <>
          <Button variant="outline">Archive</Button>
          <Button>Create List</Button>
        </>
      }
    />
  );
}

export function InsideAList() {
  return (
    <PageHeading
      title="Weekend Watchlist"
      back={{ href: "/lists", label: "Back to My Lists" }}
      meta={<p className="text-sm text-gray-400">Private · 12 items</p>}
      description="Things we actually intend to finish."
      stackActions
      actions={
        <>
          <Button variant="outline">Share</Button>
          <Button variant="outline">Settings</Button>
          <Button>Add Content</Button>
        </>
      }
    />
  );
}
```

Create `.design-sync/previews/PosterGrid.tsx`:

```tsx
import { PosterGrid } from "watch-this";

export function Loading() {
  return <PosterGrid skeletonCount={6} />;
}
```

- [ ] **Step 4: Check it**

Run: `pnpm vitest run src/lib/help`
Expected: PASS, 4 tests.

Run: `pnpm exec tsc -p .design-sync/tsconfig.types.json --noEmit && pnpm lint:ci`
Expected: no errors, no warnings.

- [ ] **Step 5: Commit**

```bash
git add content docs .design-sync
git commit -m "docs: describe the new navigation, headings and cards" -m "Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"
```


---

### Task 11: Check the whole thing

**Depends on:** every other task, merged onto `homepage-for-you-release-calendar`

**Files:**
- Modify: `public/help/series-finale/recap-top.webp`, `recap-phone.webp`, `no-series-finale.webp`

**Interfaces:**
- Consumes: the finished app.

- [ ] **Step 1: Run every gate**

Run these at the same time:

```bash
pnpm typecheck
pnpm lint:ci
pnpm test:coverage
DATABASE_URL=postgres://x:x@localhost:1/x pnpm build
```

Expected: all pass. They are what CI runs.

- [ ] **Step 2: Run the end-to-end suite**

It needs port 3100 free, and network access and a key for TMDB. The key comes from `TMDB_API_KEY`, or from the one line in the worktree's `.env.local`; without either, ask Ben. It resets only the throwaway database, `watchthis-e2e-pg`.

Run: `pnpm e2e:all`
Expected: exits 0 after 5-10 minutes, secret scan included.

If a spec fails to find a control, first check whether it moved out of the header in Task 7, and fix the locator, not the check.

- [ ] **Step 3: Check that the user is looked up once per render**

Leave the database up. In `src/lib/auth/session-user.ts`, temporarily add `console.count("session lookup");` as the first line inside the `cache` callback. Then:

```bash
pnpm e2e:build
pnpm e2e:start
```

Load `/lists/<id>` signed in as e2e_ava (`e2e/series-finale/support/auth.ts`, `storageStatePath`). The layout, the page, the items and the recommendations all ask for the user.
Expected: the count goes up by one for a full page load.

Remove the line. Run: `git diff --exit-code src`
Expected: no output.

- [ ] **Step 4: Look at every page**

Rebuild without the counter and start the app again. Look at 390, 820 and 1280px, signed in as e2e_ava, against the mockups (https://claude.ai/artifact/Kq8E3ysmGedrMMMKrJxYiY, "Cards" and "Lists and other pages"):

- Home, My Lists, Archived Lists, a list, Discover (browsing, searching, filters open), Activity, My Profile (all four sections), the recap.
- The Series Finale story has no navigation.
- The last row of each page clears the tab bar.
- Opening a card: the poster grows into the dialog, and shrinks back on close, without a flash or a jump. The dialog covers both bars.
- Tab through a list: the focus ring is visible on the nav, the cards and the heading.
- Lists with zero, one, three, and four or more posters.

Fix what is wrong, with a test where one can catch it.

- [ ] **Step 5: Retake the three help screenshots**

The app must still be running from Step 4. Save this as `e2e/series-finale/help-shots.tmp.ts`:

```ts
import { chromium } from "@playwright/test";

import { E2E_BASE_URL } from "./env/test-env";
import { storageStatePath } from "./support/auth";

const OUT = "e2e/series-finale/artifacts";

async function main() {
  const browser = await chromium.launch();
  const open = async (width: number, height: number, path: string) => {
    const context = await browser.newContext({
      baseURL: E2E_BASE_URL,
      storageState: storageStatePath("e2e_ava"),
      viewport: { width, height },
      deviceScaleFactor: 2,
    });
    const page = await context.newPage();
    await page.goto(path, { waitUntil: "networkidle" });
    // The guide's cast has plain names.
    await page.evaluate(() => {
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      while (walker.nextNode()) {
        const node = walker.currentNode;
        node.nodeValue = (node.nodeValue ?? "").replace(/e2e_/gi, "");
      }
    });
    return page;
  };

  const desktop = await open(1440, 616, "/series-finale/2025");
  await desktop.screenshot({ path: `${OUT}/recap-top.png` });

  const phone = await open(390, 844, "/series-finale/2025");
  await phone.screenshot({ path: `${OUT}/recap-phone.png` });

  const none = await open(1440, 900, "/series-finale/2020");
  await none
    .getByRole("heading", { name: "No Series Finale for 2020" })
    .locator("xpath=..")
    .screenshot({ path: `${OUT}/no-series-finale.png` });

  await browser.close();
}

void main();
```

Then:

```bash
pnpm exec tsx e2e/series-finale/help-shots.tmp.ts
cd e2e/series-finale/artifacts
magick recap-top.png -resize 1600x -quality 82 ../../../public/help/series-finale/recap-top.webp
magick recap-phone.png -resize 340x -quality 82 ../../../public/help/series-finale/recap-phone.webp
magick no-series-finale.png -resize 540x -quality 82 ../../../public/help/series-finale/no-series-finale.webp
cd -
rm e2e/series-finale/help-shots.tmp.ts
```

Look at each file. Expected: the new bar and heading, no "e2e_" anywhere, and about the same size as before (1600, 340 and 540px wide). The seed marks ava's 2025 story as gone through, so the phone opens on the recap. The old `no-series-finale.webp` said 2025; change the year in the text the same way if it reads better in the guide.

Stop the app you started.

- [ ] **Step 6: Commit and push**

```bash
git add public/help/series-finale
git commit -m "docs: retake the recap screenshots with the new heading" -m "Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"
git push -u origin homepage-for-you-release-calendar
```

The push is a backup. Opening the PR is Ben's decision.

- [ ] **Step 7: Hand over**

Tell Ben what needs a real device: the iPhone home-screen install, for the space under the tab bar and typing in Discover's search box with the keyboard open.

Once the PR is merged, tell the list-sharing thread that `AppShell` (`selected`), `TopBar`, `PageHeading`, `ContentCard` (`readOnly`) and `getSessionUser` are ready, as promised.
