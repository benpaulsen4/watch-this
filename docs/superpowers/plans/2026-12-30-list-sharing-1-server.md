# List Sharing 1: Server Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Everything list sharing needs on the server: one place that decides access, invite links, leaving a list, and safe sign-in redirects.

**Architecture:** `src/lib/lists/access.ts` answers what a person may do with a list. `src/lib/lists/invites.ts` holds the invite rules, with thin `authedRoute` handlers over it, following the typed contracts already in the repo. Joining runs in one transaction that locks the invite row.

**Tech Stack:** Next.js 16 App Router, TypeScript, Drizzle ORM on Postgres, Zod 4, Vitest, pnpm.

**Spec:** `docs/superpowers/specs/2026-12-30-list-sharing-design.md` (sections 1 to 3, and "Redirect safety" in section 6)

## Where this fits

This is plan 1 of 4. The shared UI foundation (#70) has merged, and this plan is rebased onto it. The other three, which build the screens, are written next:

2. Public list view (sections 2 and 7, including the reduced data for non-members in `getList`)
3. Invite page and auth page (sections 5 and 6, and the analytics redaction in section 3)
4. Share dialog (section 4, and the help articles in section 9)

That makes four PRs instead of the three in section 10 of the spec, because the
server work moves into its own. They merge together from the bottom.

## Global Constraints

- Every `/api/lists/*` route keeps requiring a session.
- An invite link allows 1 to 25 people and lasts exactly 7 days.
- Unknown, revoked, expired, full and already-used links give the same answer: 404, code `invalid`, "This invite no longer works".
- A private list and a missing list must look the same to anyone who is not a member.
- Stored permission values stay `collaborator` and `viewer`.
- Contract files never import `zod`, `db`, services or `next/server` at runtime. Schemas are imported with `import type`.
- A failed activity write never fails the action.
- Comments explain why, briefly, and must not go stale.
- Run commands from the root of your own worktree. Never use bare `git stash`.

All code below comes from a prototype built on 2026-12-30 and replayed on top of `b0e2ce7`: 2,042 tests, typecheck and lint passed there, and the check in Task 7 passed against a real Postgres 17. A production build was not run. The invite tests were tightened after the review of Task 1, so they check each query's conditions and not only its result. If something fails, the tree has probably moved on, so investigate instead of weakening a test or a type.

## Order and parallel work

Run at most three agents at once, each in its own worktree. Tasks in the same wave share no files, and each wave 1 task was checked on its own.

| Wave | Track A | Track B | Track C |
| --- | --- | --- | --- |
| 1 | Task 1: access | Task 2: safe redirects | Task 3: tables |
| 2 (needs tasks 1 and 3) | Task 4: leaving a list | – | Task 5, then 6: invites |
| 3 (needs everything) | Task 7: docs and final checks | – | – |

At the end of each wave, bring its commits onto the feature branch with `git cherry-pick`, in task order, and run `pnpm typecheck && pnpm test` before starting the next. Start each wave 2 worktree from that branch.

## File structure

| File | Responsibility |
| --- | --- |
| `src/lib/lists/access.ts` (new) | What a person may do with a list |
| `src/lib/lists/invites.ts` (new) | Create, list, revoke, preview and accept invite links |
| `src/lib/lists/service.ts` | Uses access; signed-out reads; leaving |
| `src/lib/lists/{contract,schemas,types}.ts` | The four invite endpoints |
| `src/lib/tmdb/cache-utils.ts` | Content without a user's watch status |
| `src/lib/auth/safe-redirect.ts` (new) | Where to send someone after sign-in |
| `src/lib/db/schema.ts`, `drizzle/0014_list_invites.sql` | The two invite tables |
| `src/app/api/lists/[id]/invites/**`, `src/app/api/invites/[token]/accept` (new) | Routes |
| `src/components/activity/ActivityEntry.tsx` | "joined" and "left" wording |

---

### Task 1: One place that decides access

**Files:**
- Create: `src/lib/lists/access.ts`, `src/lib/lists/access.test.ts`
- Modify: `src/lib/lists/service.ts`, `src/lib/lists/contract.ts`, `src/lib/tmdb/cache-utils.ts`, `docs/domain/lists.md`
- Test: `src/lib/lists/service.test.ts`, `src/lib/tmdb/cache-utils.test.ts`, `src/app/api/lists/[id]/collaborators/route.test.ts`

**Interfaces:**
- Consumes: nothing from other tasks.
- Produces:
  - `type ListAccess = "owner" | "collaborator" | "viewer" | "visitor" | "anonymous"`
  - `getListAccess(userId: string | null, listId: string): Promise<ListAccess | null>`
  - `isListMember(access: ListAccess | null): boolean`
  - `getListItems` and `getAllCachedContent` accept a null user.
  - `listListCollaborators` returns `ListCollaboratorsResponse | "notFound"`; `forbidden` is gone.

`getList` is left alone. The page that uses it has to change at the same time, so it belongs to plan 2.

- [ ] **Step 1: Write the failing tests**

Create `src/lib/lists/access.test.ts`:

```ts
import { beforeEach, describe, expect, it, vi } from "vitest";

const { results } = vi.hoisted(() => ({ results: [] as unknown[][] }));

vi.mock("../db", () => {
  const chain = {
    from: () => chain,
    where: () => chain,
    limit: async () => results.shift() ?? [],
  };
  return {
    db: { select: () => chain },
    lists: {},
    listCollaborators: {},
    PermissionLevel: { COLLABORATOR: "collaborator", VIEWER: "viewer" },
  };
});

import { getListAccess, isListMember, type ListAccess } from "./access";

const privateList = { ownerId: "owner", isPublic: false };
const publicList = { ownerId: "owner", isPublic: true };

describe("getListAccess", () => {
  beforeEach(() => {
    results.length = 0;
  });

  it.each<[string, string | null, object[], object[], ListAccess | null]>([
    ["the owner", "owner", [privateList], [], "owner"],
    [
      "a member who can edit",
      "u1",
      [privateList],
      [{ permissionLevel: "collaborator" }],
      "collaborator",
    ],
    [
      "a member who can view",
      "u1",
      [privateList],
      [{ permissionLevel: "viewer" }],
      "viewer",
    ],
    [
      "a member of a public list",
      "u1",
      [publicList],
      [{ permissionLevel: "viewer" }],
      "viewer",
    ],
    ["a stranger on a public list", "u1", [publicList], [], "visitor"],
    ["a stranger on a private list", "u1", [privateList], [], null],
    ["someone signed out on a public list", null, [publicList], [], "anonymous"],
    ["someone signed out on a private list", null, [privateList], [], null],
    ["a missing list", "u1", [], [], null],
  ])("for %s", async (_name, userId, list, member, expected) => {
    results.push(list, member);
    await expect(getListAccess(userId, "list-1")).resolves.toBe(expected);
  });
});

describe("isListMember", () => {
  it.each<[ListAccess | null, boolean]>([
    ["owner", true],
    ["collaborator", true],
    ["viewer", true],
    ["visitor", false],
    ["anonymous", false],
    [null, false],
  ])("%s -> %s", (access, expected) => {
    expect(isListMember(access)).toBe(expected);
  });
});
```

Change `src/lib/lists/service.test.ts`:

```diff
@@ -578,8 +578,18 @@ describe("lists service", () => {
   });
 
-  it("listListCollaborators returns forbidden for non-owner", async () => {
-    (db as any).__setMockResults([[{ id: "list-6", ownerId: "owner-2" }]]);
+  it("listListCollaborators hides members from a visitor to a public list", async () => {
+    (db as any).__setMockResults([[{ ownerId: "owner-2", isPublic: true }], []]);
     const res = await listListCollaborators(userId, "list-6");
-    expect(res).toBe("forbidden");
+    expect(res).toBe("notFound");
+  });
+
+  it("listListCollaborators is readable by a member who can only view", async () => {
+    (db as any).__setMockResults([
+      [{ ownerId: "owner-2", isPublic: false }],
+      [{ permissionLevel: "viewer" }],
+      [],
+    ]);
+    const res = await listListCollaborators(userId, "list-6");
+    expect(res).toEqual({ collaborators: [] });
   });
 
@@ -878,4 +888,24 @@ describe("lists service", () => {
   });
 
+  it("getListItems shows a signed-out visitor a public list without status", async () => {
+    const { getAllCachedContent } = await import("../tmdb/cache-utils");
+    (db as any).__setMockResults([
+      [{ ownerId: "owner-2", isPublic: true }],
+      [{ id: "itm-1", tmdbId: 100, contentType: "movie", createdAt: now }],
+    ]);
+
+    const res = await getListItems(null, "list-10", ["watching"]);
+
+    if (res === "notFound") throw new Error("unexpected error");
+    expect(res.items).toHaveLength(1);
+    expect(getAllCachedContent).toHaveBeenLastCalledWith(expect.anything(), null);
+  });
+
+  it("getListItems hides a private list from a signed-out visitor", async () => {
+    (db as any).__setMockResults([[{ ownerId: "owner-2", isPublic: false }]]);
+    const res = await getListItems(null, "list-10");
+    expect(res).toBe("notFound");
+  });
+
   it("getListItems applies watch status filters", async () => {
     const listData = [{ id: "list-10", ownerId: userId, isPublic: false }];
```

Change `src/lib/tmdb/cache-utils.test.ts`:

```diff
@@ -303,4 +303,20 @@ describe("cache-utils", () => {
     });
 
+    it("getAllCachedContent skips the status lookup without a user", async () => {
+      const { enrichAllWithContentStatus } = await import(
+        "../content-status/service"
+      );
+      vi.mocked(enrichAllWithContentStatus).mockClear();
+      anyDb.__setMockResults([[cacheRow()]]);
+
+      const [item] = await getAllCachedContent(
+        [{ tmdbId: 501, contentType: "movie" }],
+        null,
+      );
+
+      expect(item).toMatchObject({ watchStatus: null, statusUpdatedAt: null });
+      expect(enrichAllWithContentStatus).not.toHaveBeenCalled();
+    });
+
     it("never issues an unprojected select() against tmdb_cache", async () => {
       anyDb.__setMockResults([[cacheRow()]]);
```

Change `src/app/api/lists/[id]/collaborators/route.test.ts`:

```diff
@@ -49,15 +49,15 @@ function put(body: string, userId?: string) {
 
 describe("GET collaborators", () => {
-  it.each([
-    ["notFound", 404, "List not found"],
-    ["forbidden", 403, "Only the list owner can view collaborators"],
-  ])("maps %s to %i", async (code, status, error) => {
-    listListCollaborators.mockResolvedValue(code);
+  it("answers 404 to anyone who is not a member", async () => {
+    listListCollaborators.mockResolvedValue("notFound");
     const response = await collection.GET(
       new NextRequest(BASE, { headers }),
       listContext,
     );
-    expect(response.status).toBe(status);
-    await expect(response.json()).resolves.toEqual({ error, code });
+    expect(response.status).toBe(404);
+    await expect(response.json()).resolves.toEqual({
+      error: "List not found",
+      code: "notFound",
+    });
   });
```

- [ ] **Step 2: Run them and see them fail**

Run: `pnpm exec vitest run src/lib/lists src/lib/tmdb "src/app/api/lists/[id]/collaborators"`
Expected: FAIL. `./access` cannot be found, and the new `service` and `cache-utils` cases fail.

- [ ] **Step 3: Implement**

Create `src/lib/lists/access.ts`:

```ts
import { and, eq } from "drizzle-orm";

import { db, listCollaborators, lists, PermissionLevel } from "../db";

/**
 * What someone may do with a list. `visitor` is signed in but not a member and
 * `anonymous` is signed out; both only exist for public lists.
 */
export type ListAccess =
  | "owner"
  | "collaborator"
  | "viewer"
  | "visitor"
  | "anonymous";

/** Null means no access or no such list. Callers must not reveal which. */
export async function getListAccess(
  userId: string | null,
  listId: string,
): Promise<ListAccess | null> {
  const [list] = await db
    .select({ ownerId: lists.ownerId, isPublic: lists.isPublic })
    .from(lists)
    .where(eq(lists.id, listId))
    .limit(1);
  if (!list) return null;

  if (userId) {
    if (list.ownerId === userId) return "owner";

    const [member] = await db
      .select({ permissionLevel: listCollaborators.permissionLevel })
      .from(listCollaborators)
      .where(
        and(
          eq(listCollaborators.listId, listId),
          eq(listCollaborators.userId, userId),
        ),
      )
      .limit(1);
    if (member) {
      return member.permissionLevel === PermissionLevel.COLLABORATOR
        ? "collaborator"
        : "viewer";
    }
  }

  if (!list.isPublic) return null;
  return userId ? "visitor" : "anonymous";
}

export function isListMember(access: ListAccess | null): boolean {
  return access === "owner" || access === "collaborator" || access === "viewer";
}
```

Change `src/lib/lists/service.ts`:

```diff
@@ -35,4 +35,5 @@ import {
   getCachedContent,
 } from "../tmdb/cache-utils";
+import { getListAccess, isListMember } from "./access";
 import {
   Collaborator,
@@ -256,6 +257,7 @@ export async function getList(
 }
 
+/** A null user is a signed-out visitor: public lists only, with no watch status. */
 export async function getListItems(
-  userId: string,
+  userId: string | null,
   listId: string,
   watchStatus?: (WatchStatusEnum | "none")[],
@@ -263,33 +265,10 @@ export async function getListItems(
 ): Promise<GetListItemsResponse | "notFound"> {
   try {
-    // Check if user has access to this list (owner or collaborator)
-    const [listData] = await db
-      .select({
-        id: lists.id,
-        ownerId: lists.ownerId,
-        isPublic: lists.isPublic,
-      })
-      .from(lists)
-      .leftJoin(listCollaborators, eq(listCollaborators.listId, lists.id))
-      .where(
-        and(
-          eq(lists.id, listId),
-          or(
-            eq(lists.ownerId, userId),
-            eq(listCollaborators.userId, userId),
-            eq(lists.isPublic, true)
-          )
-        )
-      )
-      .limit(1);
-
-    if (!listData) {
-      return "notFound";
-    }
+    if (!(await getListAccess(userId, listId))) return "notFound";
 
     const conditions = [eq(listItems.listId, listId)];
 
     // Apply watch status filter
-    if (watchStatus && watchStatus.length > 0) {
+    if (userId && watchStatus && watchStatus.length > 0) {
       const statuses = watchStatus.filter(
         (s) => s !== "none"
@@ -324,5 +303,5 @@ export async function getListItems(
           eq(listItems.tmdbId, userContentStatus.tmdbId),
           eq(listItems.contentType, userContentStatus.contentType),
-          eq(userContentStatus.userId, userId)
+          userId ? eq(userContentStatus.userId, userId) : sql`false`
         )
       )
@@ -728,12 +707,6 @@ export async function listListCollaborators(
   userId: string,
   listId: string
-): Promise<ListCollaboratorsResponse | "notFound" | "forbidden"> {
-  const [listData] = await db
-    .select({ id: lists.id, ownerId: lists.ownerId })
-    .from(lists)
-    .where(eq(lists.id, listId))
-    .limit(1);
-  if (!listData) return "notFound";
-  if (listData.ownerId !== userId) return "forbidden";
+): Promise<ListCollaboratorsResponse | "notFound"> {
+  if (!isListMember(await getListAccess(userId, listId))) return "notFound";
 
   const rows = await db
```

Change `src/lib/lists/contract.ts`:

```diff
@@ -137,11 +137,5 @@ export const listListCollaborators = defineContract({
   schemas: schemas<typeof listListCollaboratorsSchemas>(),
   response: type<ListCollaboratorsResponse>(),
-  errors: {
-    notFound: LIST_NOT_FOUND,
-    forbidden: {
-      status: 403,
-      message: "Only the list owner can view collaborators",
-    },
-  },
+  errors: { notFound: LIST_NOT_FOUND },
 });
```

Change `src/lib/tmdb/cache-utils.ts`:

```diff
@@ -246,4 +246,5 @@ export async function getCachedContent(
 }
 
+/** A null user is a signed-out visitor: the content comes back with no watch status. */
 export async function getAllCachedContent(
   toFetch: {
@@ -251,5 +252,5 @@ export async function getAllCachedContent(
     contentType: ContentTypeEnum;
   }[],
-  userId: string
+  userId: string | null
 ): Promise<TMDBContent[]> {
   if (!toFetch.length) return [];
@@ -334,4 +335,11 @@ export async function getAllCachedContent(
   });
 
+  if (userId === null) {
+    return allItemsInOrder.map((item) => ({
+      ...item,
+      watchStatus: null,
+      statusUpdatedAt: null,
+    }));
+  }
   return enrichAllWithContentStatus(allItemsInOrder, userId);
 }
```

- [ ] **Step 4: Run the tests and typecheck**

Run: `pnpm exec vitest run src/lib/lists src/lib/tmdb src/app/api/lists && pnpm typecheck`
Expected: PASS.

- [ ] **Step 5: Update the docs**

Change `docs/domain/lists.md`:

```diff
@@ -54,15 +54,19 @@ List UI and API responses are hydrated from the TMDB cache (`tmdb_cache`) and en
 ## Access Control
 
-Lists have two distinct concerns:
+Every `/api/lists/*` route requires a session through `authedRoute`. What the person may then do with a list comes from [getListAccess](../../src/lib/lists/access.ts), which returns one of:
 
-1. **API auth**: all `/api/lists/*` routes are protected by `authedRoute`, so requests require an authenticated session.
-2. **List authorization**: within services, reads and writes are constrained by list membership.
+| Access | Who | Read items | Change items | Manage |
+| --- | --- | --- | --- | --- |
+| `owner` | Created the list | Yes | Yes | Yes |
+| `collaborator` | Member who can edit | Yes | Yes | No |
+| `viewer` | Member who can view | Yes | No | No |
+| `visitor` | Signed in, not a member, public list | Yes | No | No |
+| `anonymous` | Signed out, public list | Yes, without watch status | No | No |
 
-Authorization rules (as implemented today):
+It returns null for a private list and for a list that does not exist. Callers must not reveal which.
 
-- **Read list metadata / items**: allowed if user is list owner, collaborator, or the list is `isPublic=true` ([getList](../../src/lib/lists/service.ts), [getListItems](../../src/lib/lists/service.ts)).
-- **Mutate list metadata**: owner-only ([createList](../../src/lib/lists/service.ts), [updateList](../../src/lib/lists/service.ts), [deleteList](../../src/lib/lists/service.ts)).
-- **Mutate list items**: owner or collaborator with `permissionLevel=collaborator` ([createListItem](../../src/lib/lists/service.ts), [deleteListItem](../../src/lib/lists/service.ts)).
-- **Manage collaborators**: owner-only ([listListCollaborators](../../src/lib/lists/service.ts), [createListCollaborator](../../src/lib/lists/service.ts), [updateListCollaborator](../../src/lib/lists/service.ts), [deleteListCollaborator](../../src/lib/lists/service.ts)).
+- **Manage** covers settings, deletion, and adding, changing or removing members.
+- Members can read the member list. A visitor gets the same `notFound` as for a missing list.
+- `getListItems` accepts a null user for signed-out visitors. The API routes never pass one.
 
 ## Settings & Invariants
@@ -87,5 +91,5 @@ All endpoints below require authentication (`authedRoute`).
 | `/api/lists/:id/items`                 | `POST`   | Add an item (owner/collaborator)             |
 | `/api/lists/:id/items/:itemId`         | `DELETE` | Remove an item (owner/collaborator)          |
-| `/api/lists/:id/collaborators`         | `GET`    | List collaborators (owner-only)              |
+| `/api/lists/:id/collaborators`         | `GET`    | List collaborators (members)                 |
 | `/api/lists/:id/collaborators`         | `POST`   | Add collaborator by username (owner-only)    |
 | `/api/lists/:id/collaborators/:userId` | `PUT`    | Update collaborator permission (owner-only)  |
```

- [ ] **Step 6: Commit**

```bash
git add src docs/domain/lists.md
git commit -m "feat: resolve list access in one place

Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"
```

---

### Task 2: Keep sign-in redirects on this site

`AuthPageClient` navigates to whatever `?redirect=` says, so a crafted link can send someone to another site after they sign in. The server page checks the value but only uses its check for people who are already signed in.

**Files:**
- Create: `src/lib/auth/safe-redirect.ts`, `src/lib/auth/safe-redirect.test.ts`
- Modify: `src/app/(public)/auth/page.tsx`, `src/components/auth/AuthPageClient.tsx`, `docs/auth/overview.md`
- Test: `src/components/auth/AuthPageClient.test.tsx`

**Interfaces:**
- Consumes: nothing from other tasks.
- Produces: `safeRedirect(value: unknown): string`, safe to import from client code.

- [ ] **Step 1: Write the failing tests**

Create `src/lib/auth/safe-redirect.test.ts`:

```ts
import { describe, expect, it } from "vitest";

import { safeRedirect } from "./safe-redirect";

describe("safeRedirect", () => {
  it.each([
    "/lists",
    "/invite/k7Qm2xVd9RtBn4Lp",
    "/lists/abc?sortOrder=descending&open=tv-95396",
    "/help/lists#sharing",
    "/search?q=100%25",
    "/%2F%2Fevil.example",
  ])("keeps %s", (path) => {
    expect(safeRedirect(path)).toBe(path);
  });

  it("uses the first of several values", () => {
    expect(safeRedirect(["/lists", "/profile"])).toBe("/lists");
  });

  it.each([
    undefined,
    null,
    "",
    "lists",
    "https://evil.example",
    "//evil.example",
    "/\\evil.example",
    "/\t/evil.example",
    "/.//evil.example",
    "/..//evil.example",
    "javascript:alert(1)",
    "%2Flists",
  ])("falls back to the dashboard for %j", (value) => {
    expect(safeRedirect(value)).toBe("/dashboard");
  });
});
```

Change `src/components/auth/AuthPageClient.test.tsx`:

```diff
@@ -4,8 +4,13 @@ import { beforeEach, describe, expect, it, vi } from "vitest";
 
 import { ApiError } from "@/lib/api/client";
-import { registerPasskey } from "@/lib/auth/client";
+import { authenticatePasskey, registerPasskey } from "@/lib/auth/client";
 
 import AuthPageClient from "./AuthPageClient";
 
+const { push, query } = vi.hoisted(() => ({
+  push: vi.fn(),
+  query: { current: "" },
+}));
+
 vi.mock("@/lib/auth/client", () => ({
   authenticatePasskey: vi.fn(),
@@ -19,9 +24,9 @@ vi.mock("@/components/providers/AuthProvider", () => ({ useAuth: () => auth }));
 
 vi.mock("@/hooks/useProgressRouter", () => ({
-  useProgressRouter: () => ({ push: vi.fn() }),
+  useProgressRouter: () => ({ push }),
 }));
 
 vi.mock("next/navigation", () => ({
-  useSearchParams: () => new URLSearchParams(),
+  useSearchParams: () => new URLSearchParams(query.current),
 }));
 
@@ -108,2 +113,25 @@ describe("AuthPageClient registration errors", () => {
   });
 });
+
+describe("AuthPageClient after signing in", () => {
+  beforeEach(() => {
+    push.mockClear();
+  });
+
+  it.each([
+    ["redirect=%2Finvite%2Fabc", "/invite/abc"],
+    ["redirect=https%3A%2F%2Fevil.example", "/dashboard"],
+    ["", "/dashboard"],
+  ])("with ?%s goes to %s", async (search, expected) => {
+    query.current = search;
+    vi.mocked(authenticatePasskey).mockResolvedValue(undefined as never);
+    const user = userEvent.setup();
+    render(<AuthPageClient />);
+
+    await user.click(
+      await screen.findByRole("button", { name: "Sign In with Passkey" }),
+    );
+
+    await waitFor(() => expect(push).toHaveBeenCalledWith(expected));
+  });
+});
```

- [ ] **Step 2: Run them and see them fail**

Run: `pnpm exec vitest run src/lib/auth/safe-redirect.test.ts src/components/auth`
Expected: FAIL. `./safe-redirect` cannot be found, and the `evil.example` case navigates to `https://evil.example`.

- [ ] **Step 3: Implement**

Create `src/lib/auth/safe-redirect.ts`:

```ts
const DEFAULT_TARGET = "/dashboard";
// Never requested. It only gives relative paths something to resolve against.
const BASE = "http://local.invalid";

/**
 * The `?redirect=` target to send someone to after signing in, limited to paths
 * on this site. Pass the value as read from the query, already decoded once.
 */
export function safeRedirect(value: unknown): string {
  const raw = Array.isArray(value) ? value[0] : value;
  if (typeof raw !== "string" || !raw.startsWith("/")) return DEFAULT_TARGET;

  let url: URL;
  try {
    url = new URL(raw, BASE);
  } catch {
    return DEFAULT_TARGET;
  }
  if (url.origin !== BASE) return DEFAULT_TARGET;

  // "/.//host" resolves on this origin but to the path "//host", which a
  // browser would follow to another site.
  const target = url.pathname + url.search + url.hash;
  return target.startsWith("//") ? DEFAULT_TARGET : target;
}
```

Change `src/app/(public)/auth/page.tsx`:

```diff
@@ -3,24 +3,7 @@ import { redirect } from "next/navigation";
 
 import AuthPageClient from "@/components/auth/AuthPageClient";
+import { safeRedirect } from "@/lib/auth/safe-redirect";
 import { getCurrentUser } from "@/lib/auth/webauthn";
 
-function safeRedirectTarget(value: unknown) {
-  const raw =
-    typeof value === "string"
-      ? value
-      : Array.isArray(value)
-        ? value[0]
-        : undefined;
-  if (!raw) return "/dashboard";
-  let decoded = raw;
-  try {
-    decoded = decodeURIComponent(raw);
-  } catch {
-    decoded = raw;
-  }
-  if (!decoded.startsWith("/") || decoded.startsWith("//")) return "/dashboard";
-  return decoded;
-}
-
 export default async function AuthPage({
   searchParams,
@@ -32,6 +15,5 @@ export default async function AuthPage({
 
   if (user !== null) {
-    const target = safeRedirectTarget((await searchParams)?.redirect);
-    return redirect(target);
+    return redirect(safeRedirect((await searchParams)?.redirect));
   }
```

Change `src/components/auth/AuthPageClient.tsx`:

```diff
@@ -21,4 +21,5 @@ import {
 } from "@/lib/auth/client";
 import * as authApi from "@/lib/auth/contract";
+import { safeRedirect } from "@/lib/auth/safe-redirect";
 
 /** Whether a registration failure is about the username, to show it there. */
@@ -37,7 +38,5 @@ function AuthPageContent() {
   const { refreshSession, clearAuth } = useAuth();
   const searchParams = useSearchParams();
-  const redirectTo = decodeURIComponent(
-    searchParams.get("redirect") || "/dashboard",
-  );
+  const redirectTo = safeRedirect(searchParams.get("redirect"));
 
   const [mode, setMode] = useState<AuthMode>("signin");
```

- [ ] **Step 4: Run the tests and typecheck**

Run: `pnpm exec vitest run src/lib/auth src/components/auth && pnpm typecheck`
Expected: PASS.

- [ ] **Step 5: Update the docs**

Change `docs/auth/overview.md`:

```diff
@@ -164,4 +164,8 @@ The two routes that cannot use a contract, the share card's PNG and the multipar
 When a request made from the browser fails with `unauthenticated` or `invalidSession` while a user is signed in, `AuthProvider` re-checks the session and, if the server confirms it is gone, signs the user out and refreshes the page so `requireUser` redirects to `/auth`.
 
+## Returning After Sign-in
+
+`/auth?redirect=<path>` returns someone to the page they came from. The value is untrusted, so anything that navigates to it goes through [safeRedirect](../../src/lib/auth/safe-redirect.ts), which allows only paths on this site and otherwise uses `/dashboard`.
+
 ## Authenticated Pages and Client Session Hydration
```

- [ ] **Step 6: Commit**

```bash
git add src docs/auth/overview.md
git commit -m "fix: keep sign-in redirects on this site

Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"
```

---

### Task 3: Invite tables

**Files:**
- Modify: `src/lib/db/schema.ts`, `docs/database/schema.md`
- Create: `drizzle/0014_list_invites.sql` and its snapshot, both generated

**Interfaces:**
- Consumes: nothing from other tasks.
- Produces: tables `listInvites` (`id`, `listId`, `token`, `permissionLevel`, `maxUses`, `expiresAt`, `createdAt`) and `listInviteUses` (`inviteId`, `userId`, `createdAt`), exported from `@/lib/db`.

There is no unit test: the database enforces these rules, and Task 7 checks them against a real one.

- [ ] **Step 1: Add the tables**

Change `src/lib/db/schema.ts`:

```diff
@@ -9,4 +9,5 @@ import {
   jsonb,
   pgTable,
+  primaryKey,
   text,
   timestamp,
@@ -127,4 +128,47 @@ export const listCollaborators = pgTable(
 );
 
+// Invite links. Revoking one deletes the row. The token is stored as is because
+// the owner can show the link again; it only ever allows joining this list.
+export const listInvites = pgTable(
+  "list_invites",
+  {
+    id: uuid("id").primaryKey().defaultRandom(),
+    listId: uuid("list_id")
+      .notNull()
+      .references(() => lists.id, { onDelete: "cascade" }),
+    token: varchar("token", { length: 32 }).notNull().unique(),
+    permissionLevel: varchar("permission_level", { length: 20 }).notNull(),
+    maxUses: integer("max_uses").notNull(),
+    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
+    createdAt: timestamp("created_at", { withTimezone: true })
+      .defaultNow()
+      .notNull(),
+  },
+  (table) => [
+    index("list_invites_list_id_idx").on(table.listId),
+    check("list_invites_max_uses_check", sql`${table.maxUses} BETWEEN 1 AND 25`),
+  ],
+);
+
+// Who joined with which link. Kept after they leave, so a link works once each.
+export const listInviteUses = pgTable(
+  "list_invite_uses",
+  {
+    inviteId: uuid("invite_id")
+      .notNull()
+      .references(() => listInvites.id, { onDelete: "cascade" }),
+    userId: uuid("user_id")
+      .notNull()
+      .references(() => users.id, { onDelete: "cascade" }),
+    createdAt: timestamp("created_at", { withTimezone: true })
+      .defaultNow()
+      .notNull(),
+  },
+  (table) => [
+    primaryKey({ columns: [table.inviteId, table.userId] }),
+    index("list_invite_uses_user_id_idx").on(table.userId),
+  ],
+);
+
 // List items table
 export const listItems = pgTable(
```

- [ ] **Step 2: Generate the migration**

Run: `DATABASE_URL=postgres://unused:unused@127.0.0.1:1/unused pnpm exec drizzle-kit generate --name list_invites`

Generating only compares schema files, so it never connects. Do not write the SQL by hand. If another migration has taken number 0014, delete these generated files, take the other migration, and generate again. Never merge `drizzle/meta/_journal.json` by hand.

Expected: a file with exactly this SQL, and nothing about other tables:

```sql
CREATE TABLE "list_invite_uses" (
	"invite_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "list_invite_uses_invite_id_user_id_pk" PRIMARY KEY("invite_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "list_invites" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"list_id" uuid NOT NULL,
	"token" varchar(32) NOT NULL,
	"permission_level" varchar(20) NOT NULL,
	"max_uses" integer NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "list_invites_token_unique" UNIQUE("token"),
	CONSTRAINT "list_invites_max_uses_check" CHECK ("list_invites"."max_uses" BETWEEN 1 AND 25)
);
--> statement-breakpoint
ALTER TABLE "list_invite_uses" ADD CONSTRAINT "list_invite_uses_invite_id_list_invites_id_fk" FOREIGN KEY ("invite_id") REFERENCES "public"."list_invites"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "list_invite_uses" ADD CONSTRAINT "list_invite_uses_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "list_invites" ADD CONSTRAINT "list_invites_list_id_lists_id_fk" FOREIGN KEY ("list_id") REFERENCES "public"."lists"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "list_invite_uses_user_id_idx" ON "list_invite_uses" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "list_invites_list_id_idx" ON "list_invites" USING btree ("list_id");
```

- [ ] **Step 3: Check it applies**

Run:

```bash
podman run -d --rm --name watchthis-invites-pg -e POSTGRES_PASSWORD=p -e POSTGRES_DB=invites \
  -p 127.0.0.1:5439:5432 docker.io/library/postgres:17
until podman exec watchthis-invites-pg pg_isready -h 127.0.0.1 -U postgres -d invites; do sleep 1; done
DATABASE_URL=postgres://postgres:p@127.0.0.1:5439/invites pnpm db:migrate
podman stop watchthis-invites-pg
pnpm typecheck
```

Expected: "migrations applied successfully", then a clean typecheck.

- [ ] **Step 4: Update the docs**

Change `docs/database/schema.md`:

```diff
@@ -29,4 +29,7 @@ erDiagram
   lists ||--o{ list_items : contains
   lists ||--o{ list_collaborators : shares_with
+  lists ||--o{ list_invites : invites_with
+  list_invites ||--o{ list_invite_uses : used_by
+  users ||--o{ list_invite_uses : joins_with
   lists ||--o| list_recommendations_cache : caches
 
@@ -119,4 +122,29 @@ Users who have access to a list owned by someone else.
   - Unique: (`list_id`, `user_id`)
 
+### list_invites
+
+Links that let people join a list. Revoking a link deletes its row.
+
+- Columns:
+  - `list_id` (uuid, required, FK → lists.id, cascade delete)
+  - `token` (varchar(32), required, unique): the last part of the link's address
+  - `permission_level` (varchar(20), required): what people who join can do
+  - `max_uses` (integer, required)
+  - `expires_at` (timestamptz, required)
+  - `created_at` (timestamptz, required)
+- Constraints:
+  - Check: `max_uses` between 1 and 25
+
+### list_invite_uses
+
+One row for each person who joined with a link. It stays after they leave, so the same link does not work for them again.
+
+- Columns:
+  - `invite_id` (uuid, required, FK → list_invites.id, cascade delete)
+  - `user_id` (uuid, required, FK → users.id, cascade delete)
+  - `created_at` (timestamptz, required)
+- Constraints:
+  - Primary key: (`invite_id`, `user_id`)
+
 ### list_items
 
@@ -292,5 +320,5 @@ These values are defined in TypeScript for type safety and are stored in the dat
 - Content type (`list_items.content_type`, `user_content_status.content_type`, `activity_feed.content_type`, `tmdb_cache.content_type`): `movie`, `tv`
 - Watch status (`user_content_status.status`): `planning`, `watching`, `paused`, `completed`, `dropped`
-- Collaborator permission (`list_collaborators.permission_level`): `collaborator`, `viewer`
+- Collaborator permission (`list_collaborators.permission_level`, `list_invites.permission_level`): `collaborator`, `viewer`
 - Activity type (`activity_feed.activity_type`): `status_changed`, `episode_progress`, `list_item_added`, `list_item_removed`, `list_created`, `list_updated`, `list_deleted`, `collaborator_added`, `collaborator_removed`, `profile_import`, `claim_generated`, `claim_consumed`, `passkey_deleted`
```

- [ ] **Step 5: Commit**

```bash
git add src/lib/db/schema.ts drizzle docs/database/schema.md
git commit -m "feat: add invite link tables

Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"
```

---

### Task 4: Leaving a list

**Files:**
- Modify: `src/lib/lists/service.ts`, `src/components/activity/ActivityEntry.tsx`, `docs/domain/activity.md`
- Test: `src/lib/lists/service.test.ts`, `src/components/activity/ActivityEntry.test.tsx`

**Interfaces:**
- Consumes: `service.ts` as Task 1 leaves it.
- Produces:
  - `deleteListCollaborator(userId, listId, userId)` leaves the list and returns `{ message: "You left <list>" }`. The route and contract do not change.
  - `ActivityEntry` reads `metadata.via === "invite"` as "joined" and `metadata.self` as "left". Task 6 writes the first.

- [ ] **Step 1: Write the failing tests**

Change `src/lib/lists/service.test.ts`:

```diff
@@ -700,4 +700,35 @@ describe("lists service", () => {
   });
 
+  it("deleteListCollaborator lets a member leave", async () => {
+    (db as any).__setMockResults([
+      [{ ownerId: "owner-2", name: "List" }],
+      [{ id: "c3" }],
+      [{ username: "me" }],
+      undefined,
+    ]);
+    const res = await deleteListCollaborator(userId, "list-9", userId);
+    expect(res).toEqual({ message: "You left List" });
+
+    const inserts = (db as any).__getInsertCalls();
+    const activity = inserts.find((c: any) => c.table === activityFeed);
+    expect(activity.payload).toMatchObject({
+      userId,
+      isCollaborative: true,
+      metadata: { listName: "List", self: true },
+    });
+  });
+
+  it("deleteListCollaborator stops a member removing someone else", async () => {
+    (db as any).__setMockResults([[{ ownerId: "owner-2", name: "List" }]]);
+    const res = await deleteListCollaborator(userId, "list-9", "u3");
+    expect(res).toBe("forbidden");
+  });
+
+  it("deleteListCollaborator does not let the owner leave", async () => {
+    (db as any).__setMockResults([[{ ownerId: userId, name: "List" }], []]);
+    const res = await deleteListCollaborator(userId, "list-9", userId);
+    expect(res).toBe("notFound");
+  });
+
   it("getList returns metadata without items", async () => {
     const listData = [
```

Change `src/components/activity/ActivityEntry.test.tsx`:

```diff
@@ -75,4 +75,21 @@ describe("ActivityEntry", () => {
   });
 
+  it.each([
+    [
+      ActivityType.COLLABORATOR_ADDED,
+      { listName: "Favorites", via: "invite" },
+      /joined "Favorites"/,
+    ],
+    [
+      ActivityType.COLLABORATOR_REMOVED,
+      { listName: "Favorites", self: true },
+      /left "Favorites"/,
+    ],
+  ])("describes %s when someone acts for themselves", (type, metadata, text) => {
+    const activity = makeActivity({ activityType: type, metadata });
+    render(<ActivityEntry activity={activity} currentUsername={"bob"} />);
+    expect(screen.getByText(text)).toBeInTheDocument();
+  });
+
   it("capitalizes and replaces current user with 'You' when not collaborative", () => {
     const activity = makeActivity({
```

- [ ] **Step 2: Run them and see them fail**

Run: `pnpm exec vitest run src/lib/lists/service.test.ts src/components/activity`
Expected: FAIL. "lets a member leave" gets `"forbidden"`, and both wording cases fail. The other two new cases already pass; they guard the existing rules.

- [ ] **Step 3: Implement**

Change `src/lib/lists/service.ts`:

```diff
@@ -882,4 +882,5 @@ export async function updateListCollaborator(
 }
 
+/** The owner can remove anyone; a member can remove themselves, which is leaving. */
 export async function deleteListCollaborator(
   userId: string,
@@ -893,5 +894,6 @@ export async function deleteListCollaborator(
     .limit(1);
   if (!existingList) return "notFound";
-  if (existingList.ownerId !== userId) return "forbidden";
+  const isLeaving = collaboratorUserId === userId;
+  if (existingList.ownerId !== userId && !isLeaving) return "forbidden";
 
   const [existingCollaborator] = await db
@@ -926,5 +928,8 @@ export async function deleteListCollaborator(
         collaboratorUsername: userInfo?.username || "",
         collaboratorUserId,
+        ...(isLeaving && { self: true }),
       },
+      // The owner did not do this, so it has to reach their feed.
+      isCollaborative: isLeaving,
       createdAt: new Date(),
     });
@@ -933,4 +938,6 @@ export async function deleteListCollaborator(
   }
 
+  if (isLeaving) return { message: `You left ${existingList.name}` };
+
   return {
     message: `${userInfo?.username || "User"} has been removed from ${
```

Change `src/components/activity/ActivityEntry.tsx`:

```diff
@@ -41,8 +41,14 @@ export function ActivityEntry({
         return `deleted list "${metadata.listName || "Unknown"}"`;
       case ActivityType.COLLABORATOR_ADDED:
+        if (metadata.via === "invite") {
+          return `joined "${metadata.listName || "a list"}"`;
+        }
         return `added ${metadata.collaboratorUsername || "someone"} as ${
           metadata.permissionLevel || "collaborator"
         } to "${metadata.listName || "a list"}"`;
       case ActivityType.COLLABORATOR_REMOVED:
+        if (metadata.self) {
+          return `left "${metadata.listName || "a list"}"`;
+        }
         return `removed ${metadata.collaboratorUsername || "someone"} from "${
           metadata.listName || "a list"
```

- [ ] **Step 4: Run the tests and typecheck**

Run: `pnpm exec vitest run src/lib/lists src/components/activity "src/app/api/lists/[id]/collaborators" && pnpm typecheck`
Expected: PASS.

- [ ] **Step 5: Update the docs**

Change `docs/domain/activity.md`:

```diff
@@ -71,7 +71,8 @@ Although the DB stores `activityType` as a string, UI rendering is keyed off the
   - `{ listName, listType }`
 - `collaborator_added`:
-  - `{ listName, collaboratorUsername, collaboratorUserId, permissionLevel }`
+  - `{ listName, collaboratorUsername, collaboratorUserId, permissionLevel }` when the owner adds someone
+  - `{ listName, permissionLevel, via: "invite" }` when someone joins with a link; the actor is the person who joined
 - `collaborator_removed`:
-  - `{ listName, collaboratorUsername, collaboratorUserId }`
+  - `{ listName, collaboratorUsername, collaboratorUserId, self? }`; `self` is true when a member leaves, and the actor is that member
 - `profile_import`:
   - `{ lists, listItems, contentStatus, episodeStatus, tvShowSchedules, errors }`
@@ -103,4 +104,6 @@ The timeline is intentionally “collaboration aware”:
   - `activity_feed.is_collaborative == true`
 
+Joining with a link and leaving a list are written this way, which is how an owner finds out.
+
 This lets list collaboration create “shared context” entries without requiring every viewer to be explicitly listed in `collaborators`.
```

- [ ] **Step 6: Commit**

```bash
git add src docs/domain/activity.md
git commit -m "feat: let members leave a list

Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"
```

---

### Task 5: Create, list and revoke invite links

**Files:**
- Create: `src/lib/lists/invites.ts`, `src/lib/lists/invites.test.ts`, `src/app/api/lists/[id]/invites/route.ts`, `src/app/api/lists/[id]/invites/route.test.ts`, `src/app/api/lists/[id]/invites/[inviteId]/route.ts`
- Modify: `src/lib/lists/types.ts`, `src/lib/lists/schemas.ts`, `src/lib/lists/contract.ts`

**Interfaces:**
- Consumes: `getListAccess` (Task 1); tables `listInvites` and `listInviteUses` (Task 3); `expectRow`, `getSiteUrl`.
- Produces:
  - `interface ListInvite { id; url; permissionLevel; maxUses; uses; expiresAt }`
  - `listInvites(userId, listId): Promise<{ invites: ListInvite[] } | "notFound" | "forbidden">`
  - `createInvite(userId, listId, { permissionLevel, maxUses }): Promise<{ invite: ListInvite } | "notFound" | "forbidden">`
  - `revokeInvite(userId, listId, inviteId): Promise<DeleteResponse | "notFound" | "forbidden">`
  - contracts `listInvites`, `createInvite` and `revokeInvite`

The table and the service function are both called `listInvites`, so `invites.ts` imports the table as `invitesTable`.

- [ ] **Step 1: Write the failing tests**

Create `src/lib/lists/invites.test.ts`:

```ts
// @vitest-environment node
import { getTableName, type SQL, type Table } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { results, inserts, conditions, getListAccess } = vi.hoisted(() => ({
  results: [] as unknown[][],
  inserts: [] as { table: unknown; values: Record<string, unknown> }[],
  conditions: [] as unknown[],
  getListAccess: vi.fn(),
}));

vi.mock("../db", async () => {
  // Real tables, so the captured conditions render with their column names.
  const schema =
    await vi.importActual<typeof import("../db/schema")>("../db/schema");
  let table: unknown;
  // Every query ends by awaiting the chain, which takes the next result.
  const chain: Record<string, unknown> = {
    values: (values: Record<string, unknown>) => {
      inserts.push({ table, values });
      return chain;
    },
    where: (condition: unknown) => {
      conditions.push(condition);
      return chain;
    },
    then: (resolve: (rows: unknown[]) => unknown) =>
      Promise.resolve(results.shift() ?? []).then(resolve),
  };
  for (const method of [
    "from",
    "leftJoin",
    "groupBy",
    "orderBy",
    "returning",
  ]) {
    chain[method] = () => chain;
  }
  const db = {
    select: () => chain,
    delete: () => chain,
    insert: (into: unknown) => {
      table = into;
      return chain;
    },
  };
  return { ...schema, db };
});

vi.mock("./access", () => ({ getListAccess }));
vi.mock("../seo/site", () => ({
  getSiteUrl: (path: string) => `https://watch.test${path}`,
}));

import { createInvite, listInvites, revokeInvite } from "./invites";

const row = {
  id: "i1",
  listId: "l1",
  token: "tok",
  permissionLevel: "collaborator",
  maxUses: 5,
  expiresAt: new Date(Date.now() + 60_000),
  createdAt: new Date(),
};

const insertedInto = (name: string) =>
  inserts.filter(({ table }) => getTableName(table as Table) === name);

const renderCondition = (index: number) =>
  new PgDialect().sqlToQuery(conditions[index] as SQL);

beforeEach(() => {
  results.length = 0;
  inserts.length = 0;
  conditions.length = 0;
  getListAccess.mockResolvedValue("owner");
});

describe("managing invites", () => {
  it.each([
    [null, "notFound"],
    ["collaborator", "forbidden"],
    ["viewer", "forbidden"],
    ["visitor", "forbidden"],
  ])("refuses someone whose access is %s", async (access, expected) => {
    getListAccess.mockResolvedValue(access);
    const input = { permissionLevel: "viewer", maxUses: 1 } as const;
    await expect(listInvites("u1", "l1")).resolves.toBe(expected);
    await expect(createInvite("u1", "l1", input)).resolves.toBe(expected);
    await expect(revokeInvite("u1", "l1", "i1")).resolves.toBe(expected);
    expect(inserts).toEqual([]);
  });

  it("lists links with their address and how many people joined", async () => {
    results.push([{ invite: row, uses: 2 }]);
    await expect(listInvites("owner", "l1")).resolves.toEqual({
      invites: [
        {
          id: "i1",
          url: "https://watch.test/invite/tok",
          permissionLevel: "collaborator",
          maxUses: 5,
          uses: 2,
          expiresAt: row.expiresAt.toISOString(),
        },
      ],
    });
  });

  it("creates an unguessable link that lasts 7 days", async () => {
    results.push([], [row]);
    const before = Date.now();
    await createInvite("owner", "l1", { permissionLevel: "viewer", maxUses: 3 });

    const { values } = insertedInto("list_invites")[0]!;
    expect(values).toMatchObject({
      listId: "l1",
      permissionLevel: "viewer",
      maxUses: 3,
    });
    expect(values.token).toMatch(/^[\w-]{22}$/);
    const lifetime = (values.expiresAt as Date).getTime() - before;
    expect(lifetime / 86_400_000).toBeCloseTo(7, 3);
  });

  it("reports whether there was a link to revoke", async () => {
    results.push([{ id: "i1" }], []);
    await expect(revokeInvite("owner", "l1", "i1")).resolves.toEqual({
      message: "Invite link revoked",
    });
    await expect(revokeInvite("owner", "l1", "i1")).resolves.toBe("notFound");
  });

  it("revokes a link only through the list it belongs to", async () => {
    await revokeInvite("owner", "l1", "i1");
    expect(renderCondition(0)).toMatchObject({
      sql: '("list_invites"."id" = $1 and "list_invites"."list_id" = $2)',
      params: ["i1", "l1"],
    });
  });

  it("shows this list's live links, and clears only its expired ones", async () => {
    results.push([], [], [row]);
    await listInvites("owner", "l1");
    await createInvite("owner", "l1", { permissionLevel: "viewer", maxUses: 1 });

    const [live, cleared] = [renderCondition(0), renderCondition(1)];
    expect(live.sql).toBe(
      '("list_invites"."list_id" = $1 and "list_invites"."expires_at" > $2)',
    );
    expect(cleared.sql).toBe(
      '("list_invites"."list_id" = $1 and "list_invites"."expires_at" <= $2)',
    );
    expect([live.params[0], cleared.params[0]]).toEqual(["l1", "l1"]);
  });
});
```

Create `src/app/api/lists/[id]/invites/route.test.ts`:

```ts
// @vitest-environment node
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { routeContext } from "@/test/route-context";

const service = vi.hoisted(() => ({
  listInvites: vi.fn(),
  createInvite: vi.fn(),
  revokeInvite: vi.fn(),
}));

vi.mock("@/lib/auth/webauthn", () => ({
  getCurrentUser: vi.fn(async (token?: string) =>
    token === "valid" ? { id: "owner-1" } : null,
  ),
}));
vi.mock("@/lib/lists/invites", () => service);

const collection = await import("./route");
const single = await import("./[inviteId]/route");

const LIST_ID = "6f1c2a7e-3b4d-4e5f-8a9b-0c1d2e3f4a5b";
const INVITE_ID = "1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d";
const URL = `http://localhost/api/lists/${LIST_ID}/invites`;
const context = routeContext({ id: LIST_ID });

function request(method: string, body?: unknown, cookie = "session=valid") {
  return new NextRequest(URL, {
    method,
    headers: { cookie },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

describe("/api/lists/[id]/invites", () => {
  beforeEach(() => {
    service.createInvite.mockResolvedValue({ invite: { id: INVITE_ID } });
  });

  it("creates a link", async () => {
    const body = { permissionLevel: "viewer", maxUses: 25 };
    const response = await collection.POST(request("POST", body), context);
    expect(response.status).toBe(201);
    expect(service.createInvite).toHaveBeenCalledWith("owner-1", LIST_ID, body);
  });

  it.each([
    [{ permissionLevel: "viewer", maxUses: 0 }],
    [{ permissionLevel: "viewer", maxUses: 26 }],
    [{ permissionLevel: "viewer", maxUses: 1.5 }],
    [{ permissionLevel: "viewer" }],
    [{ permissionLevel: "owner", maxUses: 1 }],
  ])("rejects %j", async (body) => {
    const response = await collection.POST(request("POST", body), context);
    expect(response.status).toBe(400);
    expect(service.createInvite).not.toHaveBeenCalled();
  });

  it("needs a session", async () => {
    const response = await collection.GET(request("GET", undefined, ""), context);
    expect(response.status).toBe(401);
  });

  it("maps a refusal to 403", async () => {
    service.listInvites.mockResolvedValue("forbidden");
    const response = await collection.GET(request("GET"), context);
    expect(response.status).toBe(403);
  });

  it("revokes using both ids from the path", async () => {
    service.revokeInvite.mockResolvedValue({ message: "Invite link revoked" });
    const response = await single.DELETE(
      request("DELETE"),
      routeContext({ id: LIST_ID, inviteId: INVITE_ID }),
    );
    expect(response.status).toBe(200);
    expect(service.revokeInvite).toHaveBeenCalledWith(
      "owner-1",
      LIST_ID,
      INVITE_ID,
    );
  });
});
```

- [ ] **Step 2: Run them and see them fail**

Run: `pnpm exec vitest run src/lib/lists/invites.test.ts "src/app/api/lists/[id]/invites"`
Expected: FAIL. `./invites` and `./route` cannot be found.

- [ ] **Step 3: Implement the service**

Change `src/lib/lists/types.ts`:

```diff
@@ -101,4 +101,18 @@ export interface UpdateCollaboratorInput {
 }
 
+export interface ListInvite {
+  id: string;
+  url: string;
+  permissionLevel: PermissionLevelEnum;
+  maxUses: number;
+  uses: number;
+  expiresAt: string;
+}
+
+export interface CreateInviteInput {
+  permissionLevel: PermissionLevelEnum;
+  maxUses: number;
+}
+
 export interface ListCollaboratorsResponse {
   collaborators: Collaborator[];
```

Create `src/lib/lists/invites.ts`:

```ts
import { randomBytes } from "node:crypto";

import { and, asc, count, eq, gt, lte } from "drizzle-orm";

import {
  db,
  listInvites as invitesTable,
  listInviteUses,
  type PermissionLevelEnum,
} from "../db";
import { expectRow } from "../db/expectRow";
import { getSiteUrl } from "../seo/site";
import { getListAccess } from "./access";
import type { CreateInviteInput, DeleteResponse, ListInvite } from "./types";

const INVITE_LIFETIME_MS = 7 * 24 * 60 * 60 * 1000;

type InviteRow = typeof invitesTable.$inferSelect;

function toListInvite(row: InviteRow, uses: number): ListInvite {
  return {
    id: row.id,
    url: getSiteUrl(`/invite/${row.token}`),
    permissionLevel: row.permissionLevel as PermissionLevelEnum,
    maxUses: row.maxUses,
    uses,
    expiresAt: row.expiresAt.toISOString(),
  };
}

/** The reason this person may not manage the list's invites, or null if they may. */
async function refusal(
  userId: string,
  listId: string,
): Promise<"notFound" | "forbidden" | null> {
  const access = await getListAccess(userId, listId);
  if (!access) return "notFound";
  return access === "owner" ? null : "forbidden";
}

export async function listInvites(
  userId: string,
  listId: string,
): Promise<{ invites: ListInvite[] } | "notFound" | "forbidden"> {
  const refused = await refusal(userId, listId);
  if (refused) return refused;

  const rows = await db
    .select({ invite: invitesTable, uses: count(listInviteUses.userId) })
    .from(invitesTable)
    .leftJoin(listInviteUses, eq(listInviteUses.inviteId, invitesTable.id))
    .where(
      and(
        eq(invitesTable.listId, listId),
        gt(invitesTable.expiresAt, new Date()),
      ),
    )
    .groupBy(invitesTable.id)
    .orderBy(asc(invitesTable.createdAt));

  return { invites: rows.map(({ invite, uses }) => toListInvite(invite, uses)) };
}

export async function createInvite(
  userId: string,
  listId: string,
  input: CreateInviteInput,
): Promise<{ invite: ListInvite } | "notFound" | "forbidden"> {
  const refused = await refusal(userId, listId);
  if (refused) return refused;

  // Clears up here because the app has no scheduled jobs.
  await db
    .delete(invitesTable)
    .where(
      and(
        eq(invitesTable.listId, listId),
        lte(invitesTable.expiresAt, new Date()),
      ),
    );

  const row = expectRow(
    await db
      .insert(invitesTable)
      .values({
        listId,
        token: randomBytes(16).toString("base64url"),
        permissionLevel: input.permissionLevel,
        maxUses: input.maxUses,
        expiresAt: new Date(Date.now() + INVITE_LIFETIME_MS),
      })
      .returning(),
    "createInvite insert listInvites",
  );

  return { invite: toListInvite(row, 0) };
}

/** People who already joined keep their access. */
export async function revokeInvite(
  userId: string,
  listId: string,
  inviteId: string,
): Promise<DeleteResponse | "notFound" | "forbidden"> {
  const refused = await refusal(userId, listId);
  if (refused) return refused;

  const deleted = await db
    .delete(invitesTable)
    .where(and(eq(invitesTable.id, inviteId), eq(invitesTable.listId, listId)))
    .returning({ id: invitesTable.id });

  return deleted.length > 0 ? { message: "Invite link revoked" } : "notFound";
}
```

- [ ] **Step 4: Add the endpoints**

Change `src/lib/lists/schemas.ts`:

```diff
@@ -124,2 +124,24 @@ export const updateListCollaboratorSchemas = {
 
 export const deleteListCollaboratorSchemas = { params: collaboratorParams };
+
+export const listInvitesSchemas = { params: listParams };
+
+const MAX_USES_INVALID = "An invite link can be used by 1 to 25 people";
+
+export const createInviteSchemas = {
+  params: listParams,
+  body: z.object({
+    permissionLevel: z.enum(PermissionLevel, "Invalid permission level"),
+    maxUses: z
+      .int(MAX_USES_INVALID)
+      .min(1, MAX_USES_INVALID)
+      .max(25, MAX_USES_INVALID),
+  }),
+};
+
+export const revokeInviteSchemas = {
+  params: z.object({
+    id: z.uuid("Invalid list ID"),
+    inviteId: z.uuid("Invalid invite ID"),
+  }),
+};
```

Change `src/lib/lists/contract.ts`:

```diff
@@ -1,4 +1,5 @@
 import { defineContract, schemas, type } from "../api/contract";
 import type {
+  createInviteSchemas,
   createListCollaboratorSchemas,
   createListItemSchemas,
@@ -10,5 +11,7 @@ import type {
   getListSchemas,
   listContentListsSchemas,
+  listInvitesSchemas,
   listListCollaboratorsSchemas,
+  revokeInviteSchemas,
   updateListCollaboratorSchemas,
   updateListSchemas,
@@ -20,4 +23,5 @@ import type {
   GetListResponse,
   ListCollaboratorsResponse,
+  ListInvite,
   ListItemRow,
   ListListsResponse,
@@ -194,2 +198,38 @@ export const deleteListCollaborator = defineContract({
   },
 });
+
+const INVITES_FORBIDDEN = {
+  status: 403,
+  message: "Only the list owner can manage invite links",
+};
+
+export const listInvites = defineContract({
+  method: "GET",
+  path: "/api/lists/[id]/invites",
+  label: "Get invite links",
+  schemas: schemas<typeof listInvitesSchemas>(),
+  response: type<{ invites: ListInvite[] }>(),
+  errors: { notFound: LIST_NOT_FOUND, forbidden: INVITES_FORBIDDEN },
+});
+
+export const createInvite = defineContract({
+  method: "POST",
+  path: "/api/lists/[id]/invites",
+  label: "Create invite link",
+  status: 201,
+  schemas: schemas<typeof createInviteSchemas>(),
+  response: type<{ invite: ListInvite }>(),
+  errors: { notFound: LIST_NOT_FOUND, forbidden: INVITES_FORBIDDEN },
+});
+
+export const revokeInvite = defineContract({
+  method: "DELETE",
+  path: "/api/lists/[id]/invites/[inviteId]",
+  label: "Revoke invite link",
+  schemas: schemas<typeof revokeInviteSchemas>(),
+  response: type<DeleteResponse>(),
+  errors: {
+    notFound: { status: 404, message: "Invite link not found" },
+    forbidden: INVITES_FORBIDDEN,
+  },
+});
```

Create `src/app/api/lists/[id]/invites/route.ts`:

```ts
import { authedRoute } from "@/lib/api/route";
import * as listsApi from "@/lib/lists/contract";
import { createInvite, listInvites } from "@/lib/lists/invites";
import { createInviteSchemas, listInvitesSchemas } from "@/lib/lists/schemas";

// GET /api/lists/[id]/invites - Unexpired invite links, including full ones
export const GET = authedRoute(
  listsApi.listInvites,
  listInvitesSchemas,
  ({ user, params }) => listInvites(user.id, params.id),
);

// POST /api/lists/[id]/invites - Create an invite link
export const POST = authedRoute(
  listsApi.createInvite,
  createInviteSchemas,
  ({ user, params, body }) => createInvite(user.id, params.id, body),
);
```

Create `src/app/api/lists/[id]/invites/[inviteId]/route.ts`:

```ts
import { authedRoute } from "@/lib/api/route";
import * as listsApi from "@/lib/lists/contract";
import { revokeInvite } from "@/lib/lists/invites";
import { revokeInviteSchemas } from "@/lib/lists/schemas";

// DELETE /api/lists/[id]/invites/[inviteId] - Revoke an invite link
export const DELETE = authedRoute(
  listsApi.revokeInvite,
  revokeInviteSchemas,
  ({ user, params }) => revokeInvite(user.id, params.id, params.inviteId),
);
```

- [ ] **Step 5: Run the tests and typecheck**

Run: `pnpm exec vitest run src/lib/lists src/lib/api src/app/api/lists && pnpm typecheck`
Expected: PASS, including `contracts.test.ts`, which checks that every contract has a route.

- [ ] **Step 6: Commit**

```bash
git add src
git commit -m "feat: create, list and revoke invite links

Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"
```

---

### Task 6: Join from an invite link

**Files:**
- Modify: `src/lib/lists/invites.ts`, `src/lib/lists/types.ts`, `src/lib/lists/schemas.ts`, `src/lib/lists/contract.ts`, `src/lib/activity/activityUtils.ts`
- Create: `src/app/api/invites/[token]/accept/route.ts`, `src/app/api/invites/[token]/accept/route.test.ts`
- Test: `src/lib/lists/invites.test.ts`

**Interfaces:**
- Consumes: `invites.ts` from Task 5; `getAllCachedContent` with a null user (Task 1).
- Produces:
  - `acceptInvite(userId: string, token: string): Promise<{ listId: string } | "invalid">`
  - `getInvitePreview(userId: string | null, token: string): Promise<InvitePreview>`, for the invite page in plan 3
  - contract `acceptInvite`

- [ ] **Step 1: Write the failing tests**

Change `src/lib/lists/invites.test.ts`:

```diff
@@ -32,7 +32,11 @@ vi.mock("../db", async () => {
     "from",
     "leftJoin",
+    "innerJoin",
     "groupBy",
     "orderBy",
+    "limit",
+    "for",
     "returning",
+    "onConflictDoNothing",
   ]) {
     chain[method] = () => chain;
@@ -45,4 +49,5 @@ vi.mock("../db", async () => {
       return chain;
     },
+    transaction: (run: (tx: unknown) => unknown) => run(db),
   };
   return { ...schema, db };
@@ -53,6 +58,19 @@ vi.mock("../seo/site", () => ({
   getSiteUrl: (path: string) => `https://watch.test${path}`,
 }));
+vi.mock("../tmdb/cache-utils", () => ({
+  getAllCachedContent: vi.fn(async (items: { tmdbId: number }[]) =>
+    items.map(({ tmdbId }) => ({
+      posterPath: tmdbId === 1 ? null : `/${tmdbId}.jpg`,
+    })),
+  ),
+}));
 
-import { createInvite, listInvites, revokeInvite } from "./invites";
+import {
+  acceptInvite,
+  createInvite,
+  getInvitePreview,
+  listInvites,
+  revokeInvite,
+} from "./invites";
 
 const row = {
@@ -65,4 +83,14 @@ const row = {
   createdAt: new Date(),
 };
+const joinable = {
+  id: "i1",
+  listId: "l1",
+  permissionLevel: "collaborator",
+  maxUses: 2,
+  expiresAt: new Date(Date.now() + 60_000),
+  ownerId: "owner",
+  listName: "Movies",
+};
+const expired = { ...joinable, expiresAt: new Date(Date.now() - 1) };
 
 const insertedInto = (name: string) =>
@@ -157,2 +185,116 @@ describe("managing invites", () => {
   });
 });
+
+describe("acceptInvite", () => {
+  it("adds the person, uses a place and tells the list", async () => {
+    results.push([joinable], [], [{ userId: "u2" }], [{ id: "c1" }]);
+    await expect(acceptInvite("u1", "tok")).resolves.toEqual({ listId: "l1" });
+
+    expect(insertedInto("list_collaborators")[0]!.values).toEqual({
+      listId: "l1",
+      userId: "u1",
+      permissionLevel: "collaborator",
+    });
+    expect(insertedInto("list_invite_uses")[0]!.values).toEqual({
+      inviteId: "i1",
+      userId: "u1",
+    });
+    expect(insertedInto("activity_feed")[0]!.values).toMatchObject({
+      userId: "u1",
+      activityType: "collaborator_added",
+      listId: "l1",
+      isCollaborative: true,
+      metadata: { listName: "Movies", via: "invite" },
+    });
+  });
+
+  it("looks up the link, then this person's membership, then its uses", async () => {
+    results.push([joinable], [], [], [{ id: "c1" }]);
+    await acceptInvite("u1", "tok");
+
+    expect([0, 1, 2].map(renderCondition)).toMatchObject([
+      { sql: '"list_invites"."token" = $1', params: ["tok"] },
+      {
+        sql: '("list_collaborators"."list_id" = $1 and "list_collaborators"."user_id" = $2)',
+        params: ["l1", "u1"],
+      },
+      { sql: '"list_invite_uses"."invite_id" = $1', params: ["i1"] },
+    ]);
+  });
+
+  it.each<[string, string, unknown[][]]>([
+    ["the owner", "owner", [[joinable]]],
+    ["a member", "u1", [[joinable], [{ id: "c1" }]]],
+    ["a member whose link has expired", "u1", [[expired], [{ id: "c1" }]]],
+    [
+      "someone added by username at the same moment",
+      "u1",
+      [[joinable], [], [], []],
+    ],
+  ])("takes %s to the list without using a place", async (_n, user, rows) => {
+    results.push(...rows);
+    await expect(acceptInvite(user, "tok")).resolves.toEqual({ listId: "l1" });
+    expect(insertedInto("list_invite_uses")).toEqual([]);
+    expect(insertedInto("activity_feed")).toEqual([]);
+  });
+
+  it.each<[string, unknown[][]]>([
+    ["unknown or revoked", [[]]],
+    ["expired", [[expired], []]],
+    ["full", [[joinable], [], [{ userId: "u2" }, { userId: "u3" }]]],
+    ["already used by this person", [[joinable], [], [{ userId: "u1" }]]],
+  ])("gives the same answer when the link is %s", async (_name, rows) => {
+    results.push(...rows);
+    await expect(acceptInvite("u1", "tok")).resolves.toBe("invalid");
+    expect(inserts).toEqual([]);
+  });
+});
+
+describe("getInvitePreview", () => {
+  const summary = {
+    ownerUsername: "harper",
+    ownerProfilePictureUrl: null,
+    syncWatchStatus: true,
+    itemCount: 24,
+    memberCount: 2,
+  };
+
+  it("describes the list to someone signed out", async () => {
+    results.push(
+      [joinable],
+      [{ userId: "u2" }],
+      [summary],
+      [1, 2, 3, 4, 5, 6].map((tmdbId) => ({ tmdbId, contentType: "movie" })),
+    );
+    await expect(getInvitePreview(null, "tok")).resolves.toEqual({
+      state: "open",
+      permissionLevel: "collaborator",
+      listName: "Movies",
+      ownerUsername: "harper",
+      ownerProfilePictureUrl: null,
+      syncWatchStatus: true,
+      itemCount: 24,
+      peopleCount: 3,
+      posterPaths: ["/2.jpg", "/3.jpg", "/4.jpg", "/5.jpg"],
+    });
+  });
+
+  it("sends a member to the list, even from an expired link", async () => {
+    results.push([expired], [{ id: "c1" }]);
+    await expect(getInvitePreview("u1", "tok")).resolves.toEqual({
+      state: "member",
+      listId: "l1",
+    });
+  });
+
+  it.each<[string, unknown[][]]>([
+    ["unknown", [[]]],
+    ["expired", [[expired]]],
+    ["full", [[joinable], [{ userId: "u2" }, { userId: "u3" }]]],
+  ])("says only that a link is invalid when it is %s", async (_name, rows) => {
+    results.push(...rows);
+    await expect(getInvitePreview(null, "tok")).resolves.toEqual({
+      state: "invalid",
+    });
+  });
+});
```

Create `src/app/api/invites/[token]/accept/route.test.ts`:

```ts
// @vitest-environment node
import { NextRequest } from "next/server";
import { describe, expect, it, vi } from "vitest";

import { routeContext } from "@/test/route-context";

const { acceptInvite } = vi.hoisted(() => ({ acceptInvite: vi.fn() }));

vi.mock("@/lib/auth/webauthn", () => ({
  getCurrentUser: vi.fn(async (token?: string) =>
    token === "valid" ? { id: "u1" } : null,
  ),
}));
vi.mock("@/lib/lists/invites", () => ({ acceptInvite }));

const { POST } = await import("./route");

const accept = (cookie: string) =>
  POST(
    new NextRequest("http://localhost/api/invites/tok/accept", {
      method: "POST",
      headers: { cookie },
    }),
    routeContext({ token: "tok" }),
  );

describe("POST /api/invites/[token]/accept", () => {
  it("joins the signed-in person", async () => {
    acceptInvite.mockResolvedValue({ listId: "l1" });
    const response = await accept("session=valid");
    await expect(response.json()).resolves.toEqual({ listId: "l1" });
    expect(acceptInvite).toHaveBeenCalledWith("u1", "tok");
  });

  it("answers 404 when the link does not work", async () => {
    acceptInvite.mockResolvedValue("invalid");
    const response = await accept("session=valid");
    expect(response.status).toBe(404);
    await expect(response.json()).resolves.toEqual({
      error: "This invite no longer works",
      code: "invalid",
    });
  });

  it("needs a session", async () => {
    expect((await accept("")).status).toBe(401);
    expect(acceptInvite).not.toHaveBeenCalled();
  });
});
```

- [ ] **Step 2: Run them and see them fail**

Run: `pnpm exec vitest run src/lib/lists/invites.test.ts src/app/api/invites`
Expected: FAIL. `acceptInvite` is not a function, and `./route` cannot be found.

- [ ] **Step 3: Implement the service**

Order matters in `acceptInvite`: lock, then membership, then the link's own limits. Membership comes first so a double tap or an old link still takes a member to the list.

Change `src/lib/lists/types.ts`:

```diff
@@ -110,4 +110,20 @@ export interface ListInvite {
 }
 
+export type InvitePreview =
+  | { state: "invalid" }
+  | { state: "member"; listId: string }
+  | {
+      state: "open";
+      permissionLevel: PermissionLevelEnum;
+      listName: string;
+      ownerUsername: string;
+      ownerProfilePictureUrl: string | null;
+      syncWatchStatus: boolean;
+      itemCount: number;
+      /** Members plus the owner. */
+      peopleCount: number;
+      posterPaths: string[];
+    };
+
 export interface CreateInviteInput {
   permissionLevel: PermissionLevelEnum;
```

Change `src/lib/lists/invites.ts`:

```diff
@@ -1,16 +1,29 @@
 import { randomBytes } from "node:crypto";
 
-import { and, asc, count, eq, gt, lte } from "drizzle-orm";
+import { and, asc, count, desc, eq, gt, lte, sql } from "drizzle-orm";
 
 import {
+  activityFeed,
+  ActivityType,
+  type ContentTypeEnum,
   db,
+  listCollaborators,
   listInvites as invitesTable,
   listInviteUses,
+  listItems,
+  lists,
   type PermissionLevelEnum,
+  users,
 } from "../db";
 import { expectRow } from "../db/expectRow";
 import { getSiteUrl } from "../seo/site";
+import { getAllCachedContent } from "../tmdb/cache-utils";
 import { getListAccess } from "./access";
-import type { CreateInviteInput, DeleteResponse, ListInvite } from "./types";
+import type {
+  CreateInviteInput,
+  DeleteResponse,
+  InvitePreview,
+  ListInvite,
+} from "./types";
 
 const INVITE_LIFETIME_MS = 7 * 24 * 60 * 60 * 1000;
@@ -113,2 +126,181 @@ export async function revokeInvite(
   return deleted.length > 0 ? { message: "Invite link revoked" } : "notFound";
 }
+
+type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
+
+function selectInvite(source: typeof db | Tx, token: string) {
+  return source
+    .select({
+      id: invitesTable.id,
+      listId: invitesTable.listId,
+      permissionLevel: invitesTable.permissionLevel,
+      maxUses: invitesTable.maxUses,
+      expiresAt: invitesTable.expiresAt,
+      ownerId: lists.ownerId,
+      listName: lists.name,
+    })
+    .from(invitesTable)
+    .innerJoin(lists, eq(lists.id, invitesTable.listId))
+    .where(eq(invitesTable.token, token))
+    .limit(1);
+}
+
+type JoinableInvite = Awaited<ReturnType<typeof selectInvite>>[number];
+
+async function isMember(
+  source: typeof db | Tx,
+  userId: string,
+  invite: JoinableInvite,
+): Promise<boolean> {
+  if (invite.ownerId === userId) return true;
+  const rows = await source
+    .select({ id: listCollaborators.id })
+    .from(listCollaborators)
+    .where(
+      and(
+        eq(listCollaborators.listId, invite.listId),
+        eq(listCollaborators.userId, userId),
+      ),
+    )
+    .limit(1);
+  return rows.length > 0;
+}
+
+async function hasPlaceFor(
+  source: typeof db | Tx,
+  userId: string | null,
+  invite: JoinableInvite,
+): Promise<boolean> {
+  if (invite.expiresAt <= new Date()) return false;
+  const uses = await source
+    .select({ userId: listInviteUses.userId })
+    .from(listInviteUses)
+    .where(eq(listInviteUses.inviteId, invite.id));
+  return (
+    uses.length < invite.maxUses && !uses.some((use) => use.userId === userId)
+  );
+}
+
+/**
+ * "invalid" covers unknown, revoked, expired, full and already-used links alike,
+ * so an answer never says why a link does not work.
+ */
+export async function acceptInvite(
+  userId: string,
+  token: string,
+): Promise<{ listId: string } | "invalid"> {
+  const result = await db.transaction(async (tx) => {
+    // The lock stops two people taking the last place.
+    const [invite] = await selectInvite(tx, token).for("update", {
+      of: invitesTable,
+    });
+    if (!invite) return "invalid" as const;
+
+    // Before the checks below, so a double tap or a member opening an old link
+    // still reaches the list.
+    if (await isMember(tx, userId, invite)) return { invite, joined: false };
+    if (!(await hasPlaceFor(tx, userId, invite))) return "invalid" as const;
+
+    // Empty when the owner added this person by username a moment ago.
+    const added = await tx
+      .insert(listCollaborators)
+      .values({
+        listId: invite.listId,
+        userId,
+        permissionLevel: invite.permissionLevel,
+      })
+      .onConflictDoNothing()
+      .returning({ id: listCollaborators.id });
+    if (added.length === 0) return { invite, joined: false };
+
+    await tx.insert(listInviteUses).values({ inviteId: invite.id, userId });
+    return { invite, joined: true };
+  });
+
+  if (result === "invalid") return "invalid";
+
+  const { invite, joined } = result;
+  if (joined) {
+    try {
+      await db.insert(activityFeed).values({
+        userId,
+        activityType: ActivityType.COLLABORATOR_ADDED,
+        listId: invite.listId,
+        metadata: {
+          listName: invite.listName,
+          permissionLevel: invite.permissionLevel,
+          via: "invite",
+        },
+        // This is how the owner learns that someone joined.
+        isCollaborative: true,
+      });
+    } catch (error) {
+      console.error("Error in acceptInvite activity:", error);
+    }
+  }
+
+  return { listId: invite.listId };
+}
+
+/** Newest first, skipping titles without a poster. */
+async function newestPosters(listId: string): Promise<string[]> {
+  const items = await db
+    .select({ tmdbId: listItems.tmdbId, contentType: listItems.contentType })
+    .from(listItems)
+    .where(eq(listItems.listId, listId))
+    .orderBy(desc(listItems.createdAt))
+    .limit(6);
+  const content = await getAllCachedContent(
+    items as { tmdbId: number; contentType: ContentTypeEnum }[],
+    null,
+  );
+  return content
+    .flatMap(({ posterPath }) => (posterPath ? [posterPath] : []))
+    .slice(0, 4);
+}
+
+/** What the invite page shows. Reading it never uses up the link. */
+export async function getInvitePreview(
+  userId: string | null,
+  token: string,
+): Promise<InvitePreview> {
+  const [invite] = await selectInvite(db, token);
+  if (!invite) return { state: "invalid" };
+  if (userId && (await isMember(db, userId, invite))) {
+    return { state: "member", listId: invite.listId };
+  }
+  if (!(await hasPlaceFor(db, userId, invite))) return { state: "invalid" };
+
+  const summary = expectRow(
+    await db
+      .select({
+        ownerUsername: users.username,
+        ownerProfilePictureUrl: users.profilePictureUrl,
+        syncWatchStatus: lists.syncWatchStatus,
+        itemCount: sql<number>`(
+          SELECT COUNT(*)::int FROM ${listItems}
+          WHERE ${listItems.listId} = ${lists.id}
+        )`,
+        memberCount: sql<number>`(
+          SELECT COUNT(*)::int FROM ${listCollaborators}
+          WHERE ${listCollaborators.listId} = ${lists.id}
+        )`,
+      })
+      .from(lists)
+      .innerJoin(users, eq(users.id, lists.ownerId))
+      .where(eq(lists.id, invite.listId)),
+    "getInvitePreview select lists",
+  );
+
+  return {
+    state: "open",
+    permissionLevel: invite.permissionLevel as PermissionLevelEnum,
+    listName: invite.listName,
+    ownerUsername: summary.ownerUsername,
+    ownerProfilePictureUrl: summary.ownerProfilePictureUrl,
+    syncWatchStatus: summary.syncWatchStatus,
+    itemCount: summary.itemCount,
+    peopleCount: summary.memberCount + 1,
+    posterPaths: await newestPosters(invite.listId),
+  };
+}
```

- [ ] **Step 4: Add the endpoint, and update the sync comment**

Change `src/lib/lists/schemas.ts`:

```diff
@@ -146,2 +146,6 @@ export const revokeInviteSchemas = {
   }),
 };
+
+export const acceptInviteSchemas = {
+  params: z.object({ token: z.string() }),
+};
```

Change `src/lib/lists/contract.ts`:

```diff
@@ -1,4 +1,5 @@
 import { defineContract, schemas, type } from "../api/contract";
 import type {
+  acceptInviteSchemas,
   createInviteSchemas,
   createListCollaboratorSchemas,
@@ -234,2 +235,13 @@ export const revokeInvite = defineContract({
   },
 });
+
+export const acceptInvite = defineContract({
+  method: "POST",
+  path: "/api/invites/[token]/accept",
+  label: "Join list",
+  schemas: schemas<typeof acceptInviteSchemas>(),
+  response: type<{ listId: string }>(),
+  errors: {
+    invalid: { status: 404, message: "This invite no longer works" },
+  },
+});
```

Create `src/app/api/invites/[token]/accept/route.ts`:

```ts
import { authedRoute } from "@/lib/api/route";
import * as listsApi from "@/lib/lists/contract";
import { acceptInvite } from "@/lib/lists/invites";
import { acceptInviteSchemas } from "@/lib/lists/schemas";

// POST /api/invites/[token]/accept - Join a list from an invite link
export const POST = authedRoute(
  listsApi.acceptInvite,
  acceptInviteSchemas,
  ({ user, params }) => acceptInvite(user.id, params.token),
);
```

Change `src/lib/activity/activityUtils.ts`:

```diff
@@ -64,8 +64,6 @@ export async function syncStatusToCollaborators(
     const syncedCollaboratorIds = new Set<string>();
 
-    // TODO(FOLLOW-UP): collaborators are written to without an opt-in/
-    // acceptance step. A user added as a collaborator has their content status
-    // mutated by others before ever accepting the invitation. Add an
-    // acceptance flag and gate sync writes on it (see PR API-02 notes).
+    // Someone added by username is synced without being asked. That is by
+    // decision: only invite links ask first.
 
     // For each sync-enabled list, update status for all collaborators
```

- [ ] **Step 5: Run the tests and typecheck**

Run: `pnpm exec vitest run src/lib/lists src/lib/api src/lib/activity src/app/api && pnpm typecheck`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src
git commit -m "feat: join a list from an invite link

Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"
```

---

### Task 7: Docs and final checks

**Files:**
- Modify: `docs/domain/lists.md`, `docs/api/openapi.yaml`
- Temporary, never committed: `invite-check.ts`

**Interfaces:**
- Consumes: everything above.
- Produces: nothing new.

- [ ] **Step 1: Update the docs**

Change `docs/domain/lists.md`:

```diff
@@ -26,4 +26,5 @@ Related domains:
 - **List item**: membership row `(listId, tmdbId, contentType)` plus a timestamp for ordering.
 - **Collaborator**: a user with access to a list. Collaborators are tracked with a `permissionLevel` (`collaborator` / `viewer`). `viewer` is read-only for list content.
+- **Invite link**: lets up to a set number of people (1 to 25) join a list with a chosen permission level. Links last 7 days.
 - **Sync watch status**: if enabled, a user’s status/schedule/episode updates can propagate to other members of the shared list (see [Sync Watch Status](#sync-watch-status)).
 
@@ -54,5 +55,5 @@ List UI and API responses are hydrated from the TMDB cache (`tmdb_cache`) and en
 ## Access Control
 
-Every `/api/lists/*` route requires a session through `authedRoute`. The table below is what the person may then do with a list, in the terms of [getListAccess](../../src/lib/lists/access.ts). `getListItems` and `listListCollaborators` use it; the other service functions still check ownership or membership themselves.
+Every `/api/lists/*` route requires a session through `authedRoute`. The table below is what the person may then do with a list, in the terms of [getListAccess](../../src/lib/lists/access.ts). `getListItems`, `listListCollaborators` and the [invite functions](../../src/lib/lists/invites.ts) use it; the other service functions still check ownership or membership themselves.
 
 | Access | Who | Read items | Change items | Manage |
@@ -94,5 +95,9 @@ All endpoints below require authentication (`authedRoute`).
 | `/api/lists/:id/collaborators`         | `POST`   | Add collaborator by username (owner-only)    |
 | `/api/lists/:id/collaborators/:userId` | `PUT`    | Update collaborator permission (owner-only)  |
-| `/api/lists/:id/collaborators/:userId` | `DELETE` | Remove collaborator (owner-only)             |
+| `/api/lists/:id/collaborators/:userId` | `DELETE` | Remove collaborator (owner), or leave (self) |
+| `/api/lists/:id/invites`               | `GET`    | Unexpired invite links (owner-only)          |
+| `/api/lists/:id/invites`               | `POST`   | Create an invite link (owner-only)           |
+| `/api/lists/:id/invites/:inviteId`     | `DELETE` | Revoke an invite link (owner-only)           |
+| `/api/invites/:token/accept`           | `POST`   | Join a list from an invite link              |
 
 ### List Items Filtering
@@ -105,4 +110,16 @@ All endpoints below require authentication (`authedRoute`).
 - `sortOrder`: `ascending` (default) or `descending` (sorts by list item `created_at`)
 
+## Invite Links
+
+Service: [invites.ts](../../src/lib/lists/invites.ts). Tables: `list_invites` and `list_invite_uses`.
+
+- The token is 128 random bits, stored as is so the owner can show the link and its QR code again. It only ever allows joining one list.
+- Accepting locks the invite row, so two people cannot take the last place.
+- Members and the owner are sent to the list without using a place, even when the link has expired.
+- Unknown, revoked, expired, full and already-used links all answer `invalid`. A response never says why a link does not work.
+- Each person can use a link once, so someone who left or was removed cannot return with the same one. A different active link still works.
+- Creating a link deletes that list's expired ones. There is no scheduled clean-up.
+- Someone added by username is not asked first, including on synced lists. That is by decision: only invite links ask.
+
 ## Flows
```

Change `docs/api/openapi.yaml`:

```diff
@@ -37,4 +37,25 @@ components:
       description: Shared secret for admin-only endpoints.
   schemas:
+    ListInvite:
+      type: object
+      required: [id, url, permissionLevel, maxUses, uses, expiresAt]
+      properties:
+        id:
+          type: string
+          format: uuid
+        url:
+          type: string
+          format: uri
+        permissionLevel:
+          type: string
+          enum: [collaborator, viewer]
+        maxUses:
+          type: integer
+        uses:
+          type: integer
+          description: How many people joined with this link.
+        expiresAt:
+          type: string
+          format: date-time
     ErrorResponse:
       type: object
@@ -1779,5 +1800,5 @@ paths:
     get:
       tags: [Lists]
-      summary: List collaborators (owner only)
+      summary: List collaborators (members only)
       security:
         - cookieAuth: []
@@ -1802,12 +1823,6 @@ paths:
               schema:
                 $ref: "#/components/schemas/ErrorResponse"
-        "403":
-          description: Forbidden
-          content:
-            application/json:
-              schema:
-                $ref: "#/components/schemas/ErrorResponse"
         "404":
-          description: List not found
+          description: List not found, or not a member
           content:
             application/json:
@@ -1952,5 +1967,5 @@ paths:
     delete:
       tags: [Lists]
-      summary: Remove collaborator (owner only)
+      summary: Remove a collaborator (owner), or leave the list (the collaborator)
       security:
         - cookieAuth: []
@@ -1993,4 +2008,223 @@ paths:
               schema:
                 $ref: "#/components/schemas/ErrorResponse"
+  /api/lists/{listId}/invites:
+    parameters:
+      - in: path
+        name: listId
+        required: true
+        schema:
+          type: string
+          format: uuid
+    get:
+      tags: [Lists]
+      summary: List unexpired invite links, including full ones (owner only)
+      security:
+        - cookieAuth: []
+      responses:
+        "200":
+          description: Invite links
+          content:
+            application/json:
+              schema:
+                type: object
+                required: [invites]
+                properties:
+                  invites:
+                    type: array
+                    items:
+                      $ref: "#/components/schemas/ListInvite"
+        "400":
+          description: Invalid list ID
+          content:
+            application/json:
+              schema:
+                $ref: "#/components/schemas/ErrorResponse"
+        "401":
+          description: Authentication required
+          content:
+            application/json:
+              schema:
+                $ref: "#/components/schemas/ErrorResponse"
+        "403":
+          description: Not the list owner
+          content:
+            application/json:
+              schema:
+                $ref: "#/components/schemas/ErrorResponse"
+        "404":
+          description: List not found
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
+    post:
+      tags: [Lists]
+      summary: Create an invite link that lasts 7 days (owner only)
+      security:
+        - cookieAuth: []
+      requestBody:
+        required: true
+        content:
+          application/json:
+            schema:
+              type: object
+              required: [permissionLevel, maxUses]
+              properties:
+                permissionLevel:
+                  type: string
+                  enum: [collaborator, viewer]
+                maxUses:
+                  type: integer
+                  minimum: 1
+                  maximum: 25
+      responses:
+        "201":
+          description: Invite link created
+          content:
+            application/json:
+              schema:
+                type: object
+                required: [invite]
+                properties:
+                  invite:
+                    $ref: "#/components/schemas/ListInvite"
+        "400":
+          description: Validation error
+          content:
+            application/json:
+              schema:
+                $ref: "#/components/schemas/ErrorResponse"
+        "401":
+          description: Authentication required
+          content:
+            application/json:
+              schema:
+                $ref: "#/components/schemas/ErrorResponse"
+        "403":
+          description: Not the list owner
+          content:
+            application/json:
+              schema:
+                $ref: "#/components/schemas/ErrorResponse"
+        "404":
+          description: List not found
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
+  /api/lists/{listId}/invites/{inviteId}:
+    parameters:
+      - in: path
+        name: listId
+        required: true
+        schema:
+          type: string
+          format: uuid
+      - in: path
+        name: inviteId
+        required: true
+        schema:
+          type: string
+          format: uuid
+    delete:
+      tags: [Lists]
+      summary: Revoke an invite link; people who joined stay (owner only)
+      security:
+        - cookieAuth: []
+      responses:
+        "200":
+          description: Revoked
+          content:
+            application/json:
+              schema:
+                type: object
+                required: [message]
+                properties:
+                  message:
+                    type: string
+        "400":
+          description: Invalid ID
+          content:
+            application/json:
+              schema:
+                $ref: "#/components/schemas/ErrorResponse"
+        "401":
+          description: Authentication required
+          content:
+            application/json:
+              schema:
+                $ref: "#/components/schemas/ErrorResponse"
+        "403":
+          description: Not the list owner
+          content:
+            application/json:
+              schema:
+                $ref: "#/components/schemas/ErrorResponse"
+        "404":
+          description: List or invite link not found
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
+  /api/invites/{token}/accept:
+    parameters:
+      - in: path
+        name: token
+        required: true
+        schema:
+          type: string
+    post:
+      tags: [Lists]
+      summary: Join a list from an invite link
+      security:
+        - cookieAuth: []
+      responses:
+        "200":
+          description: Joined, or already a member
+          content:
+            application/json:
+              schema:
+                type: object
+                required: [listId]
+                properties:
+                  listId:
+                    type: string
+                    format: uuid
+        "401":
+          description: Authentication required
+          content:
+            application/json:
+              schema:
+                $ref: "#/components/schemas/ErrorResponse"
+        "404":
+          description: The link does not work. The response does not say why.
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
   /api/content/{tmdbId}/lists:
     parameters:
```

- [ ] **Step 2: Write the database check**

The unit tests mock the database, so they cannot show that the lock works. Create `invite-check.ts` in the repo root:

```ts
import assert from "node:assert/strict";

import { eq } from "drizzle-orm";

import { listActivityTimeline } from "@/lib/activity/service";
import { db, listCollaborators, listInvites, listInviteUses, listItems, lists, tmdbCache, users } from "@/lib/db";
import { getListAccess } from "@/lib/lists/access";
import { acceptInvite, createInvite, getInvitePreview, listInvites as listLinks, revokeInvite } from "@/lib/lists/invites";
import { createListCollaborator, deleteList, deleteListCollaborator, getListItems, listListCollaborators } from "@/lib/lists/service";

async function main() {
const url = new URL(process.env.DATABASE_URL!);
assert.equal(`${url.hostname}:${url.port}`, "127.0.0.1:5439", "refusing: not the throwaway database");

const people = await db.insert(users).values(
  Array.from({ length: 12 }, (_, i) => ({ username: `race-${Date.now()}-${i}` })),
).returning();
const [owner, ...guests] = people as [typeof people[0], ...typeof people];
const [list] = await db.insert(lists).values({ ownerId: owner.id, name: "Race" }).returning();
const id = list!.id;
const link = async (maxUses: number) => {
  const made = await createInvite(owner.id, id, { permissionLevel: "collaborator", maxUses });
  assert(typeof made !== "string");
  return { id: made.invite.id, token: made.invite.url.split("/").pop()! };
};
const uses = async (inviteId: string) =>
  (await db.select().from(listInviteUses).where(eq(listInviteUses.inviteId, inviteId))).length;

// Ten people race for three places, twenty times.
for (let round = 0; round < 20; round++) {
  const { id: inviteId, token } = await link(3);
  const answers = await Promise.all(guests.slice(0, 10).map((g) => acceptInvite(g.id, token)));
  assert.equal(answers.filter((a) => a !== "invalid").length, 3);
  assert.equal(await uses(inviteId), 3);
  await db.delete(listCollaborators).where(eq(listCollaborators.listId, id));
}

// One person taps five times at once: one place used, every tap reaches the list.
const twice = await link(2);
const taps = await Promise.all(Array.from({ length: 5 }, () => acceptInvite(guests[0]!.id, twice.token)));
assert(taps.every((t) => t !== "invalid"));
assert.equal(await uses(twice.id), 1);

// One person opens two different links at once: a member once, one place used.
const [a, b] = [await link(1), await link(1)];
await Promise.all([acceptInvite(guests[1]!.id, a.token), acceptInvite(guests[1]!.id, b.token)]);
assert.equal((await uses(a.id)) + (await uses(b.id)), 1);

// The owner adds someone by username while they accept: one membership, no errors.
for (let round = 0; round < 20; round++) {
  const guest = guests[9]!;
  const { token } = await link(1);
  const [accepted, added] = await Promise.all([
    acceptInvite(guest.id, token),
    createListCollaborator(owner.id, id, { username: guest.username, permissionLevel: "viewer" }),
  ]);
  assert.deepEqual(accepted, { listId: id });
  assert(added === "conflict" || typeof added !== "string");
  await db.delete(listCollaborators).where(eq(listCollaborators.userId, guest.id));
}

// The owner deletes the list, or revokes the link, while people accept: no deadlocks.
for (let round = 0; round < 40; round++) {
  const [doomed] = await db.insert(lists).values({ ownerId: owner.id, name: "Doomed" }).returning();
  const made = await createInvite(owner.id, doomed!.id, { permissionLevel: "viewer", maxUses: 5 });
  assert(typeof made !== "string");
  const token = made.invite.url.split("/").pop()!;
  await Promise.all([
    ...guests.slice(0, 5).map((g) => acceptInvite(g.id, token)),
    round % 2 ? deleteList(owner.id, doomed!.id) : revokeInvite(owner.id, doomed!.id, made.invite.id),
  ]);
  await db.delete(lists).where(eq(lists.id, doomed!.id));
}

// Leaving, then the same link again.
assert.deepEqual(await deleteListCollaborator(guests[0]!.id, id, guests[0]!.id), { message: "You left Race" });
assert.equal(await acceptInvite(guests[0]!.id, twice.token), "invalid");
assert.equal(await getListAccess(guests[0]!.id, id), null);

// The owner's feed shows people joining and leaving.
const feed = await listActivityTimeline(owner.id, "UTC", { limit: 100 } as never);
assert(typeof feed !== "string");
const kinds = feed.activities.filter((x) => x.user.id === guests[0]!.id).map((x) => x.metadata);
assert(kinds.some((m) => m?.self === true) && kinds.some((m) => m?.via === "invite"));

// Preview, listing, expiry and revoking.
const open = await getInvitePreview(null, twice.token);
assert(open.state === "open" && open.peopleCount === 2 && open.itemCount === 0);

// Posters: newest four that have one, straight from the cache.
const tmdbIds = [1, 2, 3, 4, 5, 6].map((n) => -(Date.now() % 1_000_000) * 10 - n);
for (const [index, tmdbId] of tmdbIds.entries()) {
  await db.insert(tmdbCache).values({
    tmdbId, contentType: "movie", title: "T", overview: "", releaseDate: new Date(), voteAverage: "0", voteCount: 0,
    popularity: "0", posterPath: index === 5 ? null : `/${index}.jpg`,
  });
  await db.insert(listItems).values({ listId: id, tmdbId, contentType: "movie", title: "T", createdAt: new Date(index * 1000) } as never);
}
const withPosters = await getInvitePreview(null, twice.token);
assert(withPosters.state === "open");
assert.deepEqual(withPosters.posterPaths, ["/4.jpg", "/3.jpg", "/2.jpg", "/1.jpg"]);
await db.delete(listItems).where(eq(listItems.listId, id));
assert.equal((await getInvitePreview(guests[1]!.id, twice.token)).state, "member");
const links = await listLinks(owner.id, id);
assert(typeof links !== "string");
assert.equal(links.invites.find((l) => l.id === twice.id)?.uses, 1);
await db.update(listInvites).set({ expiresAt: new Date(0) }).where(eq(listInvites.id, twice.id));
assert.equal((await getInvitePreview(null, twice.token)).state, "invalid");
const fresh = await link(1);
assert.equal((await db.select().from(listInvites).where(eq(listInvites.id, twice.id))).length, 0, "expired links are cleared");
assert.deepEqual(await revokeInvite(owner.id, id, fresh.id), { message: "Invite link revoked" });
assert.equal(await acceptInvite(guests[2]!.id, fresh.token), "invalid");
await assert.rejects(db.insert(listInvites).values({ listId: id, token: "x", permissionLevel: "viewer", maxUses: 26, expiresAt: new Date() }));

// A public list: a stranger and a signed-out visitor can look, but not see members.
await db.update(lists).set({ isPublic: true }).where(eq(lists.id, id));
assert.equal(await getListAccess(guests[5]!.id, id), "visitor");
assert.deepEqual(await getListItems(null, id), { items: [] });
assert.equal(await listListCollaborators(guests[5]!.id, id), "notFound");

await db.delete(lists).where(eq(lists.id, id));
console.log("all checks passed");
process.exit(0);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
```

- [ ] **Step 3: Run it against a throwaway Postgres**

```bash
podman run -d --rm --name watchthis-invites-pg -e POSTGRES_PASSWORD=p -e POSTGRES_DB=invites \
  -p 127.0.0.1:5439:5432 docker.io/library/postgres:17
until podman exec watchthis-invites-pg pg_isready -h 127.0.0.1 -U postgres -d invites; do sleep 1; done
export DATABASE_URL=postgres://postgres:p@127.0.0.1:5439/invites
pnpm db:migrate && pnpm exec tsx invite-check.ts
```

Expected: `all checks passed`, in a couple of seconds.

- [ ] **Step 4: Prove the check would catch a missing lock**

In `acceptInvite`, remove `.for("update", { of: invitesTable })` and run `pnpm exec tsx invite-check.ts` again.
Expected: it fails, with more than 3 people accepted for 3 places. Put the line back.

Then, in `deleteList`, remove the statement that deletes the invites before the list, and run the script again.
Expected: it fails with "deadlock detected". The timing varies, so run it up to five times. If it never fails, say so in the report. Put the line back, run the script once more, and see it pass.

- [ ] **Step 5: Clean up**

```bash
rm invite-check.ts
podman stop watchthis-invites-pg
unset DATABASE_URL
```

- [ ] **Step 6: Run every check**

Run these together, since they do not depend on each other: `pnpm typecheck`, `pnpm lint:ci`, `pnpm test`, `pnpm build`.
Expected: all pass. `pnpm build` needs the variables from `.env.example`; use the project's usual `.env.local`.

- [ ] **Step 7: Commit and push**

```bash
git add docs
git commit -m "docs: describe list invites

Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"
```

Then `git push -u origin HEAD` as a backup. Do not open a PR yet: the list sharing PRs merge together.
