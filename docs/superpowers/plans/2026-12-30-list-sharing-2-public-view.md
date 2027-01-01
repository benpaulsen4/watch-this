# List Sharing 2: Public List View Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Anyone with the link can view a public list, signed in or not, without it being indexed.

**Architecture:** `/lists/[id]` stays one page. `getList` returns the caller's access and, for people who are not members, only what the page shows. The page passes that access down. Signed-out visitors get read-only cards whose details dialog makes no requests; it shares its frame with the full dialog.

**Tech Stack:** Next.js 16 App Router, React 19, TypeScript, Tailwind 4, react-aria-components, Vitest, Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-30-list-sharing-design.md` (sections 2 and 7, and "Parameters" in section 6)

Plan 2 of 4, stacked on `list-sharing-invites-public-views` (the server work).

## Global Constraints

- A signed-out page makes no request to a route that needs a session. The app-wide session check is the only API call.
- Someone who is not a member receives only the list's name, description, type, item count, items and owner's username.
- A private list and a missing one behave the same: signed out goes to `/auth?redirect=…`, signed in gets a 404.
- A private list's name never appears in metadata, even for its members.
- Every list page sends `noindex, nofollow`.
- Copy is exact: "Keep a list like this with your friends", "WatchThis is a shared movie and TV tracker.", "Create Your Own List", "Track this", "Add to a list", "You'll need to sign in first.", "Nothing here".
- Members keep everything they have now. One exception: people who can only view no longer see Add Content, because they cannot add.
- Navigate with `useProgressRouter`, never `useRouter`.
- Comments explain why, briefly, and must not go stale.
- Run commands from the root of your own worktree. Never use bare `git stash`.

All code below comes from a prototype built on 2026-12-30 on top of the server branch: 2,126 tests, typecheck, lint and a production build passed, and the pages were compared with the mockups in a browser at 390, 820 and 1280px. If something fails, the tree has probably moved on, so investigate instead of weakening a test or a type.

## Order and parallel work

| Wave | Track A | Track B | Track C |
| --- | --- | --- | --- |
| 1 | Task 1: data and headings | Task 2: title details | Task 3: panel, navigation, sign-up link |
| 2 (needs all of wave 1) | Task 4: the page | – | – |
| 3 | Task 5: browser check | – | – |

Tasks in wave 1 share no files. Each agent works in its own worktree. At the end of a wave, cherry-pick its commits onto the feature branch in task order and run `pnpm typecheck && pnpm test`.

---

### Task 1: What each person sees of a list

`getList` takes a null user, returns the caller's access, and gives non-members a short form. The page still requires an account until Task 4.

**Files:**
- Create: `src/components/lists/PublicListHeader.test.tsx`, `src/components/lists/PublicListHeader.tsx`
- Modify: `docs/api/openapi.yaml`, `docs/domain/lists.md`, `src/app/(authenticated)/(shell)/lists/[id]/page.tsx`, `src/app/(authenticated)/requireUser.test.tsx`, `src/components/lists/ListHeader.test.tsx`, `src/components/lists/ListHeader.tsx`, `src/components/lists/ListSettingsModal.tsx`, `src/lib/lists/access.ts`, `src/lib/lists/recommendations.test.ts`, `src/lib/lists/recommendations.ts`, `src/lib/lists/service.test.ts`, `src/lib/lists/service.ts`, `src/lib/lists/types.ts`

**Interfaces:**
- Consumes: `getListAccess`, `isListMember` from the server branch.
- Produces:
  - `type MemberAccess`; `isListMember` narrows to it; `isMemberList(list: GetListResponse): list is MemberList`
  - `interface MemberList`, `interface PublicList`, `type GetListResponse = MemberList | PublicList`
  - `getList(userId: string | null, listId: string): Promise<GetListResponse | "notFound">`
  - `<PublicListHeader list={PublicList} />`

- [ ] **Step 1: Write the failing tests**

Change `src/app/(authenticated)/requireUser.test.tsx`:

```diff
@@ -30,4 +30,5 @@ vi.mock("@/lib/lists/service", () => ({
   listLists: vi.fn(),
 }));
+vi.mock("@/lib/lists/access", () => ({ isMemberList: vi.fn() }));
 vi.mock("@/lib/tmdb/client", () => ({
   tmdbClient: { getMovieGenres: vi.fn(), getTVGenres: vi.fn() },
```

Change `src/components/lists/ListHeader.test.tsx`:

```diff
@@ -4,5 +4,4 @@ import { useRouter } from "next/navigation";
 import { beforeEach,describe, expect, it, vi } from "vitest";
 
-import { useUser } from "../providers/AuthProvider";
 import ListHeader from "./ListHeader";
 
@@ -12,8 +11,4 @@ vi.mock("next/navigation", () => ({
 }));
 
-vi.mock("../providers/AuthProvider", () => ({
-  useUser: vi.fn(),
-}));
-
 // Mock modals
 vi.mock("./CollaborationModal", () => ({
@@ -27,7 +22,8 @@ vi.mock("./CollaborationModal", () => ({
 
 vi.mock("./ListSettingsModal", () => ({
-  default: ({ isOpen, onClose, onListUpdate, onListDelete }: any) =>
+  default: ({ isOpen, isOwner, onClose, onListUpdate, onListDelete }: any) =>
     isOpen ? (
       <div data-testid="settings-modal">
+        {isOwner && <p>Owner controls</p>}
         <button onClick={onClose}>Close</button>
         <button onClick={() => onListUpdate({ name: "Updated Name" })}>
@@ -52,7 +48,7 @@ function hideLabelsBelowSmBreakpoint() {
 describe("ListHeader", () => {
   const mockRouter = { push: vi.fn(), refresh: vi.fn() };
-  const mockUser = { id: "user-1", username: "me" };
 
   const initialList = {
+    access: "owner",
     id: "list-1",
     name: "My List",
@@ -74,5 +70,4 @@ describe("ListHeader", () => {
     vi.clearAllMocks();
     (useRouter as any).mockReturnValue(mockRouter);
-    (useUser as any).mockReturnValue(mockUser);
   });
 
@@ -120,4 +115,16 @@ describe("ListHeader", () => {
 
     expect(screen.getByTestId("settings-modal")).toBeInTheDocument();
+    expect(screen.getByText("Owner controls")).toBeInTheDocument();
+  });
+
+  it("gives a member no owner controls", async () => {
+    const user = userEvent.setup();
+    render(
+      <ListHeader initialList={{ ...initialList, access: "viewer" } as any} />,
+    );
+
+    await user.click(screen.getByRole("button", { name: /settings/i }));
+
+    expect(screen.queryByText("Owner controls")).not.toBeInTheDocument();
   });
```

Create `src/components/lists/PublicListHeader.test.tsx`:

```tsx
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { PublicList } from "@/lib/lists/types";

import { PublicListHeader } from "./PublicListHeader";

const list: PublicList = {
  access: "anonymous",
  name: "Friday movie night",
  description: "One pick each.",
  listType: "mixed",
  itemCount: 24,
  ownerUsername: "harper",
};

describe("PublicListHeader", () => {
  it("shows the list, its owner and its size, with nothing to press", () => {
    render(<PublicListHeader list={list} />);

    expect(
      screen.getByRole("heading", { name: "Friday movie night" }),
    ).toBeInTheDocument();
    expect(screen.getByText("harper")).toBeInTheDocument();
    expect(screen.getByText("24 items")).toBeInTheDocument();
    expect(screen.getByText("One pick each.")).toBeInTheDocument();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("counts one item in the singular", () => {
    render(<PublicListHeader list={{ ...list, itemCount: 1 }} />);
    expect(screen.getByText("1 item")).toBeInTheDocument();
  });
});
```

Change `src/lib/lists/recommendations.test.ts`:

```diff
@@ -180,6 +180,13 @@ describe("getListRecommendations", () => {
   });
 
+  it("returns notFound for a visitor to a public list", async () => {
+    (getList as any).mockResolvedValue({ access: "visitor" });
+    const res = await getListRecommendations(userId, listId);
+    expect(res).toBe("notFound");
+    expect(db.select).not.toHaveBeenCalled();
+  });
+
   it("serves cached recommendations when cache is fresh and list unchanged", async () => {
-    (getList as any).mockResolvedValue({ listType: ListType.MOVIE });
+    (getList as any).mockResolvedValue({ access: "owner", listType: ListType.MOVIE });
 
     const cachedKeys = [
@@ -212,5 +219,5 @@ describe("getListRecommendations", () => {
 
   it("bypasses cache when cached recommendations are older than 14 days", async () => {
-    (getList as any).mockResolvedValue({ listType: ListType.MOVIE });
+    (getList as any).mockResolvedValue({ access: "owner", listType: ListType.MOVIE });
 
     const cachedKeys = [{ tmdbId: 999, contentType: "movie" }];
@@ -264,5 +271,5 @@ describe("getListRecommendations", () => {
 
   it("bypasses cache when list items changed after cache was generated", async () => {
-    (getList as any).mockResolvedValue({ listType: ListType.MOVIE });
+    (getList as any).mockResolvedValue({ access: "owner", listType: ListType.MOVIE });
 
     const cachedKeys = [{ tmdbId: 999, contentType: "movie" }];
@@ -316,5 +323,5 @@ describe("getListRecommendations", () => {
 
   it("returns empty array when list has no items", async () => {
-    (getList as any).mockResolvedValue({ listType: ListType.MOVIE });
+    (getList as any).mockResolvedValue({ access: "owner", listType: ListType.MOVIE });
 
     (db as any).__setMockResults([[{ latestCreatedAt: null }], [], []]);
@@ -326,5 +333,5 @@ describe("getListRecommendations", () => {
 
   it("writes an empty cache when there is not enough metadata to discover candidates", async () => {
-    (getList as any).mockResolvedValue({ listType: ListType.MOVIE });
+    (getList as any).mockResolvedValue({ access: "owner", listType: ListType.MOVIE });
 
     (db as any).__setMockResults([
@@ -351,5 +358,5 @@ describe("getListRecommendations", () => {
 
   it("filters out discovered items already present in the list and caches empty results", async () => {
-    (getList as any).mockResolvedValue({ listType: ListType.MOVIE });
+    (getList as any).mockResolvedValue({ access: "owner", listType: ListType.MOVIE });
 
     (tmdbClient.discoverMovies as any).mockResolvedValue({
@@ -389,5 +396,5 @@ describe("getListRecommendations", () => {
 
   it("discovers candidates, upserts TMDB cache rows, stores recommendation keys, and returns hydrated content", async () => {
-    (getList as any).mockResolvedValue({ listType: ListType.MOVIE });
+    (getList as any).mockResolvedValue({ access: "owner", listType: ListType.MOVIE });
 
     (tmdbClient.discoverMovies as any).mockImplementation(
@@ -453,5 +460,5 @@ describe("getListRecommendations", () => {
 
   it("deduplicates discovered results across pages and mixed content types", async () => {
-    (getList as any).mockResolvedValue({ listType: ListType.MIXED });
+    (getList as any).mockResolvedValue({ access: "owner", listType: ListType.MIXED });
 
     (tmdbClient.discoverMovies as any).mockImplementation(
@@ -537,5 +544,5 @@ describe("getListRecommendations", () => {
 
   it("writes an empty cache when list type is tv but there are no genre/keyword tallies", async () => {
-    (getList as any).mockResolvedValue({ listType: ListType.TV });
+    (getList as any).mockResolvedValue({ access: "owner", listType: ListType.TV });
 
     (db as any).__setMockResults([
@@ -558,5 +565,5 @@ describe("getListRecommendations", () => {
 
   it("uses TV discovery and TV details when list type is tv", async () => {
-    (getList as any).mockResolvedValue({ listType: ListType.TV });
+    (getList as any).mockResolvedValue({ access: "owner", listType: ListType.TV });
 
     (tmdbClient.discoverTVShows as any).mockImplementation(
```

Change `src/lib/lists/service.test.ts`:

```diff
@@ -867,33 +867,58 @@ describe("lists service", () => {
   });
 
-  it("getList returns metadata without items", async () => {
-    const listData = [
-      {
-        id: "list-10",
+  describe("getList", () => {
+    const details = {
+      id: "list-10",
+      name: "L",
+      description: "D",
+      listType: "mixed",
+      isPublic: true,
+      isArchived: false,
+      syncWatchStatus: true,
+      ownerId: "owner-2",
+      ownerUsername: "harper",
+      ownerProfilePictureUrl: null,
+      createdAt: now,
+      updatedAt: now,
+    };
+    const access = [{ ownerId: "owner-2", isPublic: true }];
+
+    it("gives a member the full details and their own access", async () => {
+      (db as any).__setMockResults([
+        access,
+        [{ permissionLevel: "viewer" }],
+        [details],
+        [{ count: 5 }],
+        [{ count: 1 }],
+      ]);
+      await expect(getList(userId, "list-10")).resolves.toEqual({
+        ...details,
+        access: "viewer",
+        createdAt: now.toISOString(),
+        updatedAt: now.toISOString(),
+        itemCount: 5,
+        collaborators: 1,
+      });
+    });
+
+    it.each([
+      ["a visitor", "visitor", userId, [access, []]],
+      ["someone signed out", "anonymous", null, [access]],
+    ])("tells %s nothing about the members", async (_who, level, id, rows) => {
+      (db as any).__setMockResults([...rows, [details], [{ count: 5 }]]);
+      await expect(getList(id, "list-10")).resolves.toEqual({
+        access: level,
         name: "L",
-        description: null,
+        description: "D",
         listType: "mixed",
-        isPublic: true,
-        syncWatchStatus: false,
-        ownerId: userId,
-        ownerUsername: "me",
-        ownerProfilePictureUrl: null,
-        createdAt: now,
-        updatedAt: now,
-      },
-    ];
-    // item count and collab count
-    const itemCount = [{ count: 5 }];
-    const collabCount = [{ count: 1 }];
-
-    (db as any).__setMockResults([listData, itemCount, collabCount]);
-    const res = await getList(userId, "list-10");
-    if (res === "notFound") throw new Error("unexpected error");
+        itemCount: 5,
+        ownerUsername: "harper",
+      });
+    });
 
-    // Should NOT contain items anymore
-    expect((res as any).items).toBeUndefined();
-    expect(res.itemCount).toBe(5);
-    expect(res.collaborators).toBe(1);
-    expect(res.name).toBe("L");
+    it("hides a private list from someone signed out", async () => {
+      (db as any).__setMockResults([[{ ownerId: "owner-2", isPublic: false }]]);
+      await expect(getList(null, "list-10")).resolves.toBe("notFound");
+    });
   });
```

- [ ] **Step 2: Run them and see them fail**

Run: `pnpm exec vitest run src/lib/lists src/components/lists "src/app/(authenticated)"`
Expected: FAIL. `./PublicListHeader` cannot be found, and the new `getList`, recommendation and header cases fail.

- [ ] **Step 3: Implement**

Change `src/app/(authenticated)/(shell)/lists/[id]/page.tsx`:

```diff
@@ -7,5 +7,7 @@ import ListHeader from "@/components/lists/ListHeader";
 import ListItems from "@/components/lists/ListItems";
 import ListRecommendations from "@/components/lists/ListRecommendations";
+import { PublicListHeader } from "@/components/lists/PublicListHeader";
 import { WatchStatusEnum } from "@/lib/db/schema";
+import { isMemberList } from "@/lib/lists/access";
 import { getList } from "@/lib/lists/service";
 
@@ -57,5 +59,9 @@ export default async function ListDetailsPage({
   return (
     <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
-      <ListHeader initialList={list} />
+      {isMemberList(list) ? (
+        <ListHeader initialList={list} />
+      ) : (
+        <PublicListHeader list={list} />
+      )}
 
       <ListFilters listType={list.listType} />
@@ -76,5 +82,5 @@ export default async function ListDetailsPage({
       </Suspense>
 
-      {list.isArchived == false && (
+      {isMemberList(list) && !list.isArchived && (
         <Suspense
           fallback={
```

Change `src/components/lists/ListHeader.tsx`:

```diff
@@ -16,7 +16,6 @@ import { useState } from "react";
 import { Button } from "@/components/ui/Button";
 import { useProgressRouter } from "@/hooks/useProgressRouter";
-import { GetListResponse } from "@/lib/lists/types";
+import type { MemberList } from "@/lib/lists/types";
 
-import { useUser } from "../providers/AuthProvider";
 import { PageHeading } from "../shell/PageHeading";
 import CollaborationModal from "./CollaborationModal";
@@ -24,11 +23,11 @@ import ListSettingsModal from "./ListSettingsModal";
 
 interface ListHeaderProps {
-  initialList: GetListResponse;
+  initialList: MemberList;
 }
 
 export default function ListHeader({ initialList }: ListHeaderProps) {
   const router = useProgressRouter();
-  const user = useUser();
-  const [list, setList] = useState<GetListResponse>(initialList);
+  const [list, setList] = useState(initialList);
+  const isOwner = list.access === "owner";
   const [showCollaborationModal, setShowCollaborationModal] = useState(false);
   const [showSettingsModal, setShowSettingsModal] = useState(false);
@@ -89,5 +88,5 @@ export default function ListHeader({ initialList }: ListHeaderProps) {
         listId={list.id}
         listName={list?.name || ""}
-        isOwner={user?.id === list?.ownerId}
+        isOwner={isOwner}
         ownerUsername={list?.ownerUsername}
         ownerProfilePictureUrl={list?.ownerProfilePictureUrl}
@@ -100,5 +99,5 @@ export default function ListHeader({ initialList }: ListHeaderProps) {
           onClose={() => setShowSettingsModal(false)}
           list={list}
-          isOwner={user?.id === list.ownerId}
+          isOwner={isOwner}
           onListUpdate={handleListUpdate}
           onListDelete={handleListDelete}
@@ -109,5 +108,5 @@ export default function ListHeader({ initialList }: ListHeaderProps) {
 }
 
-function ListFacts({ list }: { list: GetListResponse }) {
+function ListFacts({ list }: { list: MemberList }) {
   const facts = [
     list.isArchived && { icon: Archive, text: "Archived" },
```

Change `src/components/lists/ListSettingsModal.tsx`:

```diff
@@ -20,6 +20,6 @@ import { ListTypeEnum } from "@/lib/db/schema";
 import * as listsApi from "@/lib/lists/contract";
 import {
-  GetListResponse,
   ListListsResponse,
+  MemberList,
   UpdateListInput,
 } from "@/lib/lists/types";
@@ -32,5 +32,5 @@ interface ListSettingsModalProps {
   isOpen: boolean;
   onClose: () => void;
-  list?: GetListResponse;
+  list?: MemberList;
   isOwner?: boolean;
   mode?: Mode;
@@ -299,5 +299,5 @@ export default function ListSettingsModal({
                 onChange={(selected) => handleInputChange("isPublic", selected)}
                 isDisabled={(mode === "edit" && !isOwner) || isLoading}
-                helperText="Public lists can be discovered and viewed by other users"
+                helperText="Anyone with the link can view it, even without an account"
               />
             </div>
```

Create `src/components/lists/PublicListHeader.tsx`:

```tsx
import { FileStack, User } from "lucide-react";

import { PageHeading } from "@/components/shell/PageHeading";
import type { PublicList } from "@/lib/lists/types";

/** The heading of a public list, for people who are not members of it. */
export function PublicListHeader({ list }: { list: PublicList }) {
  return (
    <PageHeading
      title={list.name}
      meta={
        <p className="flex flex-wrap items-center gap-x-2 text-sm text-gray-400">
          <span className="flex min-w-0 items-center gap-1.5">
            <User aria-hidden="true" className="h-3.5 w-3.5 flex-none" />
            <span className="truncate">{list.ownerUsername}</span>
          </span>
          <span aria-hidden="true">•</span>
          <span className="flex items-center gap-1.5">
            <FileStack aria-hidden="true" className="h-3.5 w-3.5" />
            {list.itemCount} {list.itemCount === 1 ? "item" : "items"}
          </span>
        </p>
      }
      description={list.description}
    />
  );
}
```

Change `src/lib/lists/access.ts`:

```diff
@@ -2,4 +2,5 @@ import { and, eq } from "drizzle-orm";
 
 import { db, listCollaborators, lists, PermissionLevel } from "../db";
+import type { GetListResponse, MemberList } from "./types";
 
 /**
@@ -14,4 +15,6 @@ export type ListAccess =
   | "anonymous";
 
+export type MemberAccess = Exclude<ListAccess, "visitor" | "anonymous">;
+
 /** Null means no access or no such list. Callers must not reveal which. */
 export async function getListAccess(
@@ -50,5 +53,11 @@ export async function getListAccess(
 }
 
-export function isListMember(access: ListAccess | null): boolean {
+export function isListMember(
+  access: ListAccess | null,
+): access is MemberAccess {
   return access === "owner" || access === "collaborator" || access === "viewer";
 }
+
+export function isMemberList(list: GetListResponse): list is MemberList {
+  return isListMember(list.access);
+}
```

Change `src/lib/lists/recommendations.ts`:

```diff
@@ -14,4 +14,5 @@ import {
   tmdbCache,
 } from "../db";
+import { isMemberList } from "./access";
 import { getList } from "./service";
 
@@ -224,7 +225,10 @@ function scoreCandidate(
 }
 
+/** Members only, so a visitor to a public list cannot set off the TMDB work. */
 export async function getListRecommendations(userId: string, listId: string) {
   const list = await getList(userId, listId);
-  if (list === "notFound") return "notFound" as const;
+  if (list === "notFound" || !isMemberList(list)) {
+    return "notFound" as const;
+  }
 
   const [itemAgg] = await db
```

Change `src/lib/lists/service.ts`:

```diff
@@ -192,63 +192,61 @@ export async function listArchivedLists(
 }
 
+/** A null user is a signed-out visitor. Only members get the full details. */
 export async function getList(
-  userId: string,
+  userId: string | null,
   listId: string
 ): Promise<GetListResponse | "notFound"> {
   try {
-    // Check if user has access to this list (owner or collaborator)
-    const [listData] = await db
-      .select({
-        id: lists.id,
-        name: lists.name,
-        description: lists.description,
-        listType: lists.listType,
-        isPublic: lists.isPublic,
-        isArchived: lists.isArchived,
-        syncWatchStatus: lists.syncWatchStatus,
-        ownerId: lists.ownerId,
-        ownerUsername: users.username,
-        ownerProfilePictureUrl: users.profilePictureUrl,
-        createdAt: lists.createdAt,
-        updatedAt: lists.updatedAt,
-      })
-      .from(lists)
-      .innerJoin(users, eq(users.id, lists.ownerId))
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
+    const access = await getListAccess(userId, listId);
+    if (!access) return "notFound";
 
-    // Get item count and collaborator count
-    const [itemCountResult, collaboratorCountResult] = await Promise.all([
+    const [[listData], [itemCountRow]] = await Promise.all([
+      db
+        .select({
+          id: lists.id,
+          name: lists.name,
+          description: lists.description,
+          listType: lists.listType,
+          isPublic: lists.isPublic,
+          isArchived: lists.isArchived,
+          syncWatchStatus: lists.syncWatchStatus,
+          ownerId: lists.ownerId,
+          ownerUsername: users.username,
+          ownerProfilePictureUrl: users.profilePictureUrl,
+          createdAt: lists.createdAt,
+          updatedAt: lists.updatedAt,
+        })
+        .from(lists)
+        .innerJoin(users, eq(users.id, lists.ownerId))
+        .where(eq(lists.id, listId))
+        .limit(1),
       db
         .select({ count: count() })
         .from(listItems)
         .where(eq(listItems.listId, listId)),
-      db
-        .select({ count: count() })
-        .from(listCollaborators)
-        .where(eq(listCollaborators.listId, listId)),
     ]);
+    if (!listData) return "notFound";
+
+    const listType = listData.listType as ListTypeEnum;
+    const itemCount = itemCountRow?.count ?? 0;
+
+    if (!isListMember(access)) {
+      const { name, description, ownerUsername } = listData;
+      return { access, name, description, listType, itemCount, ownerUsername };
+    }
+
+    const [collaboratorCountRow] = await db
+      .select({ count: count() })
+      .from(listCollaborators)
+      .where(eq(listCollaborators.listId, listId));
 
     return {
       ...listData,
-      listType: listData.listType as ListTypeEnum,
+      access,
+      listType,
       createdAt: listData.createdAt.toISOString(),
       updatedAt: listData.updatedAt.toISOString(),
-      itemCount: itemCountResult[0]?.count || 0,
-      collaborators: collaboratorCountResult[0]?.count || 0,
+      itemCount,
+      collaborators: collaboratorCountRow?.count ?? 0,
     };
   } catch (error) {
```

Change `src/lib/lists/types.ts`:

```diff
@@ -1,4 +1,5 @@
 import { TMDBContent } from "../content-status/types";
 import { ContentTypeEnum, ListTypeEnum, PermissionLevelEnum } from "../db";
+import type { ListAccess, MemberAccess } from "./access";
 
 export interface ListItem extends TMDBContent {
@@ -7,5 +8,7 @@ export interface ListItem extends TMDBContent {
 }
 
-export interface GetListResponse {
+/** What the owner and members see. */
+export interface MemberList {
+  access: MemberAccess;
   id: string;
   name: string;
@@ -24,4 +27,16 @@ export interface GetListResponse {
 }
 
+/** What everyone else sees of a public list. Says nothing about its members. */
+export interface PublicList {
+  access: Exclude<ListAccess, MemberAccess>;
+  name: string;
+  description: string | null;
+  listType: ListTypeEnum;
+  itemCount: number;
+  ownerUsername: string;
+}
+
+export type GetListResponse = MemberList | PublicList;
+
 export interface GetListItemsResponse {
   items: ListItem[];
```

- [ ] **Step 4: Run the tests and typecheck**

Run: `pnpm exec vitest run src/lib/lists src/components/lists "src/app/(authenticated)" && pnpm typecheck`
Expected: PASS.

- [ ] **Step 5: Update the docs**

Change `docs/api/openapi.yaml`:

```diff
@@ -338,6 +338,31 @@ components:
           additionalProperties: true
     ListGetResponse:
-      type: object
-      additionalProperties: true
+      description: Depends on the caller's access. A non-member of a public list gets the short form.
+      oneOf:
+        - type: object
+          required: [access, id, name]
+          properties:
+            access:
+              type: string
+              enum: [owner, collaborator, viewer]
+          additionalProperties: true
+        - type: object
+          required: [access, name, description, listType, itemCount, ownerUsername]
+          properties:
+            access:
+              type: string
+              enum: [visitor]
+            name:
+              type: string
+            description:
+              type: [string, "null"]
+            listType:
+              type: string
+              enum: [mixed, movies, tv]
+            itemCount:
+              type: integer
+            ownerUsername:
+              type: string
+          additionalProperties: false
     ListUpdateResponse:
       type: object
```

Change `docs/domain/lists.md`:

```diff
@@ -55,5 +55,5 @@ List UI and API responses are hydrated from the TMDB cache (`tmdb_cache`) and en
 ## Access Control
 
-Every `/api/lists/*` route requires a session through `authedRoute`. The table below is what the person may then do with a list, in the terms of [getListAccess](../../src/lib/lists/access.ts). `getListItems`, `listListCollaborators` and the owner's [invite functions](../../src/lib/lists/invites.ts) use it. The functions that update or delete a list, or add, change or remove a member, check ownership themselves and use it only when they refuse, to choose between `forbidden` and `notFound`. The other service functions still check ownership or membership themselves.
+Every `/api/lists/*` route requires a session through `authedRoute`. The table below is what the person may then do with a list, in the terms of [getListAccess](../../src/lib/lists/access.ts). `getList`, `getListItems`, `listListCollaborators` and the owner's [invite functions](../../src/lib/lists/invites.ts) use it. The functions that update or delete a list, or add, change or remove a member, check ownership themselves and use it only when they refuse, to choose between `forbidden` and `notFound`. The other service functions still check ownership or membership themselves.
 
 | Access | Who | Read items | Change items | Manage |
@@ -69,5 +69,7 @@ Every `/api/lists/*` route requires a session through `authedRoute`. The table b
 - **Manage** covers settings, deletion, and adding, changing or removing members.
 - Members can read the member list. A visitor gets the same `notFound` as for a missing list.
-- `getListItems` accepts a null user for signed-out visitors. The API routes never pass one.
+- `getList` and `getListItems` accept a null user for signed-out visitors. The API routes never pass one.
+- `getList` returns the caller's `access`. Someone who is not a member gets only the name, description, type, item count and owner's username.
+- Recommendations are for members only.
 
 ## Settings & Invariants
```

- [ ] **Step 6: Commit**

```bash
git add src docs
git commit -m "feat: give non-members only what a public list shows

Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"
```

---

### Task 2: Title details without an account

Most of `ContentDetailsModal.tsx` only moves or changes indentation: its frame becomes `ContentDetailsFrame`. `git diff -w` shows the real change. The normal dialog must look and behave as before.

**Files:**
- Create: `src/components/content/ContentDetailsFrame.tsx`, `src/components/content/PublicContentDetails.test.tsx`, `src/components/content/PublicContentDetails.tsx`, `src/components/content/openParam.ts`
- Modify: `src/components/content/ContentCard.test.tsx`, `src/components/content/ContentCard.tsx`, `src/components/content/ContentDetailsModal.tsx`

**Interfaces:**
- Consumes: nothing from other tasks.
- Produces:
  - `openParamFor({ contentType, tmdbId }): string` and `OPEN_PARAM`
  - `ContentCard` prop `openFromUrl?: boolean`, which opens the title that `?open=` names; `readOnly` now opens `PublicContentDetails`
  - `ContentDetailsFrame` with `stats`, `fitContent` and children

- [ ] **Step 1: Write the failing tests**

Change `src/components/content/ContentCard.test.tsx`:

```diff
@@ -1,4 +1,4 @@
 import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
-import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
+import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
 import userEvent from "@testing-library/user-event";
 import type { Mock } from "vitest";
@@ -90,7 +90,10 @@ describe("ContentCard", () => {
     }) as any;
     vi.spyOn(global, "fetch").mockImplementation(fetchMock);
+    // A closing dialog goes back a moment later, which would move the next test.
+    vi.spyOn(window.history, "back").mockImplementation(() => undefined);
   });
 
   afterEach(() => {
+    cleanup(); // While history.back is still mocked.
     vi.restoreAllMocks();
   });
@@ -160,4 +163,44 @@ describe("ContentCard", () => {
   });
 
+  it("opens details that need no account when read-only", async () => {
+    renderWithQuery(<ContentCard content={unreleased} readOnly />);
+    await userEvent.click(screen.getByRole("button", { name: "Someday, movie" }));
+
+    expect(await screen.findByRole("dialog")).toBeInTheDocument();
+    expect(screen.getByRole("link", { name: "Track this" })).toBeInTheDocument();
+    expect(fetchMock).not.toHaveBeenCalled();
+  });
+
+  it("ignores the address unless asked to read it", async () => {
+    const search = `?open=movie-${unreleased.tmdbId}`;
+    window.history.replaceState(null, "", `/lists/l1${search}`);
+    renderWithQuery(<ContentCard content={unreleased} />);
+    await new Promise((resolve) => setTimeout(resolve, 10));
+
+    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
+    expect(window.location.search).toBe(search);
+  });
+
+  it("opens the title named in the address, and drops only `open` from it", async () => {
+    const { tmdbId } = unreleased;
+    const other = { ...unreleased, contentType: "tv" as const, title: "Other" };
+    window.history.replaceState(
+      null,
+      "",
+      `/lists/l1?open=movie-${tmdbId}&sortOrder=x`,
+    );
+    renderWithQuery(
+      <>
+        <ContentCard content={other} openFromUrl />
+        <ContentCard content={unreleased} openFromUrl />
+      </>,
+    );
+
+    expect(
+      await screen.findByRole("dialog", { name: "Someday" }),
+    ).toBeInTheDocument();
+    expect(window.location.search).toBe("?sortOrder=x");
+  });
+
   it("asks for the same poster file in the card and its dialog", async () => {
     const movie: TMDBContent = {
```

Create `src/components/content/PublicContentDetails.test.tsx`:

```tsx
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { TMDBContent } from "@/lib/content-status/types";

import { PublicContentDetails } from "./PublicContentDetails";

vi.mock("next/navigation", () => ({
  usePathname: () => "/lists/l1",
  useSearchParams: () => new URLSearchParams("sortOrder=descending&open=movie-1"),
}));

const severance: TMDBContent = {
  tmdbId: 95396,
  contentType: "tv",
  title: "Severance",
  overview: "Mark leads a team.",
  posterPath: null,
  backdropPath: null,
  releaseDate: "2022-02-18",
  voteAverage: 8.4,
  voteCount: 2140,
  popularity: 0,
  genreIds: [],
  adult: null,
  watchStatus: null,
  statusUpdatedAt: null,
};

describe("PublicContentDetails", () => {
  it("shows what the page already knows, without a request", () => {
    const fetchMock = vi.spyOn(global, "fetch");
    render(
      <PublicContentDetails content={severance} isOpen onClose={vi.fn()} />,
    );

    expect(
      screen.getByRole("dialog", { name: "Severance" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Mark leads a team.")).toBeInTheDocument();
    expect(screen.getByAltText("TMDB")).toBeInTheDocument();
    expect(screen.queryByRole("tab")).not.toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each(["Track this", "Add to a list", "sign in"])(
    "sends %s to sign in, and back to this title",
    (name) => {
      render(
        <PublicContentDetails content={severance} isOpen onClose={vi.fn()} />,
      );

      const href = screen.getByRole("link", { name }).getAttribute("href")!;
      const url = new URL(href, "https://watch.test");
      expect(url.pathname).toBe("/auth");
      expect(url.searchParams.get("redirect")).toBe(
        "/lists/l1?sortOrder=descending&open=tv-95396",
      );
    },
  );
});
```

- [ ] **Step 2: Run them and see them fail**

Run: `pnpm exec vitest run src/components/content`
Expected: FAIL. `./PublicContentDetails` cannot be found, and both new card cases fail.

- [ ] **Step 3: Implement**

Change `src/components/content/ContentCard.tsx`:

```diff
@@ -14,5 +14,7 @@ import { cn, formatReleaseYear, formatVoteAverage } from "@/lib/utils";
 
 import { ContentDetailsModal } from "./ContentDetailsModal";
+import { OPEN_PARAM, openParamFor } from "./openParam";
 import { PosterImage } from "./PosterImage";
+import { PublicContentDetails } from "./PublicContentDetails";
 import { StatusBadge } from "./StatusBadge";
 
@@ -32,4 +34,6 @@ export interface ContentCardProps extends Omit<
   /** For signed-out visitors: opens the details, but shows and changes no status. */
   readOnly?: boolean;
+  /** Opens the details if `?open=` in the address names this title. */
+  openFromUrl?: boolean;
 }
 
@@ -44,4 +48,5 @@ const ContentCard = forwardRef<HTMLDivElement, ContentCardProps>(
       showWatchStatus = true,
       readOnly = false,
+      openFromUrl = false,
       className,
       onListInclusionChanged,
@@ -164,4 +169,19 @@ const ContentCard = forwardRef<HTMLDivElement, ContentCardProps>(
     }, []);
 
+    const openKey = openParamFor(content);
+    useEffect(() => {
+      if (!openFromUrl) return;
+      // Read here, not on the server, because going back can restore a cached
+      // page. The timeout lets Next patch replaceState, to follow the change.
+      const timer = setTimeout(() => {
+        const url = new URL(window.location.href);
+        if (url.searchParams.get(OPEN_PARAM) !== openKey) return;
+        url.searchParams.delete(OPEN_PARAM);
+        window.history.replaceState(null, "", url);
+        setIsModalOpen(true);
+      });
+      return () => clearTimeout(timer);
+    }, [openFromUrl, openKey]);
+
     const onClose = () => {
       morph(cardElement(), "close", () => setIsModalOpen(false));
@@ -301,12 +321,20 @@ const ContentCard = forwardRef<HTMLDivElement, ContentCardProps>(
         </div>
 
-        <ContentDetailsModal
-          content={content}
-          isOpen={isModalOpen}
-          onClose={onClose}
-          currentListId={currentListId}
-          onInclusionChange={() => setIsInclusionChanging(true)}
-          onShowStatusChanged={(status) => setWatchStatus(status)}
-        />
+        {readOnly ? (
+          <PublicContentDetails
+            content={content}
+            isOpen={isModalOpen}
+            onClose={onClose}
+          />
+        ) : (
+          <ContentDetailsModal
+            content={content}
+            isOpen={isModalOpen}
+            onClose={onClose}
+            currentListId={currentListId}
+            onInclusionChange={() => setIsInclusionChanging(true)}
+            onShowStatusChanged={(status) => setWatchStatus(status)}
+          />
+        )}
       </>
     );
```

Create `src/components/content/ContentDetailsFrame.tsx`:

```tsx
"use client";

import { Calendar, Play, Star, X } from "lucide-react";
import Image from "next/image";
import {
  Button as AriaButton,
  Dialog,
  Heading,
  Modal,
  ModalOverlay,
} from "react-aria-components";

import { useBackToClose } from "@/hooks/useBackToClose";
import type { TMDBContent } from "@/lib/content-status/types";
import { getImageUrl } from "@/lib/tmdb/client";
import { cn, formatReleaseYear, formatVoteAverage } from "@/lib/utils";

import { Badge } from "../ui/Badge";
import { PosterImage } from "./PosterImage";

/** Delays a `stagger-in` section by its place in the dialog. */
export const staggerIndex = (i: number) => ({ "--i": i }) as React.CSSProperties;

interface ContentDetailsFrameProps {
  content: TMDBContent;
  isOpen: boolean;
  onClose: () => void;
  /** Shrinks the dialog to short content. Leave off when the content loads or changes. */
  fitContent?: boolean;
  /** More facts, after the rating and release date. */
  stats?: React.ReactNode;
  children: React.ReactNode;
}

/** A title's details dialog, up to its rating and release date. */
export function ContentDetailsFrame({
  content,
  isOpen,
  onClose,
  fitContent = false,
  stats,
  children,
}: ContentDetailsFrameProps) {
  useBackToClose(isOpen, onClose);

  const backdropUrl = getImageUrl(content.backdropPath, "w780");
  const year = formatReleaseYear(content.releaseDate);

  return (
    <ModalOverlay
      isOpen={isOpen}
      onOpenChange={onClose}
      isDismissable
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 px-[max(1rem,env(safe-area-inset-left),env(safe-area-inset-right))] data-entering:animate-fade-in data-exiting:animate-fade-out"
    >
      <Modal
        data-details-panel
        className={cn(
          "bg-gray-900 rounded-xl max-w-4xl w-full shadow-2xl relative flex flex-col data-entering:animate-panel-in data-exiting:animate-panel-out",
          fitContent
            ? "max-h-[90dvh] sm:max-h-[min(90dvh,864px)]"
            : "h-[90dvh] sm:h-[min(90dvh,864px)]",
          isOpen && "content-card",
        )}
      >
        <Dialog className="relative flex min-h-0 grow flex-col outline-none">
          {/* Close Button */}
          <AriaButton
            aria-label="Close"
            onPress={onClose}
            className="absolute top-4 right-4 z-100 bg-black/50 hover:bg-black/70 text-white rounded-full p-2 transition-colors"
          >
            <X className="h-5 w-5" />
          </AriaButton>
          <div className="relative min-h-0 grow overflow-y-auto rounded-xl">
            {/* Backdrop Image */}
            {backdropUrl && (
              <div className="relative h-64 w-full">
                <Image
                  src={backdropUrl}
                  alt={content.title}
                  fill
                  sizes="(max-width: 896px) 100vw, 896px"
                  className="object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-gray-900 via-gray-900/60 to-transparent" />
              </div>
            )}

            {/* Content */}
            <div
              className={cn(
                "p-4 sm:p-6",
                backdropUrl ? "-mt-32 relative z-10" : "",
              )}
            >
              <div className="flex flex-col lg:flex-row gap-6">
                {/* Poster */}
                <div className="flex-shrink-0 self-center lg:self-start">
                  {content.posterPath ? (
                    <PosterImage
                      posterPath={content.posterPath}
                      title={content.title}
                      className={cn(
                        "rounded-lg shadow-lg w-32 h-48 sm:w-48 sm:h-72 object-cover",
                        isOpen && "content-poster",
                      )}
                    />
                  ) : (
                    <div
                      className={cn(
                        "w-32 h-48 sm:w-48 sm:h-72 bg-gray-700 rounded-lg flex items-center justify-center",
                        isOpen && "content-poster",
                      )}
                    >
                      <Play className="h-8 w-8 sm:h-12 sm:w-12 text-gray-400" />
                    </div>
                  )}
                </div>

                {/* Details */}
                <div className="flex-1 min-w-0">
                  <Heading
                    slot="title"
                    className={cn(
                      "text-2xl sm:text-3xl font-bold text-gray-100 mb-2",
                      isOpen && "content-title",
                    )}
                  >
                    {content.title}
                  </Heading>

                  {/* Badges */}
                  <div
                    className="stagger-in flex items-center gap-2 mb-4 flex-wrap"
                    style={staggerIndex(0)}
                  >
                    <Badge variant="year" size="sm">
                      {year}
                    </Badge>
                    <Badge variant="genre" size="sm">
                      {content.contentType === "movie" ? "Movie" : "TV Show"}
                    </Badge>
                    {content.contentType === "movie" && content.adult && (
                      <Badge variant="watching" size="sm">
                        18+
                      </Badge>
                    )}
                  </div>

                  {/* Rating and Stats */}
                  <div
                    className="stagger-in flex items-center gap-2 sm:gap-4 mb-4 flex-wrap text-sm sm:text-base"
                    style={staggerIndex(1)}
                  >
                    <div className="flex items-center gap-1">
                      <Star className="h-4 w-4 text-yellow-400 fill-current" />
                      <span className="text-gray-100 font-medium">
                        {formatVoteAverage(content.voteAverage)}
                      </span>
                      <span className="text-gray-400 text-xs sm:text-sm">
                        ({content.voteCount.toLocaleString()} votes)
                      </span>
                    </div>

                    {year !== "TBA" && (
                      <div className="flex items-center gap-1 text-gray-400">
                        <Calendar className="h-4 w-4" />
                        <span className="text-xs sm:text-sm">
                          {new Date(content.releaseDate).toLocaleDateString(undefined, {
                            timeZone: "UTC",
                          })}
                        </span>
                      </div>
                    )}

                    {stats}
                  </div>

                  {children}
                </div>
              </div>
            </div>
          </div>
        </Dialog>
      </Modal>
    </ModalOverlay>
  );
}
```

Change `src/components/content/ContentDetailsModal.tsx`:

```diff
@@ -3,12 +3,8 @@
 import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
 import {
-  Calendar,
   Clock,
   Loader2,
-  Play,
   SkipForward,
-  Star,
   Tv,
-  X,
 } from "lucide-react";
 import Image from "next/image";
@@ -16,9 +12,4 @@ import Link from "next/link";
 import { useEffect, useState } from "react";
 import {
-  Button as AriaButton,
-  Dialog,
-  Heading,
-  Modal,
-  ModalOverlay,
   SelectionIndicator,
   Tab,
@@ -28,5 +19,4 @@ import {
 } from "react-aria-components";
 
-import { useBackToClose } from "@/hooks/useBackToClose";
 import { api, errorMessage } from "@/lib/api/client";
 import * as contentStatusApi from "@/lib/content-status/contract";
@@ -41,5 +31,4 @@ import type {
 import { getImageUrl } from "@/lib/tmdb/client";
 import * as tmdbApi from "@/lib/tmdb/contract";
-import { cn, formatReleaseYear, formatVoteAverage } from "@/lib/utils";
 
 import { useStreamingPreferences } from "../providers/AuthProvider";
@@ -48,7 +37,7 @@ import { Button } from "../ui/Button";
 import { LoadingSpinner } from "../ui/LoadingSpinner";
 import { CastTab } from "./CastTab";
+import { ContentDetailsFrame, staggerIndex } from "./ContentDetailsFrame";
 import { EpisodeTracker } from "./EpisodeTracker";
 import { ListSelector } from "./ListSelector";
-import { PosterImage } from "./PosterImage";
 import { ScheduleManager } from "./ScheduleManager";
 import { StatusSegmentedSelector } from "./StatusSegmentedSelector";
@@ -63,6 +52,4 @@ export interface ContentDetailsModalProps {
 }
 
-const staggerIndex = (i: number) => ({ "--i": i }) as React.CSSProperties;
-
 export function ContentDetailsModal({
   content,
@@ -77,12 +64,8 @@ export function ContentDetailsModal({
   );
   const [selectedTab, setSelectedTab] = useState<string>("overview");
-  useBackToClose(isOpen, onClose);
 
   // Use streaming preferences from context
   const { streamingPreferences } = useStreamingPreferences();
 
-  const backdropUrl = getImageUrl(content.backdropPath, "w780");
-  const year = formatReleaseYear(content.releaseDate);
-
   // Type-specific data from detailed content
   const detailsQuery = useQuery({
@@ -190,442 +173,319 @@ export function ContentDetailsModal({
 
   return (
-    <ModalOverlay
+    <ContentDetailsFrame
+      content={content}
       isOpen={isOpen}
-      onOpenChange={onClose}
-      isDismissable
-      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 px-[max(1rem,env(safe-area-inset-left),env(safe-area-inset-right))] data-entering:animate-fade-in data-exiting:animate-fade-out"
+      onClose={onClose}
+      stats={
+        <>
+          {runtime && (
+            <div className="flex items-center gap-1 text-gray-400">
+              <Clock className="h-4 w-4" />
+              <span className="text-xs sm:text-sm">{runtime} min</span>
+            </div>
+          )}
+
+          {seasons && (
+            <div className="flex items-center gap-1 text-gray-400">
+              <Tv className="h-4 w-4" />
+              <span className="text-xs sm:text-sm">
+                {seasons} season{seasons !== 1 ? "s" : ""}
+                {episodes && ` • ${episodes} episodes`}
+              </span>
+            </div>
+          )}
+
+          {content.contentType === "tv" && (
+            <div className="flex items-center gap-2">
+              <Button
+                variant="outline"
+                size="sm"
+                className="h-7 gap-1.5 rounded-full px-2.5"
+                aria-disabled={markNextMutation.isPending}
+                onClick={() => {
+                  if (!markNextMutation.isPending) markNextMutation.mutate();
+                }}
+              >
+                {markNextMutation.isPending ? (
+                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
+                ) : (
+                  <SkipForward className="h-3.5 w-3.5" />
+                )}
+                Mark Next
+              </Button>
+              <span role="status" className="text-xs sm:text-sm text-gray-300">
+                {markNextMessage}
+              </span>
+            </div>
+          )}
+        </>
+      }
     >
-      <Modal
-        data-details-panel
-        className={cn(
-          "bg-gray-900 rounded-xl max-w-4xl w-full h-[90dvh] sm:h-[min(90dvh,864px)] shadow-2xl relative data-entering:animate-panel-in data-exiting:animate-panel-out",
-          isOpen && "content-card",
-        )}
+      {/* Watch Status */}
+      <div className="stagger-in mb-3" style={staggerIndex(2)}>
+        <StatusSegmentedSelector
+          value={watchStatus}
+          contentType={content.contentType}
+          onValueChange={(newStatus) =>
+            updateStatusMutation.mutate(newStatus)
+          }
+        />
+      </div>
+
+      {/* Tabs */}
+      <Tabs
+        selectedKey={selectedTab}
+        onSelectionChange={(key) => setSelectedTab(key as string)}
+        className="stagger-in mb-6"
+        style={staggerIndex(3)}
       >
-        <Dialog className="relative h-full outline-none">
-          {/* Close Button */}
-          <AriaButton
-            aria-label="Close"
-            onPress={onClose}
-            className="absolute top-4 right-4 z-100 bg-black/50 hover:bg-black/70 text-white rounded-full p-2 transition-colors"
-          >
-            <X className="h-5 w-5" />
-          </AriaButton>
-          <div className="relative h-full overflow-y-auto rounded-xl">
-            {/* Backdrop Image */}
-            {backdropUrl && (
-              <div className="relative h-64 w-full">
-                <Image
-                  src={backdropUrl}
-                  alt={content.title}
-                  fill
-                  sizes="(max-width: 896px) 100vw, 896px"
-                  className="object-cover"
-                />
-                <div className="absolute inset-0 bg-gradient-to-t from-gray-900 via-gray-900/60 to-transparent" />
+        <TabList className="flex border-b border-gray-700 mb-4 overflow-x-auto whitespace-nowrap -mx-3 px-3">
+          <Tab id="overview" className={tabClass}>
+            Overview
+            {tabIndicator}
+          </Tab>
+          {content.contentType === "tv" && (
+            <Tab id="episodes" className={tabClass}>
+              Episodes
+              {tabIndicator}
+            </Tab>
+          )}
+          <Tab id="cast" className={tabClass}>
+            Cast
+            {tabIndicator}
+          </Tab>
+          <Tab id="lists" className={tabClass}>
+            Lists
+            {tabIndicator}
+          </Tab>
+          {content.contentType === "tv" && !!watchStatus && (
+            <Tab id="schedule" className={tabClass}>
+              Schedule
+              {tabIndicator}
+            </Tab>
+          )}
+        </TabList>
+
+        <TabPanel
+          id="overview"
+          className="focus:outline-none animate-fade-in"
+        >
+          {/* Overview */}
+          {content.overview && (
+            <div className="mb-6">
+              <h3 className="text-lg font-semibold text-gray-100 mb-2">
+                Overview
+              </h3>
+              <p className="text-gray-300 leading-relaxed text-sm sm:text-base">
+                {content.overview}
+              </p>
+            </div>
+          )}
+
+          {/* Genres */}
+          {detailedContent?.genres &&
+            detailedContent.genres.length > 0 && (
+              <div className="mb-6">
+                <h3 className="text-lg font-semibold text-gray-100 mb-2">
+                  Genres
+                </h3>
+                <div className="flex flex-wrap gap-2">
+                  {detailedContent.genres.map((genre) => (
+                    <Badge key={genre.id} variant="genre" size="sm">
+                      {genre.name}
+                    </Badge>
+                  ))}
+                </div>
               </div>
             )}
 
-            {/* Content */}
-            <div
-              className={cn(
-                "p-4 sm:p-6",
-                backdropUrl ? "-mt-32 relative z-10" : "",
-              )}
-            >
-              <div className="flex flex-col lg:flex-row gap-6">
-                {/* Poster */}
-                <div className="flex-shrink-0 self-center lg:self-start">
-                  {content.posterPath ? (
-                    <PosterImage
-                      posterPath={content.posterPath}
-                      title={content.title}
-                      className={cn(
-                        "rounded-lg shadow-lg w-32 h-48 sm:w-48 sm:h-72 object-cover",
-                        isOpen && "content-poster",
-                      )}
-                    />
-                  ) : (
-                    <div
-                      className={cn(
-                        "w-32 h-48 sm:w-48 sm:h-72 bg-gray-700 rounded-lg flex items-center justify-center",
-                        isOpen && "content-poster",
-                      )}
-                    >
-                      <Play className="h-8 w-8 sm:h-12 sm:w-12 text-gray-400" />
-                    </div>
-                  )}
-                </div>
-
-                {/* Details */}
-                <div className="flex-1 min-w-0">
-                  <Heading
-                    slot="title"
-                    className={cn(
-                      "text-2xl sm:text-3xl font-bold text-gray-100 mb-2",
-                      isOpen && "content-title",
-                    )}
+          {/* Streaming */}
+          {(!streamingPreferences?.country || !streamingLoading) && (
+            <div className="mb-6">
+              <h3 className="text-lg font-semibold text-gray-100 mb-2">
+                Streaming
+              </h3>
+              {!streamingPreferences?.country ? (
+                <div className="p-4 border border-gray-700 rounded-lg bg-gray-800/50">
+                  <p className="text-sm text-gray-300 mb-3">
+                    Set up your streaming preferences to see where
+                    this content is available.
+                  </p>
+                  <Link
+                    href="/profile#streaming"
+                    className="inline-flex items-center gap-2 px-3 py-2 text-sm font-medium text-red-400 hover:text-red-300 border border-red-500/50 hover:border-red-500 rounded-md transition-colors"
                   >
-                    {content.title}
-                  </Heading>
-
-                  {/* Badges */}
-                  <div
-                    className="stagger-in flex items-center gap-2 mb-4 flex-wrap"
-                    style={staggerIndex(0)}
-                  >
-                    <Badge variant="year" size="sm">
-                      {year}
-                    </Badge>
-                    <Badge variant="genre" size="sm">
-                      {content.contentType === "movie" ? "Movie" : "TV Show"}
-                    </Badge>
-                    {content.contentType === "movie" && content.adult && (
-                      <Badge variant="watching" size="sm">
-                        18+
-                      </Badge>
-                    )}
-                  </div>
-
-                  {/* Rating and Stats */}
-                  <div
-                    className="stagger-in flex items-center gap-2 sm:gap-4 mb-4 flex-wrap text-sm sm:text-base"
-                    style={staggerIndex(1)}
-                  >
-                    <div className="flex items-center gap-1">
-                      <Star className="h-4 w-4 text-yellow-400 fill-current" />
-                      <span className="text-gray-100 font-medium">
-                        {formatVoteAverage(content.voteAverage)}
-                      </span>
-                      <span className="text-gray-400 text-xs sm:text-sm">
-                        ({content.voteCount.toLocaleString()} votes)
-                      </span>
-                    </div>
-
-                    {year !== "TBA" && (
-                      <div className="flex items-center gap-1 text-gray-400">
-                        <Calendar className="h-4 w-4" />
-                        <span className="text-xs sm:text-sm">
-                          {new Date(content.releaseDate).toLocaleDateString(undefined, {
-                            timeZone: "UTC",
-                          })}
-                        </span>
-                      </div>
-                    )}
-
-                    {runtime && (
-                      <div className="flex items-center gap-1 text-gray-400">
-                        <Clock className="h-4 w-4" />
-                        <span className="text-xs sm:text-sm">{runtime} min</span>
-                      </div>
-                    )}
-
-                    {seasons && (
-                      <div className="flex items-center gap-1 text-gray-400">
-                        <Tv className="h-4 w-4" />
-                        <span className="text-xs sm:text-sm">
-                          {seasons} season{seasons !== 1 ? "s" : ""}
-                          {episodes && ` • ${episodes} episodes`}
-                        </span>
-                      </div>
-                    )}
-
-                    {content.contentType === "tv" && (
-                      <div className="flex items-center gap-2">
-                        <Button
-                          variant="outline"
-                          size="sm"
-                          className="h-7 gap-1.5 rounded-full px-2.5"
-                          aria-disabled={markNextMutation.isPending}
-                          onClick={() => {
-                            if (!markNextMutation.isPending) markNextMutation.mutate();
-                          }}
+                    <Tv className="w-4 h-4" />
+                    Configure Streaming Settings
+                  </Link>
+                </div>
+              ) : streamingLoading ? (
+                <LoadingSpinner text="Loading streaming providers..." />
+              ) : !contentStreaming?.flatrate &&
+                !contentStreaming?.ads ? (
+                <p className="text-sm text-gray-400">
+                  No streaming providers found for{" "}
+                  {streamingPreferences.country.toUpperCase()}.
+                </p>
+              ) : (
+                <div className="flex flex-wrap gap-3">
+                  {(() => {
+                    // Get subscribed provider IDs
+                    const subscribedProviders = (
+                      (streamingPreferences?.providers as UserStreamingProvider[]) ||
+                      []
+                    )
+                      .filter(
+                        (provider: UserStreamingProvider) =>
+                          provider.region ===
+                          streamingPreferences.country?.toUpperCase(),
+                      )
+                      .map(
+                        (provider: UserStreamingProvider) =>
+                          provider.id,
+                      );
+
+                    // Combine and deduplicate providers
+                    const allProviders = [
+                      ...(contentStreaming?.flatrate || []),
+                      ...(contentStreaming?.ads || []),
+                    ];
+
+                    // Remove duplicates based on provider_id
+                    const uniqueProviders = allProviders.filter(
+                      (provider, index, self) =>
+                        index ===
+                        self.findIndex(
+                          (p) =>
+                            p.provider_id === provider.provider_id,
+                        ),
+                    );
+
+                    // Sort providers: subscribed first, then others
+                    const sortedProviders = uniqueProviders.sort(
+                      (a, b) => {
+                        const aIsSubscribed =
+                          subscribedProviders.includes(a.provider_id);
+                        const bIsSubscribed =
+                          subscribedProviders.includes(b.provider_id);
+
+                        if (aIsSubscribed && !bIsSubscribed)
+                          return -1;
+                        if (!aIsSubscribed && bIsSubscribed) return 1;
+                        return 0;
+                      },
+                    );
+
+                    return sortedProviders.map((p) => {
+                      const isSubscribed =
+                        subscribedProviders.includes(p.provider_id);
+                      const logoUrl = getImageUrl(p.logo_path, "w92");
+                      return (
+                        <div
+                          key={`${p.provider_id}`}
+                          className={`flex items-center gap-2 px-3 py-2 rounded-md border text-sm ${
+                            isSubscribed
+                              ? "border-red-500/50 bg-red-500/10 text-red-300"
+                              : "border-gray-700 text-gray-300 opacity-60"
+                          }`}
                         >
-                          {markNextMutation.isPending ? (
-                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
+                          {logoUrl ? (
+                            <Image
+                              src={logoUrl}
+                              alt={p.provider_name}
+                              width={24}
+                              height={24}
+                              className="w-6 h-6 rounded"
+                            />
                           ) : (
-                            <SkipForward className="h-3.5 w-3.5" />
-                          )}
-                          Mark Next
-                        </Button>
-                        <span role="status" className="text-xs sm:text-sm text-gray-300">
-                          {markNextMessage}
-                        </span>
-                      </div>
-                    )}
-                  </div>
-
-                  {/* Watch Status */}
-                  <div className="stagger-in mb-3" style={staggerIndex(2)}>
-                    <StatusSegmentedSelector
-                      value={watchStatus}
-                      contentType={content.contentType}
-                      onValueChange={(newStatus) =>
-                        updateStatusMutation.mutate(newStatus)
-                      }
-                    />
-                  </div>
-
-                  {/* Tabs */}
-                  <Tabs
-                    selectedKey={selectedTab}
-                    onSelectionChange={(key) => setSelectedTab(key as string)}
-                    className="stagger-in mb-6"
-                    style={staggerIndex(3)}
-                  >
-                    <TabList className="flex border-b border-gray-700 mb-4 overflow-x-auto whitespace-nowrap -mx-3 px-3">
-                      <Tab id="overview" className={tabClass}>
-                        Overview
-                        {tabIndicator}
-                      </Tab>
-                      {content.contentType === "tv" && (
-                        <Tab id="episodes" className={tabClass}>
-                          Episodes
-                          {tabIndicator}
-                        </Tab>
-                      )}
-                      <Tab id="cast" className={tabClass}>
-                        Cast
-                        {tabIndicator}
-                      </Tab>
-                      <Tab id="lists" className={tabClass}>
-                        Lists
-                        {tabIndicator}
-                      </Tab>
-                      {content.contentType === "tv" && !!watchStatus && (
-                        <Tab id="schedule" className={tabClass}>
-                          Schedule
-                          {tabIndicator}
-                        </Tab>
-                      )}
-                    </TabList>
-
-                    <TabPanel
-                      id="overview"
-                      className="focus:outline-none animate-fade-in"
-                    >
-                      {/* Overview */}
-                      {content.overview && (
-                        <div className="mb-6">
-                          <h3 className="text-lg font-semibold text-gray-100 mb-2">
-                            Overview
-                          </h3>
-                          <p className="text-gray-300 leading-relaxed text-sm sm:text-base">
-                            {content.overview}
-                          </p>
-                        </div>
-                      )}
-
-                      {/* Genres */}
-                      {detailedContent?.genres &&
-                        detailedContent.genres.length > 0 && (
-                          <div className="mb-6">
-                            <h3 className="text-lg font-semibold text-gray-100 mb-2">
-                              Genres
-                            </h3>
-                            <div className="flex flex-wrap gap-2">
-                              {detailedContent.genres.map((genre) => (
-                                <Badge key={genre.id} variant="genre" size="sm">
-                                  {genre.name}
-                                </Badge>
-                              ))}
-                            </div>
-                          </div>
-                        )}
-
-                      {/* Streaming */}
-                      {(!streamingPreferences?.country || !streamingLoading) && (
-                        <div className="mb-6">
-                          <h3 className="text-lg font-semibold text-gray-100 mb-2">
-                            Streaming
-                          </h3>
-                          {!streamingPreferences?.country ? (
-                            <div className="p-4 border border-gray-700 rounded-lg bg-gray-800/50">
-                              <p className="text-sm text-gray-300 mb-3">
-                                Set up your streaming preferences to see where
-                                this content is available.
-                              </p>
-                              <Link
-                                href="/profile#streaming"
-                                className="inline-flex items-center gap-2 px-3 py-2 text-sm font-medium text-red-400 hover:text-red-300 border border-red-500/50 hover:border-red-500 rounded-md transition-colors"
-                              >
-                                <Tv className="w-4 h-4" />
-                                Configure Streaming Settings
-                              </Link>
-                            </div>
-                          ) : streamingLoading ? (
-                            <LoadingSpinner text="Loading streaming providers..." />
-                          ) : !contentStreaming?.flatrate &&
-                            !contentStreaming?.ads ? (
-                            <p className="text-sm text-gray-400">
-                              No streaming providers found for{" "}
-                              {streamingPreferences.country.toUpperCase()}.
-                            </p>
-                          ) : (
-                            <div className="flex flex-wrap gap-3">
-                              {(() => {
-                                // Get subscribed provider IDs
-                                const subscribedProviders = (
-                                  (streamingPreferences?.providers as UserStreamingProvider[]) ||
-                                  []
-                                )
-                                  .filter(
-                                    (provider: UserStreamingProvider) =>
-                                      provider.region ===
-                                      streamingPreferences.country?.toUpperCase(),
-                                  )
-                                  .map(
-                                    (provider: UserStreamingProvider) =>
-                                      provider.id,
-                                  );
-
-                                // Combine and deduplicate providers
-                                const allProviders = [
-                                  ...(contentStreaming?.flatrate || []),
-                                  ...(contentStreaming?.ads || []),
-                                ];
-
-                                // Remove duplicates based on provider_id
-                                const uniqueProviders = allProviders.filter(
-                                  (provider, index, self) =>
-                                    index ===
-                                    self.findIndex(
-                                      (p) =>
-                                        p.provider_id === provider.provider_id,
-                                    ),
-                                );
-
-                                // Sort providers: subscribed first, then others
-                                const sortedProviders = uniqueProviders.sort(
-                                  (a, b) => {
-                                    const aIsSubscribed =
-                                      subscribedProviders.includes(a.provider_id);
-                                    const bIsSubscribed =
-                                      subscribedProviders.includes(b.provider_id);
-
-                                    if (aIsSubscribed && !bIsSubscribed)
-                                      return -1;
-                                    if (!aIsSubscribed && bIsSubscribed) return 1;
-                                    return 0;
-                                  },
-                                );
-
-                                return sortedProviders.map((p) => {
-                                  const isSubscribed =
-                                    subscribedProviders.includes(p.provider_id);
-                                  const logoUrl = getImageUrl(p.logo_path, "w92");
-                                  return (
-                                    <div
-                                      key={`${p.provider_id}`}
-                                      className={`flex items-center gap-2 px-3 py-2 rounded-md border text-sm ${
-                                        isSubscribed
-                                          ? "border-red-500/50 bg-red-500/10 text-red-300"
-                                          : "border-gray-700 text-gray-300 opacity-60"
-                                      }`}
-                                    >
-                                      {logoUrl ? (
-                                        <Image
-                                          src={logoUrl}
-                                          alt={p.provider_name}
-                                          width={24}
-                                          height={24}
-                                          className="w-6 h-6 rounded"
-                                        />
-                                      ) : (
-                                        <div className="w-6 h-6 bg-gray-800 rounded" />
-                                      )}
-                                      <span>{p.provider_name}</span>
-                                    </div>
-                                  );
-                                });
-                              })()}
-                            </div>
+                            <div className="w-6 h-6 bg-gray-800 rounded" />
                           )}
+                          <span>{p.provider_name}</span>
                         </div>
-                      )}
-
-                      {/* Attribution */}
-                      <div className="mb-6">
-                        <h3 className="text-lg font-semibold text-gray-100 mb-2">
-                          Powered By
-                        </h3>
-                        <div className="flex flex-wrap gap-4">
-                          <Image
-                            src="/tmdb.svg"
-                            alt="TMDB"
-                            width={96}
-                            height={24}
-                          />
-                          <Image
-                            src="/justwatch.svg"
-                            alt="JustWatch"
-                            width={96}
-                            height={24}
-                          />
-                        </div>
-                      </div>
-                    </TabPanel>
-
-                    <TabPanel
-                      id="cast"
-                      className="focus:outline-none animate-fade-in"
-                    >
-                      <CastTab
-                        contentType={content.contentType}
-                        contentId={content.tmdbId}
-                      />
-                    </TabPanel>
-
-                    {content.contentType === "tv" && (
-                      <TabPanel
-                        id="episodes"
-                        className="focus:outline-none animate-fade-in"
-                      >
-                        {!detailedContent ? (
-                          <LoadingSpinner text="Loading show details..." />
-                        ) : (
-                          <EpisodeTracker
-                            tvShowId={content.tmdbId}
-                            tvShowDetails={detailedContent as TMDBTVShowDetails}
-                            onShowStatusChanged={(status) => {
-                              setWatchStatus(status);
-                              onShowStatusChanged?.(status);
-                            }}
-                          />
-                        )}
-                      </TabPanel>
-                    )}
-
-                    {content.contentType === "tv" && !!watchStatus && (
-                      <TabPanel
-                        id="schedule"
-                        className="focus:outline-none animate-fade-in"
-                      >
-                        <ScheduleManager
-                          tmdbId={content.tmdbId}
-                          watchStatus={watchStatus}
-                        />
-                      </TabPanel>
-                    )}
-
-                    <TabPanel
-                      id="lists"
-                      className="focus:outline-none animate-fade-in"
-                    >
-                      <ListSelector
-                        contentType={content.contentType}
-                        contentId={content.tmdbId}
-                        currentListId={currentListId}
-                        onInclusionChange={onInclusionChange}
-                      />
-                    </TabPanel>
-                  </Tabs>
+                      );
+                    });
+                  })()}
                 </div>
-              </div>
+              )}
+            </div>
+          )}
+
+          {/* Attribution */}
+          <div className="mb-6">
+            <h3 className="text-lg font-semibold text-gray-100 mb-2">
+              Powered By
+            </h3>
+            <div className="flex flex-wrap gap-4">
+              <Image
+                src="/tmdb.svg"
+                alt="TMDB"
+                width={96}
+                height={24}
+              />
+              <Image
+                src="/justwatch.svg"
+                alt="JustWatch"
+                width={96}
+                height={24}
+              />
             </div>
           </div>
-        </Dialog>
-      </Modal>
-    </ModalOverlay>
+        </TabPanel>
+
+        <TabPanel
+          id="cast"
+          className="focus:outline-none animate-fade-in"
+        >
+          <CastTab
+            contentType={content.contentType}
+            contentId={content.tmdbId}
+          />
+        </TabPanel>
+
+        {content.contentType === "tv" && (
+          <TabPanel
+            id="episodes"
+            className="focus:outline-none animate-fade-in"
+          >
+            {!detailedContent ? (
+              <LoadingSpinner text="Loading show details..." />
+            ) : (
+              <EpisodeTracker
+                tvShowId={content.tmdbId}
+                tvShowDetails={detailedContent as TMDBTVShowDetails}
+                onShowStatusChanged={(status) => {
+                  setWatchStatus(status);
+                  onShowStatusChanged?.(status);
+                }}
+              />
+            )}
+          </TabPanel>
+        )}
+
+        {content.contentType === "tv" && !!watchStatus && (
+          <TabPanel
+            id="schedule"
+            className="focus:outline-none animate-fade-in"
+          >
+            <ScheduleManager
+              tmdbId={content.tmdbId}
+              watchStatus={watchStatus}
+            />
+          </TabPanel>
+        )}
+
+        <TabPanel
+          id="lists"
+          className="focus:outline-none animate-fade-in"
+        >
+          <ListSelector
+            contentType={content.contentType}
+            contentId={content.tmdbId}
+            currentListId={currentListId}
+            onInclusionChange={onInclusionChange}
+          />
+        </TabPanel>
+      </Tabs>
+    </ContentDetailsFrame>
   );
 }
```

Create `src/components/content/PublicContentDetails.tsx`:

```tsx
"use client";

import { Eye, Plus } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";

import type { TMDBContent } from "@/lib/content-status/types";

import { Button } from "../ui/Button";
import { ContentDetailsFrame, staggerIndex } from "./ContentDetailsFrame";
import { OPEN_PARAM, openParamFor } from "./openParam";

interface PublicContentDetailsProps {
  content: TMDBContent;
  isOpen: boolean;
  onClose: () => void;
}

/**
 * A title's details for signed-out visitors. Makes no requests, because the
 * routes behind the full dialog need a session.
 */
export function PublicContentDetails({
  content,
  isOpen,
  onClose,
}: PublicContentDetailsProps) {
  const pathname = usePathname();
  const params = new URLSearchParams(useSearchParams());
  params.set(OPEN_PARAM, openParamFor(content));
  const signInHref = `/auth?redirect=${encodeURIComponent(`${pathname}?${params}`)}`;

  return (
    <ContentDetailsFrame
      content={content}
      isOpen={isOpen}
      onClose={onClose}
      fitContent
    >
      <div className="stagger-in mb-7" style={staggerIndex(2)}>
        <div className="flex gap-2 max-sm:*:flex-1">
          <Button asChild>
            <Link href={signInHref}>
              <Eye aria-hidden="true" className="mr-2 h-4 w-4" />
              Track this
            </Link>
          </Button>
          <Button variant="outline" asChild>
            <Link href={signInHref}>
              <Plus aria-hidden="true" className="mr-2 h-4 w-4" />
              Add to a list
            </Link>
          </Button>
        </div>
        <p className="mt-2.5 text-sm text-gray-400">
          You&apos;ll need to{" "}
          <Link
            href={signInHref}
            className="font-medium text-red-400 hover:text-red-300"
          >
            sign in
          </Link>{" "}
          first.
        </p>
      </div>

      <div className="stagger-in" style={staggerIndex(3)}>
        {content.overview && (
          <>
            <h3 className="mb-2 text-lg font-semibold text-gray-100">
              Overview
            </h3>
            <p className="mb-6 text-sm leading-relaxed text-gray-300 sm:text-base">
              {content.overview}
            </p>
          </>
        )}
        <h3 className="mb-2 text-lg font-semibold text-gray-100">Powered By</h3>
        <Image src="/tmdb.svg" alt="TMDB" width={96} height={24} />
      </div>
    </ContentDetailsFrame>
  );
}
```

Create `src/components/content/openParam.ts`:

```ts
import type { TMDBContent } from "@/lib/content-status/types";

/** Names the title to open when a list loads, as in `?open=tv-95396`. */
export const OPEN_PARAM = "open";

export function openParamFor({
  contentType,
  tmdbId,
}: Pick<TMDBContent, "contentType" | "tmdbId">): string {
  return `${contentType}-${tmdbId}`;
}
```

- [ ] **Step 4: Run the tests and typecheck**

Run: `pnpm exec vitest run src/components/content && pnpm typecheck`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src
git commit -m "feat: show title details to signed-out visitors

Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"
```

---

### Task 3: Closing panel, navigation and sign-up link

Three small, separate pieces the page needs. `AppShell` loses its unused `selected` prop, because a page under a layout cannot set it; `NavSelection` replaces it.

**Files:**
- Create: `src/components/lists/StartYourOwnList.test.tsx`, `src/components/lists/StartYourOwnList.tsx`, `src/components/shell/NavSelection.tsx`
- Modify: `docs/auth/overview.md`, `src/components/auth/AuthPageClient.test.tsx`, `src/components/auth/AuthPageClient.tsx`, `src/components/shell/AppShell.test.tsx`, `src/components/shell/AppShell.tsx`

**Interfaces:**
- Consumes: nothing from other tasks.
- Produces:
  - `<StartYourOwnList posterPaths={string[]} />`
  - `<NavSelection selected={NavKey | null} />`
  - `/auth?mode=register` opens on creating an account

- [ ] **Step 1: Write the failing tests**

Change `src/components/auth/AuthPageClient.test.tsx`:

```diff
@@ -145,2 +145,14 @@ describe("AuthPageClient after signing in", () => {
   });
 });
+
+describe("AuthPageClient mode", () => {
+  it.each([
+    ["mode=register", "Create Account with Passkey"],
+    ["mode=other", "Sign In with Passkey"],
+    ["", "Sign In with Passkey"],
+  ])("with ?%s offers %s", async (search, name) => {
+    query.current = search;
+    render(<AuthPageClient />);
+    expect(await screen.findByRole("button", { name })).toBeInTheDocument();
+  });
+});
```

Create `src/components/lists/StartYourOwnList.test.tsx`:

```tsx
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { StartYourOwnList } from "./StartYourOwnList";

const paths = ["/1.jpg", "/2.jpg", "/3.jpg", "/4.jpg", "/5.jpg", "/6.jpg"];
const posters = (container: HTMLElement) => container.querySelectorAll("img");

describe("StartYourOwnList", () => {
  it("leads to creating an account, then to their lists", () => {
    render(<StartYourOwnList posterPaths={paths} />);
    expect(
      screen.getByRole("link", { name: "Create Your Own List" }),
    ).toHaveAttribute("href", "/auth?mode=register&redirect=%2Flists");
  });

  it.each([
    [0, 0],
    [2, 0],
    [3, 3],
    [4, 4],
    [6, 5],
  ])("with %i posters fans out %i", (available, shown) => {
    const { container } = render(
      <StartYourOwnList posterPaths={paths.slice(0, available)} />,
    );
    expect(posters(container)).toHaveLength(shown);
  });

  it("puts the first poster in the middle and hides them all from screen readers", () => {
    const { container } = render(<StartYourOwnList posterPaths={paths} />);
    expect(posters(container)[2]!.src).toContain("1.jpg");
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
  });
});
```

Change `src/components/shell/AppShell.test.tsx`:

```diff
@@ -7,4 +7,5 @@ import { useAuth } from "@/components/providers/AuthProvider";
 
 import { AppShell } from "./AppShell";
+import { NavSelection } from "./NavSelection";
 
 vi.mock("next/navigation", () => ({
@@ -89,15 +90,19 @@ describe("AppShell", () => {
   });
 
-  it("can be told to mark nothing", () => {
+  it("lets a page mark nothing, only while it is shown", () => {
     at("/lists/abc");
-    render(
-      <AppShell user={alice} selected={null}>
-        Page
+    const { rerender } = render(
+      <AppShell user={alice}>
+        <NavSelection selected={null} />
       </AppShell>,
     );
-
     expect(
       screen.queryByRole("link", { current: "page" }),
     ).not.toBeInTheDocument();
+
+    rerender(<AppShell user={alice}>Another list</AppShell>);
+    expect(
+      screen.getAllByRole("link", { current: "page" })[0],
+    ).toHaveAccessibleName("Lists");
   });
```

- [ ] **Step 2: Run them and see them fail**

Run: `pnpm exec vitest run src/components/lists/StartYourOwnList.test.tsx src/components/shell src/components/auth`
Expected: FAIL. `./StartYourOwnList` and `./NavSelection` cannot be found, and the `mode=register` case fails.

- [ ] **Step 3: Implement**

Change `src/components/auth/AuthPageClient.tsx`:

```diff
@@ -40,5 +40,7 @@ function AuthPageContent() {
   const redirectTo = safeRedirect(searchParams.get("redirect"));
 
-  const [mode, setMode] = useState<AuthMode>("signin");
+  const [mode, setMode] = useState<AuthMode>(
+    searchParams.get("mode") === "register" ? "register" : "signin",
+  );
   const [username, setUsername] = useState("");
   const [loading, setLoading] = useState(true);
```

Create `src/components/lists/StartYourOwnList.tsx`:

```tsx
import Link from "next/link";

import { PosterImage } from "@/components/content/PosterImage";
import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/utils";

/** Left to right: the first poster in front, the rest spreading outwards. */
const FAN_ORDER = [4, 1, 0, 2, 3];

/** Closes a public list for signed-out visitors. */
export function StartYourOwnList({ posterPaths }: { posterPaths: string[] }) {
  const fan = FAN_ORDER.flatMap((i) => posterPaths[i] ?? []);

  return (
    <section className="mt-10 flex flex-col overflow-hidden rounded-2xl border border-gray-800 bg-gray-900 md:mt-14 lg:flex-row">
      <div
        className={cn(
          "flex min-w-0 flex-1 flex-col gap-6 px-6 pt-7 sm:px-10 sm:pt-10 lg:p-14 lg:pr-6",
          fan.length < 3 && "pb-7 sm:pb-10",
        )}
      >
        <div>
          <h2 className="max-w-[14em] text-[1.625rem] leading-tight font-bold text-balance text-white lg:text-4xl lg:leading-tight">
            Keep a list like this with your friends
          </h2>
          <p className="mt-2 text-gray-300 lg:mt-3">
            WatchThis is a shared movie and TV tracker.
          </p>
        </div>
        <Button className="sm:self-start" asChild>
          <Link href="/auth?mode=register&redirect=%2Flists">
            Create Your Own List
          </Link>
        </Button>
      </div>
      {fan.length >= 3 && (
        <div
          aria-hidden="true"
          className="relative isolate h-44 [--w:120px] lg:h-auto lg:min-h-68 lg:flex-[1.4] lg:[--w:168px]"
        >
          {fan.map((posterPath, i) => {
            const turn = i - (fan.length - 1) / 2;
            return (
              <div
                key={posterPath}
                className="absolute top-8 left-1/2 aspect-2/3 w-(--w) overflow-hidden rounded-xl bg-gray-700 shadow-xl ring-1 ring-gray-900 lg:top-16"
                style={{
                  transform: `translate(calc(var(--w) * ${turn * 0.5 - 0.5}), ${turn * turn * 9}px) rotate(${turn * 7}deg)`,
                  zIndex: 3 - Math.floor(Math.abs(turn)),
                }}
              >
                <PosterImage
                  posterPath={posterPath}
                  title=""
                  className="h-full w-full object-cover"
                />
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
```

Change `src/components/shell/AppShell.tsx`:

```diff
@@ -3,5 +3,5 @@
 import Link from "next/link";
 import { usePathname, useSearchParams } from "next/navigation";
-import { Suspense, useEffect, useRef } from "react";
+import { Suspense, useEffect, useRef, useState } from "react";
 
 import { useAuth } from "@/components/providers/AuthProvider";
@@ -12,4 +12,5 @@ import { cn } from "@/lib/utils";
 
 import { NAV_ITEMS, type NavKey, navKeyFor } from "./nav";
+import { NavSelectionContext, type Selection } from "./NavSelection";
 import { BAR, TopBar } from "./TopBar";
 
@@ -22,16 +23,11 @@ interface AppShellProps {
   /** The user the server rendered this page for. */
   user: User | null;
-  /** Replaces the item worked out from the path. Null selects none. */
-  selected?: NavKey | null;
   children: React.ReactNode;
 }
 
-export function AppShell({
-  user: serverUser,
-  selected,
-  children,
-}: AppShellProps) {
+export function AppShell({ user: serverUser, children }: AppShellProps) {
   const { user: contextUser, loading, error, refreshSession } = useAuth();
   const pathname = usePathname();
+  const [selected, setSelected] = useState<Selection>();
 
   // A check that is running or failed says nothing about who is signed in.
@@ -53,5 +49,5 @@ export function AppShell({
   // One tree for both, so signing out does not remount the page.
   return (
-    <>
+    <NavSelectionContext value={setSelected}>
       <TopBar
         homeHref={user ? "/dashboard" : "/"}
@@ -75,5 +71,5 @@ export function AppShell({
       </div>
       {user && <TabBar current={current} />}
-    </>
+    </NavSelectionContext>
   );
 }
```

Create `src/components/shell/NavSelection.tsx`:

```tsx
"use client";

import { createContext, useContext, useEffect } from "react";

import type { NavKey } from "./nav";

/** Undefined leaves the choice to the path. */
export type Selection = NavKey | null | undefined;

export const NavSelectionContext = createContext<(selected: Selection) => void>(
  () => {},
);

/** Lets a page choose its navigation item, which is otherwise worked out from the path. */
export function NavSelection({ selected }: { selected: NavKey | null }) {
  const select = useContext(NavSelectionContext);

  useEffect(() => {
    select(selected);
    return () => select(undefined);
  }, [select, selected]);

  return null;
}
```

- [ ] **Step 4: Run the tests and typecheck**

Run: `pnpm exec vitest run src/components/lists/StartYourOwnList.test.tsx src/components/shell src/components/auth && pnpm typecheck`
Expected: PASS.

- [ ] **Step 5: Update the docs**

Change `docs/auth/overview.md`:

```diff
@@ -168,4 +168,6 @@ When a request made from the browser fails with `unauthenticated` or `invalidSes
 `/auth?redirect=<path>` returns someone to the page they came from. The value is untrusted, so anything that navigates to it goes through [safeRedirect](../../src/lib/auth/safe-redirect.ts), which allows only paths on this site and otherwise uses `/dashboard`.
 
+`/auth?mode=register` opens on creating an account instead of signing in.
+
 ## Authenticated Pages and Client Session Hydration
```

- [ ] **Step 6: Commit**

```bash
git add src docs
git commit -m "feat: add the pieces a public list page needs

Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"
```

---

### Task 4: Open the page

**Files:**
- Create: `src/app/(authenticated)/(shell)/lists/[id]/page.test.tsx`, `src/app/robots.test.ts`
- Modify: `docs/architecture/routing-and-rendering.md`, `docs/domain/lists.md`, `src/app/(authenticated)/(shell)/lists/[id]/page.tsx`, `src/app/(authenticated)/requireUser.test.tsx`, `src/app/robots.ts`, `src/components/lists/ListFilters.test.tsx`, `src/components/lists/ListFilters.tsx`, `src/components/lists/ListHeader.test.tsx`, `src/components/lists/ListHeader.tsx`, `src/components/lists/ListItems.test.tsx`, `src/components/lists/ListItems.tsx`

**Interfaces:**
- Consumes: everything from Tasks 1 to 3.
- Produces: the finished page, its metadata, and `robots.txt` without `/lists`.

- [ ] **Step 1: Write the failing tests**

Create `src/app/(authenticated)/(shell)/lists/[id]/page.test.tsx`:

```tsx
import { render, screen } from "@testing-library/react";
import { notFound, redirect } from "next/navigation";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { getSessionUser } from "@/lib/auth/session-user";
import { getList } from "@/lib/lists/service";

import ListDetailsPage, { generateMetadata } from "./page";

vi.mock("next/navigation", () => ({ notFound: vi.fn(), redirect: vi.fn() }));
vi.mock("@/lib/auth/session-user", () => ({ getSessionUser: vi.fn() }));
vi.mock("@/lib/db", () => ({}));
vi.mock("@/lib/lists/service", () => ({ getList: vi.fn() }));
vi.mock("@/components/lists/ListHeader", () => ({
  default: () => <p>Member header</p>,
}));
vi.mock("@/components/lists/ListFilters", () => ({
  ListFilters: ({ showStatus }: { showStatus: boolean }) => (
    <p>{showStatus ? "Status filter" : "Sort only"}</p>
  ),
}));
vi.mock("@/components/lists/ListItems", () => ({
  default: ({ access }: { access: string }) => <p>Items for {access}</p>,
}));
vi.mock("@/components/lists/ListRecommendations", () => ({
  default: () => <p>Recommendations</p>,
}));

const publicList = {
  name: "Friday movie night",
  description: "One pick each.",
  listType: "mixed",
  itemCount: 24,
  ownerUsername: "harper",
};
const memberList = {
  ...publicList,
  id: "l1",
  isPublic: false,
  isArchived: false,
};

const params = Promise.resolve({ id: "l1" });
const show = async () =>
  render(
    await ListDetailsPage({ params, searchParams: Promise.resolve({}) }),
  );
const as = (user: { id: string } | null, list: unknown) => {
  vi.mocked(getSessionUser).mockResolvedValue(user as never);
  vi.mocked(getList).mockResolvedValue(list as never);
};

beforeEach(() => {
  vi.mocked(redirect).mockImplementation((url) => {
    throw new Error(`redirect ${url}`);
  });
  vi.mocked(notFound).mockImplementation(() => {
    throw new Error("not found");
  });
});

describe("ListDetailsPage", () => {
  it("shows a public list to someone signed out", async () => {
    as(null, { ...publicList, access: "anonymous" });
    await show();

    expect(getList).toHaveBeenCalledWith(null, "l1");
    expect(screen.getByText("harper")).toBeInTheDocument();
    expect(screen.getByText("Sort only")).toBeInTheDocument();
    expect(
      screen.getByText("Items for anonymous")
    ).toBeInTheDocument();
    expect(screen.queryByText("Recommendations")).not.toBeInTheDocument();
  });

  it("shows a visitor their own status filter, but no member controls", async () => {
    as({ id: "u1" }, { ...publicList, access: "visitor" });
    await show();

    expect(screen.getByText("Status filter")).toBeInTheDocument();
    expect(screen.queryByText("Member header")).not.toBeInTheDocument();
    expect(screen.queryByText("Recommendations")).not.toBeInTheDocument();
  });

  it("shows a member everything", async () => {
    as({ id: "u1" }, { ...memberList, access: "viewer" });
    await show();

    expect(screen.getByText("Member header")).toBeInTheDocument();
    expect(screen.getByText("Recommendations")).toBeInTheDocument();
  });

  it("sends someone signed out to sign in when they may not see the list", async () => {
    as(null, "notFound");
    await expect(show()).rejects.toThrow("redirect /auth?redirect=%2Flists%2Fl1");
  });

  it("tells someone signed in that it was not found", async () => {
    as({ id: "u1" }, "notFound");
    await expect(show()).rejects.toThrow("not found");
  });
});

describe("list metadata", () => {
  const noindex = { index: false, follow: false };

  it("describes a public list, but keeps it out of search", async () => {
    as(null, { ...publicList, access: "anonymous" });
    await expect(generateMetadata({ params })).resolves.toMatchObject({
      title: "Friday movie night | WatchThis",
      description: "A list by harper • 24 items",
      robots: noindex,
    });
  });

  it.each([
    ["no access", null, "notFound"],
    ["a member", { id: "u1" }, { ...memberList, access: "owner" }],
  ])("never names a private list, for %s", async (_who, user, list) => {
    as(user, list);
    await expect(generateMetadata({ params })).resolves.toEqual({
      robots: noindex,
    });
  });
});
```

Change `src/app/(authenticated)/requireUser.test.tsx`:

```diff
@@ -7,4 +7,5 @@ import { beforeEach, describe, expect, it, vi } from "vitest";
 
 import { getCurrentUser } from "@/lib/auth/webauthn";
+import { getList } from "@/lib/lists/service";
 
 import ActivityPage from "./(shell)/activity/page";
@@ -131,4 +132,6 @@ describe("authenticated pages with no session", () => {
   beforeEach(() => {
     (getCurrentUser as any).mockResolvedValue(null);
+    // What a private list and a missing one both look like.
+    (getList as any).mockResolvedValue("notFound");
   });
```

Create `src/app/robots.test.ts`:

```ts
import { expect, it } from "vitest";

import robots from "./robots";

// A crawler that may not load a page never sees that page's noindex.
it("lets crawlers load public lists", () => {
  const [rules] = [robots().rules].flat();
  expect(rules!.disallow).toContain("/dashboard");
  expect(rules!.disallow).not.toContain("/lists");
});
```

Change `src/components/lists/ListFilters.test.tsx`:

```diff
@@ -69,4 +69,13 @@ describe("ListFilters", () => {
   });
 
+  it("leaves a signed-out visitor only the sort control, with its label", () => {
+    (useSearchParams as any).mockReturnValue(new URLSearchParams());
+
+    render(<ListFilters listType="mixed" showStatus={false} />);
+
+    expect(screen.queryByTestId("status-selector")).not.toBeInTheDocument();
+    expect(screen.getByText("Oldest first")).not.toHaveClass("sr-only");
+  });
+
   it("updates sort order when button is clicked", async () => {
     const user = userEvent.setup();
```

Change `src/components/lists/ListHeader.test.tsx`:

```diff
@@ -118,5 +118,5 @@ describe("ListHeader", () => {
   });
 
-  it("gives a member no owner controls", async () => {
+  it("gives someone who can only view no owner controls or Add Content", async () => {
     const user = userEvent.setup();
     render(
@@ -127,4 +127,7 @@ describe("ListHeader", () => {
 
     expect(screen.queryByText("Owner controls")).not.toBeInTheDocument();
+    expect(
+      screen.queryByRole("button", { name: "Add Content" }),
+    ).not.toBeInTheDocument();
   });
```

Change `src/components/lists/ListItems.test.tsx`:

```diff
@@ -22,6 +22,8 @@ vi.mock("@/lib/lists/service", () => ({
 
 vi.mock("./ListItemWrapper", () => ({
-  ListItemWrapper: ({ content }: any) => (
-    <div data-testid="list-item">{content.title}</div>
+  ListItemWrapper: ({ content, readOnly }: any) => (
+    <div data-testid="list-item" data-read-only={readOnly}>
+      {content.title}
+    </div>
   ),
 }));
@@ -38,15 +40,72 @@ describe("ListItems", () => {
   });
 
-  it("returns null if user not found", async () => {
+  const items = [
+    {
+      listItemId: "i1",
+      createdAt: "2023-01-01",
+      tmdbId: 100,
+      contentType: "movie",
+      title: "Movie 1",
+      posterPath: "/1.jpg",
+    },
+    {
+      listItemId: "i2",
+      createdAt: "2023-01-02",
+      tmdbId: 101,
+      contentType: "tv",
+      title: "Show 1",
+      posterPath: null,
+    },
+  ];
+
+  it("gives a signed-out visitor read-only cards and the closing panel", async () => {
     (getCurrentUser as any).mockResolvedValue(null);
-    const result = await ListItems({ listId: "list-1" });
-    expect(result).toBeNull();
+    (getListItems as any).mockResolvedValue({ items });
+
+    render(await ListItems({ listId: "list-1", access: "anonymous" }));
+
+    expect(getListItems).toHaveBeenCalledWith(
+      null,
+      "list-1",
+      undefined,
+      undefined,
+    );
+    for (const card of screen.getAllByTestId("list-item")) {
+      expect(card).toHaveAttribute("data-read-only", "true");
+    }
+    expect(
+      screen.getByRole("link", { name: "Create Your Own List" }),
+    ).toBeInTheDocument();
   });
 
+  it("gives a signed-in visitor normal cards and no panel", async () => {
+    (getListItems as any).mockResolvedValue({ items });
+
+    render(await ListItems({ listId: "list-1", access: "visitor" }));
+
+    expect(screen.getAllByTestId("list-item")[0]).toHaveAttribute(
+      "data-read-only",
+      "false",
+    );
+    expect(screen.queryByRole("link")).not.toBeInTheDocument();
+  });
+
+  it.each(["viewer", "visitor", "anonymous"] as const)(
+    "offers %s nothing to add to an empty list",
+    async (access) => {
+      (getListItems as any).mockResolvedValue({ items: [] });
+
+      render(await ListItems({ listId: "list-1", access }));
+
+      expect(screen.getByText("Nothing here")).toBeInTheDocument();
+      expect(screen.queryByText("Add Content")).not.toBeInTheDocument();
+    },
+  );
+
   it("renders error message if getListItems returns notFound", async () => {
     (getListItems as any).mockResolvedValue("notFound");
 
     // Call component function directly or render result
-    const result = await ListItems({ listId: "list-1" });
+    const result = await ListItems({ listId: "list-1", access: "owner" });
     render(result);
 
@@ -57,5 +116,5 @@ describe("ListItems", () => {
     (getListItems as any).mockResolvedValue({ items: [] });
 
-    const result = await ListItems({ listId: "list-1" });
+    const result = await ListItems({ listId: "list-1", access: "owner" });
     render(result);
 
@@ -64,37 +123,9 @@ describe("ListItems", () => {
   });
 
-  it("renders items when found", async () => {
-    const items = [
-      {
-        listItemId: "item-1",
-        createdAt: "2023-01-01",
-        id: 100,
-        title: "Movie 1",
-        contentType: "movie",
-      },
-      {
-        listItemId: "item-2",
-        createdAt: "2023-01-02",
-        id: 101,
-        title: "Show 1",
-        contentType: "tv",
-      },
-    ];
-    (getListItems as any).mockResolvedValue({ items });
-
-    const result = await ListItems({ listId: "list-1" });
-    render(result);
-
-    const renderedItems = screen.getAllByTestId("list-item");
-    expect(renderedItems).toHaveLength(2);
-    expect(renderedItems[0]).toHaveTextContent("Movie 1");
-    expect(renderedItems[1]).toHaveTextContent("Show 1");
-  });
-
   it("passes filters to getListItems", async () => {
     (getListItems as any).mockResolvedValue({ items: [] });
 
     await ListItems({
-      listId: "list-1",
+      listId: "list-1", access: "owner",
       watchStatus: ["planning"],
       sortOrder: "descending",
```

- [ ] **Step 2: Run them and see them fail**

Run: `pnpm exec vitest run src/components/lists src/app`
Expected: FAIL. The new page and robots tests fail, and so do the new `ListItems`, `ListFilters` and `ListHeader` cases.

- [ ] **Step 3: Implement**

Change `src/app/(authenticated)/(shell)/lists/[id]/page.tsx`:

```diff
@@ -1,4 +1,5 @@
+import type { Metadata } from "next";
 import { notFound } from "next/navigation";
-import { Suspense } from "react";
+import { cache, Suspense } from "react";
 
 import { PosterGrid } from "@/components/content/PosterGrid";
@@ -8,4 +9,6 @@ import ListItems from "@/components/lists/ListItems";
 import ListRecommendations from "@/components/lists/ListRecommendations";
 import { PublicListHeader } from "@/components/lists/PublicListHeader";
+import { NavSelection } from "@/components/shell/NavSelection";
+import { getSessionUser } from "@/lib/auth/session-user";
 import { WatchStatusEnum } from "@/lib/db/schema";
 import { isMemberList } from "@/lib/lists/access";
@@ -24,4 +27,43 @@ interface ListDetailsPageProps {
 }
 
+/** Shared by the page and its metadata, so one render reads the list once. */
+const loadList = cache(async (id: string) => {
+  const user = await getSessionUser();
+  return getList(user?.id ?? null, id);
+});
+
+// A private list's name never goes in here, even for its members.
+export async function generateMetadata({
+  params,
+}: Pick<ListDetailsPageProps, "params">): Promise<Metadata> {
+  const { id } = await params;
+  const robots = { index: false, follow: false };
+
+  const list = await loadList(id);
+  if (list === "notFound" || (isMemberList(list) && !list.isPublic)) {
+    return { robots };
+  }
+
+  const title = `${list.name} | WatchThis`;
+  const description = `A list by ${list.ownerUsername} • ${list.itemCount} ${
+    list.itemCount === 1 ? "item" : "items"
+  }`;
+  // Replacing openGraph drops the site's image, so it is named again.
+  const images = "/opengraph-image";
+  return {
+    title,
+    description,
+    robots,
+    openGraph: {
+      title,
+      description,
+      images,
+      siteName: "WatchThis",
+      type: "website",
+    },
+    twitter: { card: "summary_large_image", title, description, images },
+  };
+}
+
 export default async function ListDetailsPage({
   params,
@@ -32,9 +74,11 @@ export default async function ListDetailsPage({
     await searchParams;
 
-  const user = await requireUser(`/lists/${id}`);
-
-  const list = await getList(user.id, id);
+  const list = await loadList(id);
 
-  if (list === "notFound") return notFound();
+  if (list === "notFound") {
+    // Signing in might give access. Private and unknown lists look the same.
+    await requireUser(`/lists/${id}`);
+    notFound();
+  }
 
   // Parse filters
@@ -62,8 +106,15 @@ export default async function ListDetailsPage({
         <ListHeader initialList={list} />
       ) : (
-        <PublicListHeader list={list} />
+        <>
+          {/* It is not one of their lists. */}
+          <NavSelection selected={null} />
+          <PublicListHeader list={list} />
+        </>
       )}
 
-      <ListFilters listType={list.listType} />
+      <ListFilters
+        listType={list.listType}
+        showStatus={list.access !== "anonymous"}
+      />
 
       <Suspense
@@ -77,4 +128,5 @@ export default async function ListDetailsPage({
         <ListItems
           listId={id}
+          access={list.access}
           watchStatus={watchStatus}
           sortOrder={sortOrder}
```

Change `src/app/robots.ts`:

```diff
@@ -9,4 +9,5 @@ export default function robots(): MetadataRoute.Robots {
         userAgent: "*",
         allow: ["/", "/help/"],
+        // Not /lists: a crawler has to load a public list to see its noindex.
         disallow: [
           "/api/",
@@ -14,5 +15,4 @@ export default function robots(): MetadataRoute.Robots {
           "/auth/",
           "/dashboard",
-          "/lists",
           "/profile",
         ],
```

Change `src/components/lists/ListFilters.tsx`:

```diff
@@ -8,11 +8,17 @@ import { StatusSegmentedSelector } from "@/components/content/StatusSegmentedSel
 import { Button } from "@/components/ui/Button";
 import { useProgressRouter } from "@/hooks/useProgressRouter";
-import { ListTypeEnum,WatchStatusEnum } from "@/lib/db/schema";
+import { ListTypeEnum, WatchStatusEnum } from "@/lib/db/schema";
+import { cn } from "@/lib/utils";
 
 interface ListFiltersProps {
   listType: ListTypeEnum;
+  /** Off for signed-out visitors, who have no watch status. */
+  showStatus?: boolean;
 }
 
-export function ListFilters({ listType }: ListFiltersProps) {
+export function ListFilters({
+  listType,
+  showStatus = true,
+}: ListFiltersProps) {
   const router = useProgressRouter();
   const pathname = usePathname();
@@ -67,19 +73,21 @@ export function ListFilters({ listType }: ListFiltersProps) {
   return (
     <div className="flex flex-row items-center justify-between gap-4 mb-6">
-      <StatusSegmentedSelector
-        value={currentWatchStatuses}
-        onValueChange={handleStatusChange}
-        multiple={true}
-        includeNone={true}
-        size="sm"
-        contentType={contentType}
-      />
+      {showStatus && (
+        <StatusSegmentedSelector
+          value={currentWatchStatuses}
+          onValueChange={handleStatusChange}
+          multiple={true}
+          includeNone={true}
+          size="sm"
+          contentType={contentType}
+        />
+      )}
 
       <Button
         variant="ghost"
         onClick={toggleSortOrder}
-        className="flex-none gap-2 px-3 text-gray-400 sm:px-4"
+        className="ml-auto flex-none gap-2 px-3 text-gray-400 sm:px-4"
       >
-        <span className="sr-only sm:not-sr-only">
+        <span className={cn(showStatus && "sr-only sm:not-sr-only")}>
           {currentSortOrder === "ascending" ? "Oldest first" : "Newest first"}
         </span>
```

Change `src/components/lists/ListHeader.tsx`:

```diff
@@ -70,12 +70,14 @@ export default function ListHeader({ initialList }: ListHeaderProps) {
               Settings
             </Button>
-            <Button
-              onClick={() => router.push("/search")}
-              aria-label="Add Content"
-            >
-              <Plus className="mr-2 h-5 w-5" />
-              Add
-              <span className="ml-1 hidden sm:inline">Content</span>
-            </Button>
+            {list.access !== "viewer" && (
+              <Button
+                onClick={() => router.push("/search")}
+                aria-label="Add Content"
+              >
+                <Plus className="mr-2 h-5 w-5" />
+                Add
+                <span className="ml-1 hidden sm:inline">Content</span>
+              </Button>
+            )}
           </>
         }
```

Change `src/components/lists/ListItems.tsx`:

```diff
@@ -1,3 +1,3 @@
-import { Plus } from "lucide-react";
+import { Film, Plus } from "lucide-react";
 import Link from "next/link";
 
@@ -6,10 +6,13 @@ import { Button } from "@/components/ui/Button";
 import { getSessionUser } from "@/lib/auth/session-user";
 import { WatchStatusEnum } from "@/lib/db/schema";
+import type { ListAccess } from "@/lib/lists/access";
 import { getListItems } from "@/lib/lists/service";
 
 import { ListItemWrapper } from "./ListItemWrapper";
+import { StartYourOwnList } from "./StartYourOwnList";
 
 interface ListItemsProps {
   listId: string;
+  access: ListAccess;
   watchStatus?: (WatchStatusEnum | "none")[];
   sortOrder?: "ascending" | "descending";
@@ -18,4 +21,5 @@ interface ListItemsProps {
 export default async function ListItems({
   listId,
+  access,
   watchStatus,
   sortOrder,
@@ -23,7 +27,10 @@ export default async function ListItems({
   const user = await getSessionUser();
 
-  if (!user) return null;
-
-  const response = await getListItems(user.id, listId, watchStatus, sortOrder);
+  const response = await getListItems(
+    user?.id ?? null,
+    listId,
+    watchStatus,
+    sortOrder,
+  );
 
   if (response === "notFound") {
@@ -35,43 +42,61 @@ export default async function ListItems({
   const { items } = response;
 
-  if (items.length === 0) {
-    return (
-      <div className="text-center py-12">
-        <div className="w-16 h-16 bg-gray-800 rounded-full flex items-center justify-center mx-auto mb-4">
-          <Plus className="h-8 w-8 text-gray-600" />
-        </div>
-        <h3 className="text-xl font-medium text-gray-300 mb-2">
-          No content found
-        </h3>
-        <p className="text-gray-500 mb-6">
-          Try adjusting your filters or add more content
-        </p>
-        <Button asChild>
-          <Link href="/search">
-            <Plus className="h-4 w-4 mr-2" />
-            Add Content
-          </Link>
-        </Button>
-      </div>
-    );
-  }
+  return (
+    <>
+      {items.length === 0 ? (
+        <EmptyList canAdd={access === "owner" || access === "collaborator"} />
+      ) : (
+        <PosterGrid>
+          {items.map((item, index) => {
+            const { listItemId, createdAt, ...contentData } = item;
+            return (
+              <ListItemWrapper
+                key={listItemId}
+                content={contentData}
+                addedDate={createdAt}
+                showAddedDate={true}
+                currentListId={listId}
+                readOnly={access === "anonymous"}
+                openFromUrl
+                className="card-in"
+                style={{ "--i": index } as React.CSSProperties}
+              />
+            );
+          })}
+        </PosterGrid>
+      )}
+      {access === "anonymous" && (
+        <StartYourOwnList
+          posterPaths={items.flatMap(({ posterPath }) => posterPath ?? [])}
+        />
+      )}
+    </>
+  );
+}
 
+function EmptyList({ canAdd }: { canAdd: boolean }) {
+  const Icon = canAdd ? Plus : Film;
   return (
-    <PosterGrid>
-      {items.map((item, index) => {
-        const { listItemId, createdAt, ...contentData } = item;
-        return (
-          <ListItemWrapper
-            key={listItemId}
-            content={contentData}
-            addedDate={createdAt}
-            showAddedDate={true}
-            currentListId={listId}
-            className="card-in"
-            style={{ "--i": index } as React.CSSProperties}
-          />
-        );
-      })}
-    </PosterGrid>
+    <div className="text-center py-12">
+      <div className="w-16 h-16 bg-gray-800 rounded-full flex items-center justify-center mx-auto mb-4">
+        <Icon aria-hidden="true" className="h-8 w-8 text-gray-600" />
+      </div>
+      <h3 className="text-xl font-medium text-gray-300 mb-2">
+        {canAdd ? "No content found" : "Nothing here"}
+      </h3>
+      {canAdd && (
+        <>
+          <p className="text-gray-500 mb-6">
+            Try adjusting your filters or add more content
+          </p>
+          <Button asChild>
+            <Link href="/search">
+              <Plus className="h-4 w-4 mr-2" />
+              Add Content
+            </Link>
+          </Button>
+        </>
+      )}
+    </div>
   );
 }
```

- [ ] **Step 4: Run the tests and typecheck**

Run: `pnpm exec vitest run src/components/lists src/app && pnpm typecheck`
Expected: PASS.

- [ ] **Step 5: Update the docs**

Change `docs/architecture/routing-and-rendering.md`:

```diff
@@ -6,5 +6,5 @@ WatchThis uses the Next.js App Router with route groups to separate public and a
 
 - **Public**: `src/app/(public)` contains public routes and layout.
-- **Authenticated**: `src/app/(authenticated)` contains protected pages, each guarded by `requireUser`.
+- **Authenticated**: `src/app/(authenticated)` contains protected pages, each guarded by `requireUser`. A public list is the exception: `/lists/[id]` renders it for anyone, and calls `requireUser` only when the list is not available.
 - **Shell**: `src/app/(authenticated)/(shell)` contains the pages with the app's navigation. The Series Finale story is full screen, so it sits outside.
 
@@ -27,5 +27,5 @@ There are two distinct enforcement layers:
 - **Page protection** is enforced during each authenticated page's server render by `requireUser(pathname)`, which redirects to `/auth?redirect=<path>`. If the session expires while a page is open, `AuthProvider` refreshes the route so the same check runs.
 
-The shell layout reads the same session to draw the navigation, but it never redirects: guarding stays with the page, and a page readable without an account would get the signed-out bar. Both read the session through `getSessionUser`, which is wrapped in React's `cache`, so one render does one lookup.
+The shell layout reads the same session to draw the navigation, but it never redirects: guarding stays with the page, and a public list opened without an account gets the signed-out bar. A page can override which navigation item is marked by rendering [NavSelection](../../src/components/shell/NavSelection.tsx). Both read the session through `getSessionUser`, which is wrapped in React's `cache`, so one render does one lookup.
 
 Relevant code:
```

Change `docs/domain/lists.md`:

```diff
@@ -73,4 +73,14 @@ Every `/api/lists/*` route requires a session through `authedRoute`. The table b
 - Recommendations are for members only.
 
+## Public Lists
+
+`/lists/[id]` is one page for every level of access ([page.tsx](../../src/app/%28authenticated%29/%28shell%29/lists/%5Bid%5D/page.tsx)).
+
+- **Signed out**: read-only cards, and title details that make no requests ([PublicContentDetails](../../src/components/content/PublicContentDetails.tsx)), because the routes behind the full dialog need a session.
+- **Visitor**: the normal cards and dialog, since tracking a title does not change the list.
+- **No access**: signed out goes to `/auth`, signed in gets a 404. Private and missing lists look the same.
+- `?open=<contentType>-<tmdbId>` opens that title and is then removed from the address ([ContentCard](../../src/components/content/ContentCard.tsx)). It brings someone back to a title after signing in.
+- Lists are never indexed. The page sends `noindex`, and `/lists` stays out of `robots.txt` because a crawler that may not load a page never sees its `noindex`. A private list's name never appears in the metadata.
+
 ## Settings & Invariants
```

- [ ] **Step 6: Commit**

```bash
git add src docs
git commit -m "feat: open public lists to people without an account

Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"
```

---

### Task 5: Check it in a browser

**Files:** none. The scripts here are temporary and never committed.

- [ ] **Step 1: Start a throwaway database and seed it**

If the port is taken, choose another in both places. Never point these commands at a database you did not start.

```bash
podman run -d --rm --name watchthis-public-pg -e POSTGRES_PASSWORD=p -e POSTGRES_DB=public_view \
  -p 127.0.0.1:55471:5432 docker.io/library/postgres:17 || exit 1
until podman exec watchthis-public-pg pg_isready -h 127.0.0.1 -U postgres -d public_view; do sleep 1; done
export DATABASE_URL="postgres://postgres:p@127.0.0.1:55471/public_view?sslmode=disable"
export WEBAUTHN_SECRET=throwaway-throwaway-throwaway-throwaway WEBAUTHN_RP_ID=localhost
export WEBAUTHN_ORIGIN=http://localhost:3055 NEXT_PUBLIC_SITE_URL=http://localhost:3055 TMDB_API_KEY=none
pnpm db:migrate
```

Seed with a temporary script run by `pnpm exec tsx`: three users (`harper`, `june`, `sam`); harper's public list "Friday movie night" with a description and seven titles in `tmdb_cache` and `list_items`; harper's private list and empty public list; sam as a `viewer` member; june tracking one title as `watching`. Sign in by setting the `session` cookie to `createSessionToken(user)` from `@/lib/auth/webauthn`.

- [ ] **Step 2: Build and start**

Run: `pnpm build && pnpm exec next start -p 3055`

- [ ] **Step 3: Check with Playwright**

At 390, 820 and 1280px, with screenshots:

| Check | Expected |
| --- | --- |
| Signed out, public list | The only API request is `/api/auth/session` |
| Signed out, open a title | Dialog opens, no new API request |
| Track this | `/auth?redirect=` with the list and `?open=tv-…` |
| june, `?open=tv-…` | That dialog opens, `open` leaves the address, closing stays on the list. Sorting, then going back, does not open it again |
| june | Own status badge and filter, no navigation item marked, no Share or Settings |
| sam | Share and Settings, no Add Content |
| Private, missing and malformed ids | Signed out: `/auth`. Signed in: 404. Titles name no list |
| HTML of the public list, signed out | Contains no `ownerId`, `syncWatchStatus`, `collaborators` or `sam` |
| Head of the public list | `noindex, nofollow`, its name, and an `og:image` |
| Full dialog, signed in | Same height as on `master`, and it scrolls |

Compare the screenshots with the mockups `PublicList`, `PublicListPhone`, `PublicTitle`, `PublicTitleDesktop` and `PublicListVisitorPhone`.

- [ ] **Step 4: Clean up and run every check**

Stop the server and `podman stop watchthis-public-pg`, delete the temporary scripts, then run `pnpm typecheck`, `pnpm lint:ci` and `pnpm test` together. Expected: all pass, and `git status` is clean.
