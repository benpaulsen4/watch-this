# List Sharing 3: Invite and Sign-in Pages Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Someone with an invite link can see what they are joining, create an account or sign in, and join, on pages that match.

**Architecture:** Both pages are server components in one frame, `EntryPage`. `/invite/[token]` reads the invite and shows one of four states. `/auth` keeps its passkey code, moved into `AuthForm`; the server works out the posters and the list being joined around it.

**Tech Stack:** Next.js 16 App Router, React 19, TypeScript, Tailwind 4 container queries, React Query 5, Vitest, Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-30-list-sharing-design.md` (sections 5 and 6, and the analytics redaction in section 3)

Plan 3 of 4, stacked on `list-sharing-public-view`.

## Global Constraints

- Unknown, revoked, expired, full and already-used links look the same. Loading an invite never uses it up.
- The invite page does not send the list's id to someone who is not a member.
- An invite token never reaches analytics, in a path or inside `?redirect=`.
- The invite page sends `noindex, nofollow`, and is not in `robots.txt`.
- Signing in must work when posters or the invite cannot be loaded.
- The passkey ceremony does not change. Button names stay "Sign In with Passkey", "Create Account with Passkey", "Create Account" and "Sign In", because the end-to-end helpers use them.
- Everything that navigates to `redirect` goes through `safeRedirect`.
- Copy is exact, as in the code below.
- Navigate with `useProgressRouter`, never `useRouter`.
- Comments explain why, briefly, and must not go stale.
- Run commands from the root of your own worktree. Never use bare `git stash`.

All code below comes from a prototype built on 2026-12-30 on top of `8645ac1`: 2,182 tests, typecheck, lint and a production build passed. In a browser, the pages were compared with the mockups, and one person went from a link through creating an account to the list while a second found the single-use link dead. If something fails, the tree has probably moved on, so investigate instead of weakening a test or a type.

## Order and parallel work

| Wave | Track A | Track B |
| --- | --- | --- |
| 1 | Task 1: shared frame | Task 2: analytics |
| 2 (needs wave 1) | Task 3: invite page | Task 4: sign-in page |
| 3 | Task 5: browser and end-to-end checks | – |

Tasks in the same wave share no files. Each agent works in its own worktree. At the end of a wave, cherry-pick its commits onto the feature branch in task order and run `pnpm typecheck && pnpm test`.

---

### Task 1: The shared frame

Looks only; nothing uses it yet. `EntryPosters` measures its box with a container query, so the posters give way to the form without JavaScript.

**Files:**
- Create: `src/components/entry/EntryPage.tsx`, `src/components/entry/EntryPosters.test.tsx`, `src/components/entry/EntryPosters.tsx`
- Modify: `src/lib/lists/types.ts`

**Interfaces:**
- Consumes: `TopBar`, `PosterImage`.
- Produces:
  - `<EntryPage posters homeHref className>`
  - `<EntryPosters posterPaths={string[]} phone={"row" | "fill" | "hidden"} />` and `<EntryPostersSkeleton phone />`
  - `type OpenInvite` in `src/lib/lists/types.ts`

- [ ] **Step 1: Write the failing tests**

Create `src/components/entry/EntryPosters.test.tsx`:

```tsx
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { EntryPosters } from "./EntryPosters";

const paths = ["/1.jpg", "/2.jpg", "/3.jpg", "/4.jpg", "/5.jpg"];

describe("EntryPosters", () => {
  it.each([
    [0, 0],
    [1, 1],
    [2, 2],
    [3, 2],
    [4, 4],
    [5, 4],
  ])("with %i posters shows %i", (available, shown) => {
    const { container } = render(
      <EntryPosters posterPaths={paths.slice(0, available)} phone="fill" />,
    );
    expect(container.querySelectorAll("img")).toHaveLength(shown);
  });

  it("is hidden from screen readers", () => {
    render(<EntryPosters posterPaths={paths} phone="row" />);
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run them and see them fail**

Run: `pnpm exec vitest run src/components/entry`
Expected: FAIL. `./EntryPosters` cannot be found.

- [ ] **Step 3: Implement**

Create `src/components/entry/EntryPage.tsx`:

```tsx
import { TopBar } from "@/components/shell/TopBar";
import { cn } from "@/lib/utils";

interface EntryPageProps {
  /** Beside the content from `md`, above it on phones. */
  posters?: React.ReactNode;
  homeHref?: string;
  className?: string;
  children: React.ReactNode;
}

/** The frame of the pages people arrive at: signing in, and opening an invite. */
export function EntryPage({
  posters,
  homeHref = "/",
  className,
  children,
}: EntryPageProps) {
  return (
    <div className="flex min-h-dvh flex-col bg-[radial-gradient(300px_circle_at_0%_90px,rgba(239,68,68,0.12),transparent_70%),radial-gradient(300px_circle_at_100%_100%,rgba(249,115,22,0.07),transparent_70%)] md:bg-[radial-gradient(700px_circle_at_12%_20%,rgba(239,68,68,0.13),transparent_65%),radial-gradient(800px_circle_at_90%_85%,rgba(249,115,22,0.09),transparent_60%)]">
      <TopBar homeHref={homeHref} />
      <main className="mx-auto flex w-full max-w-[1080px] flex-1 flex-col gap-6 px-4 pt-6 pb-7 sm:px-6 md:flex-row md:items-center md:justify-center md:gap-10 md:px-8 md:py-10 lg:gap-20">
        {posters}
        <div className={cn("flex min-w-0 flex-col", className)}>{children}</div>
      </main>
    </div>
  );
}
```

Create `src/components/entry/EntryPosters.tsx`:

```tsx
import { PosterImage } from "@/components/content/PosterImage";
import { cn } from "@/lib/utils";

/**
 * What the posters do on a phone. `row` is one row at the top. `fill` takes the
 * space the content leaves: two rows, then one, then none.
 */
type PhoneLayout = "row" | "fill" | "hidden";

interface EntryPostersProps {
  /** Up to four are shown. Without any, nothing is. */
  posterPaths: string[];
  phone: PhoneLayout;
}

const DESKTOP =
  "md:grid md:h-auto md:max-w-104 md:min-w-0 md:flex-1 md:auto-rows-auto md:grid-cols-2 md:gap-4";

/** Decoration, so hidden from screen readers. */
export function EntryPosters({ posterPaths, phone }: EntryPostersProps) {
  // Three would leave a hole in the square.
  const count = posterPaths.length === 3 ? 2 : Math.min(posterPaths.length, 4);
  if (count === 0) return null;

  const posters = posterPaths.slice(0, count).map((posterPath, i) => (
    <div
      key={i}
      className="min-h-0 overflow-hidden rounded-xl bg-gray-800 md:aspect-2/3"
    >
      <PosterImage
        posterPath={posterPath}
        title=""
        className="h-full w-full object-cover"
      />
    </div>
  ));
  return <PosterFrame phone={phone}>{posters}</PosterFrame>;
}

export function EntryPostersSkeleton({ phone }: Pick<EntryPostersProps, "phone">) {
  return (
    <PosterFrame phone={phone}>
      {Array.from({ length: 4 }, (_, i) => (
        <div
          key={i}
          className="animate-pulse rounded-xl bg-gray-800/60 md:aspect-2/3"
        />
      ))}
    </PosterFrame>
  );
}

function PosterFrame({
  phone,
  children,
}: {
  phone: PhoneLayout;
  children: React.ReactNode;
}) {
  if (phone !== "fill") {
    return (
      <div
        aria-hidden="true"
        className={cn(
          DESKTOP,
          phone === "row"
            ? "grid grid-cols-4 gap-2 *:aspect-2/3 md:grid-cols-2"
            : "hidden",
        )}
      >
        {children}
      </div>
    );
  }

  // The box that is measured is positioned, because a flex item is measured
  // before it grows to fill a page with only a minimum height.
  return (
    <div aria-hidden="true" className="relative max-md:flex-1 md:contents">
      <div className="max-md:absolute max-md:inset-0 max-md:[container-type:size] md:contents">
        <div
          className={cn(
            DESKTOP,
            "grid h-full auto-rows-fr grid-cols-2 gap-3 max-md:[@container(max-height:19rem)]:*:nth-[n+3]:hidden max-md:[@container(max-height:7rem)]:hidden",
          )}
        >
          {children}
        </div>
      </div>
    </div>
  );
}
```

Change `src/lib/lists/types.ts`:

```diff
@@ -141,4 +141,6 @@ export type InvitePreview =
     };
 
+export type OpenInvite = Extract<InvitePreview, { state: "open" }>;
+
 export interface CreateInviteInput {
   permissionLevel: PermissionLevelEnum;
```

- [ ] **Step 4: Run the tests and typecheck**

Run: `pnpm exec vitest run src/components/entry && pnpm typecheck`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src
git commit -m "feat: add the frame for sign-in and invite pages

Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"
```

---

### Task 2: Keep invite tokens out of analytics

`Analytics` and `SpeedInsights` report page addresses. The root layout is a server component and cannot pass them a function, so they move into a client component.

**Files:**
- Create: `src/components/analytics/SiteAnalytics.test.tsx`, `src/components/analytics/SiteAnalytics.tsx`
- Modify: `src/app/layout.tsx`

**Interfaces:**
- Consumes: nothing from other tasks.
- Produces: `<SiteAnalytics />`, `withoutInviteToken(event)`.

- [ ] **Step 1: Write the failing tests**

Create `src/components/analytics/SiteAnalytics.test.tsx`:

```tsx
import { render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { SiteAnalytics, withoutInviteToken } from "./SiteAnalytics";

const sent = vi.hoisted(() => ({ props: [] as Record<string, unknown>[] }));
vi.mock("@vercel/analytics/next", () => ({
  Analytics: (props: Record<string, unknown>) => {
    sent.props.push(props);
    return null;
  },
}));
vi.mock("@vercel/speed-insights/next", () => ({
  SpeedInsights: (props: Record<string, unknown>) => {
    sent.props.push(props);
    return null;
  },
}));

const TOKEN = "Abc-123_abcdefghijklmn";
const site = "https://watch.test";

describe("withoutInviteToken", () => {
  it.each([
    [`/invite/${TOKEN}`, "/invite/[token]"],
    [`/invite/${TOKEN}?utm=x`, "/invite/[token]?utm=x"],
    [
      `/auth?mode=register&redirect=%2Finvite%2F${TOKEN}`,
      "/auth?mode=register&redirect=%2Finvite%2F[token]",
    ],
    [`/auth?redirect=/invite/${TOKEN}`, "/auth?redirect=/invite/[token]"],
    ["/lists/abc", "/lists/abc"],
  ])("turns %s into %s", (path, expected) => {
    expect(withoutInviteToken({ type: "pageview", url: site + path })).toEqual({
      type: "pageview",
      url: site + expected,
    });
  });

  it("is given to both products", () => {
    render(<SiteAnalytics />);
    expect(sent.props.map(({ beforeSend }) => beforeSend)).toEqual([
      withoutInviteToken,
      withoutInviteToken,
    ]);
  });
});
```

- [ ] **Step 2: Run them and see them fail**

Run: `pnpm exec vitest run src/components/analytics`
Expected: FAIL. `./SiteAnalytics` cannot be found.

- [ ] **Step 3: Implement**

Change `src/app/layout.tsx`:

```diff
@@ -1,9 +1,8 @@
 import "./globals.css";
 
-import { Analytics } from "@vercel/analytics/next";
-import { SpeedInsights } from "@vercel/speed-insights/next";
 import type { Metadata, Viewport } from "next";
 import { Geist } from "next/font/google";
 
+import { SiteAnalytics } from "@/components/analytics/SiteAnalytics";
 import { AuthProvider } from "@/components/providers/AuthProvider";
 import { ReactQueryProvider } from "@/components/providers/ReactQueryProvider";
@@ -72,6 +71,5 @@ export default function RootLayout({
         </ReactQueryProvider>
       </body>
-      <Analytics />
-      <SpeedInsights />
+      <SiteAnalytics />
     </html>
   );
```

Create `src/components/analytics/SiteAnalytics.tsx`:

```tsx
"use client";

import { Analytics } from "@vercel/analytics/next";
import { SpeedInsights } from "@vercel/speed-insights/next";

/**
 * An invite link lets whoever holds it join a list, so its token must not reach
 * analytics. It also appears encoded, in the sign-in page's `?redirect=`.
 */
export function withoutInviteToken<T extends { url: string }>(event: T): T {
  return {
    ...event,
    url: event.url.replace(/((?:\/|%2F)invite(?:\/|%2F))[\w-]+/gi, "$1[token]"),
  };
}

// A client component, because a server one cannot pass a function to these.
export function SiteAnalytics() {
  return (
    <>
      <Analytics beforeSend={withoutInviteToken} />
      <SpeedInsights beforeSend={withoutInviteToken} />
    </>
  );
}
```

- [ ] **Step 4: Run the tests and typecheck**

Run: `pnpm exec vitest run src/components/analytics && pnpm typecheck`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src
git commit -m "feat: keep invite tokens out of analytics

Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"
```

---

### Task 3: The invite page

When the link stops working between loading the page and pressing Join List, the page refreshes, and the server then renders the dead-link state.

**Files:**
- Create: `src/app/(public)/invite/[token]/page.test.tsx`, `src/app/(public)/invite/[token]/page.tsx`, `src/components/invites/InviteDetails.test.tsx`, `src/components/invites/InviteDetails.tsx`, `src/components/invites/JoinInvite.test.tsx`, `src/components/invites/JoinInvite.tsx`
- Modify: `docs/domain/lists.md`

**Interfaces:**
- Consumes: `EntryPage`, `EntryPosters`, `OpenInvite` (Task 1); `getInvitePreview`, `acceptInvite` contract (server branch).
- Produces: `/invite/[token]`, `<InviteDetails invite />`, `<JoinInvite token username />`.

- [ ] **Step 1: Write the failing tests**

Create `src/app/(public)/invite/[token]/page.test.tsx`:

```tsx
import { render, screen } from "@testing-library/react";
import { redirect } from "next/navigation";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { getSessionUser } from "@/lib/auth/session-user";
import { getInvitePreview } from "@/lib/lists/invites";
import type { InvitePreview } from "@/lib/lists/types";

import InvitePage, { generateMetadata } from "./page";

vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("@/lib/auth/session-user", () => ({ getSessionUser: vi.fn() }));
vi.mock("@/lib/lists/invites", () => ({ getInvitePreview: vi.fn() }));
vi.mock("@/components/invites/JoinInvite", () => ({
  JoinInvite: ({ token, username }: { token: string; username: string }) => (
    <p>
      Join {token} as {username}
    </p>
  ),
}));

const open: InvitePreview = {
  state: "open",
  permissionLevel: "collaborator",
  listName: "Friday movie night",
  ownerUsername: "harper",
  ownerProfilePictureUrl: null,
  syncWatchStatus: true,
  itemCount: 24,
  peopleCount: 3,
  posterPaths: [],
};

const params = Promise.resolve({ token: "tok" });
const as = (user: object | null, invite: InvitePreview) => {
  vi.mocked(getSessionUser).mockResolvedValue(user as never);
  vi.mocked(getInvitePreview).mockResolvedValue(invite);
};
const show = async () => render(await InvitePage({ params }));
const june = { id: "u1", username: "june" };

beforeEach(() => {
  vi.mocked(redirect).mockImplementation((url) => {
    throw new Error(`redirect ${url}`);
  });
});

describe("InvitePage", () => {
  it("offers someone signed out both ways in, and back to the invite", async () => {
    as(null, open);
    await show();

    expect(getInvitePreview).toHaveBeenCalledWith(null, "tok");
    expect(
      screen.getByRole("heading", { name: "Friday movie night" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Create Account to Join" }),
    ).toHaveAttribute("href", "/auth?mode=register&redirect=%2Finvite%2Ftok");
    expect(
      screen.getByRole("link", { name: "I Have an Account" }),
    ).toHaveAttribute("href", "/auth?redirect=%2Finvite%2Ftok");
  });

  it("lets someone signed in join", async () => {
    as(june, open);
    await show();

    expect(getInvitePreview).toHaveBeenCalledWith("u1", "tok");
    expect(screen.getByText("Join tok as june")).toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: "Create Account to Join" }),
    ).not.toBeInTheDocument();
  });

  it("sends a member to the list", async () => {
    as(june, { state: "member", listId: "l1" });
    await expect(show()).rejects.toThrow("redirect /lists/l1");
  });

  it.each([
    ["signed out", null, "/"],
    ["signed in", june, "/dashboard"],
  ])("says a dead link no longer works, %s", async (_who, user, home) => {
    as(user, { state: "invalid" });
    await show();

    expect(
      screen.getByRole("heading", { name: "This invite no longer works" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Go to WatchThis" }),
    ).toHaveAttribute("href", home);
  });
});

describe("invite metadata", () => {
  const noindex = { index: false, follow: false };

  it("names the list and who sent it", async () => {
    as(null, open);
    const preview = {
      title: 'Join "Friday movie night" on WatchThis',
      description: "harper invited you.",
    };
    await expect(generateMetadata({ params })).resolves.toMatchObject({
      ...preview,
      robots: noindex,
      openGraph: { ...preview, images: "/opengraph-image" },
      twitter: { ...preview, images: "/opengraph-image" },
    });
  });

  it("says nothing about a list whose link does not work", async () => {
    as(null, { state: "invalid" });
    await expect(generateMetadata({ params })).resolves.toEqual({
      title: "Invite | WatchThis",
      robots: noindex,
    });
  });
});
```

Create `src/components/invites/InviteDetails.test.tsx`:

```tsx
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { OpenInvite } from "@/lib/lists/types";

import { InviteDetails } from "./InviteDetails";

const invite: OpenInvite = {
  state: "open",
  permissionLevel: "collaborator",
  listName: "Friday movie night",
  ownerUsername: "harper",
  ownerProfilePictureUrl: null,
  syncWatchStatus: false,
  itemCount: 24,
  peopleCount: 3,
  posterPaths: [],
};
const FINALE =
  "You may appear in other members' Series Finale, and they may appear in yours.";
const EDIT = "You can add and remove items.";
const VIEW = "You can see the list, but not change it.";

describe("InviteDetails", () => {
  it.each<[string, Partial<OpenInvite>, string[]]>([
    ["can edit", {}, [EDIT, FINALE]],
    ["can view", { permissionLevel: "viewer" }, [VIEW, FINALE]],
    [
      "can edit a synced list",
      { syncWatchStatus: true },
      [
        EDIT,
        "This list syncs watch status. When a member updates one of its items, everyone's status changes, including yours.",
        FINALE,
      ],
    ],
    [
      "can view a synced list",
      { permissionLevel: "viewer", syncWatchStatus: true },
      [
        VIEW,
        "This list syncs watch status. When a member who can edit updates one of its items, your status changes too.",
        FINALE,
      ],
    ],
  ])("says what joining means for someone who %s", (_who, change, terms) => {
    render(<InviteDetails invite={{ ...invite, ...change }} />);
    expect(
      screen.getAllByRole("listitem").map((item) => item.textContent),
    ).toEqual(terms);
  });

  it("counts items and people", () => {
    const { rerender } = render(<InviteDetails invite={invite} />);
    expect(screen.getByText("24 items · 3 people")).toBeInTheDocument();

    rerender(
      <InviteDetails invite={{ ...invite, itemCount: 1, peopleCount: 1 }} />,
    );
    expect(screen.getByText("1 item · 1 person")).toBeInTheDocument();
  });
});
```

Create `src/components/invites/JoinInvite.test.tsx`:

```tsx
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { JoinInvite } from "./JoinInvite";

const router = vi.hoisted(() => ({ replace: vi.fn(), refresh: vi.fn() }));
vi.mock("@/hooks/useProgressRouter", () => ({
  useProgressRouter: () => router,
}));

const answer = (status: number, body: unknown) =>
  vi
    .spyOn(global, "fetch")
    .mockImplementation(async () => Response.json(body, { status }));

const join = async () => {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <JoinInvite token="tok" username="june" />
    </QueryClientProvider>,
  );
  await userEvent.click(screen.getByRole("button", { name: "Join List" }));
};

describe("JoinInvite", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("joins, then opens the list in place of the invite", async () => {
    const fetchMock = answer(200, { listId: "l1" });
    await join();

    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/lists/l1"));
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/invites/tok/accept",
      expect.objectContaining({ method: "POST" }),
    );
  });

  it("reloads the page when the link has stopped working", async () => {
    answer(404, { error: "This invite no longer works", code: "invalid" });
    await join();
    await waitFor(() => expect(router.refresh).toHaveBeenCalled());
  });

  it("stays and explains any other failure", async () => {
    answer(500, { error: "Something broke" });
    await join();

    expect(await screen.findByRole("alert")).toHaveTextContent("Something broke");
    expect(router.refresh).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Join List" })).toBeEnabled();
  });

  it("says who is joining, and lets them leave it", () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <JoinInvite token="tok" username="june" />
      </QueryClientProvider>,
    );
    expect(screen.getByText("Signed in as june")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Not Now" })).toHaveAttribute(
      "href",
      "/dashboard",
    );
  });
});
```

- [ ] **Step 2: Run them and see them fail**

Run: `pnpm exec vitest run src/components/invites "src/app/(public)/invite"`
Expected: FAIL. The page and both components cannot be found.

- [ ] **Step 3: Implement**

Create `src/app/(public)/invite/[token]/page.tsx`:

```tsx
import { Link2Off } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { cache } from "react";

import { EntryPage } from "@/components/entry/EntryPage";
import { EntryPosters } from "@/components/entry/EntryPosters";
import { InviteDetails } from "@/components/invites/InviteDetails";
import { JoinInvite } from "@/components/invites/JoinInvite";
import { Button } from "@/components/ui/Button";
import { getSessionUser } from "@/lib/auth/session-user";
import { getInvitePreview } from "@/lib/lists/invites";

interface InvitePageProps {
  params: Promise<{ token: string }>;
}

/** Shared by the page and its metadata, so one render reads the invite once. */
const loadInvite = cache(async (token: string) => {
  const user = await getSessionUser();
  return getInvitePreview(user?.id ?? null, token);
});

export async function generateMetadata({
  params,
}: InvitePageProps): Promise<Metadata> {
  const { token } = await params;
  const robots = { index: false, follow: false };

  const invite = await loadInvite(token);
  if (invite.state !== "open") return { title: "Invite | WatchThis", robots };

  const title = `Join "${invite.listName}" on WatchThis`;
  const description = `${invite.ownerUsername} invited you.`;
  // Replacing openGraph drops the site's image, so it is named again.
  const images = "/opengraph-image";
  return {
    title,
    description,
    robots,
    openGraph: {
      title,
      description,
      images,
      siteName: "WatchThis",
      type: "website",
    },
    twitter: { card: "summary_large_image", title, description, images },
  };
}

export default async function InvitePage({ params }: InvitePageProps) {
  const { token } = await params;
  const user = await getSessionUser();
  const homeHref = user ? "/dashboard" : "/";

  const invite = await loadInvite(token);
  if (invite.state === "member") redirect(`/lists/${invite.listId}`);

  if (invite.state === "invalid") {
    return (
      <EntryPage
        homeHref={homeHref}
        className="m-auto max-w-75 items-center gap-4 text-center"
      >
        <span className="flex h-16 w-16 items-center justify-center rounded-full bg-gray-800">
          <Link2Off aria-hidden="true" className="h-8 w-8 text-gray-400" />
        </span>
        <div>
          <h1 className="mb-2 text-xl font-medium text-gray-300">
            This invite no longer works
          </h1>
          <p className="text-gray-400">
            It may have expired, been used up or been revoked. Ask whoever sent
            it for a new one.
          </p>
        </div>
        <Button variant="outline" asChild>
          <Link href={homeHref}>Go to WatchThis</Link>
        </Button>
      </EntryPage>
    );
  }

  const back = `redirect=${encodeURIComponent(`/invite/${token}`)}`;

  return (
    <EntryPage
      homeHref={homeHref}
      posters={<EntryPosters posterPaths={invite.posterPaths} phone="row" />}
      className="gap-6 max-md:flex-1 md:max-w-130 md:flex-1 md:gap-8"
    >
      <InviteDetails invite={invite} />
      {user ? (
        <JoinInvite token={token} username={user.username} />
      ) : (
        <div className="flex flex-col gap-3 max-md:mt-auto lg:flex-row lg:*:flex-1">
          <Button size="lg" asChild>
            <Link href={`/auth?mode=register&${back}`}>
              Create Account to Join
            </Link>
          </Button>
          <Button size="lg" variant="outline" asChild>
            <Link href={`/auth?${back}`}>I Have an Account</Link>
          </Button>
        </div>
      )}
    </EntryPage>
  );
}
```

Create `src/components/invites/InviteDetails.tsx`:

```tsx
import { Clapperboard, Eye, type LucideIcon, Pencil, RefreshCw } from "lucide-react";

import { ProfileImage } from "@/components/ui/ProfileImage";
import type { OpenInvite } from "@/lib/lists/types";

const count = (n: number, one: string, many: string) =>
  `${n} ${n === 1 ? one : many}`;

/** What the list is, and what joining it means. */
export function InviteDetails({ invite }: { invite: OpenInvite }) {
  const canEdit = invite.permissionLevel === "collaborator";
  const terms: Array<[LucideIcon, string]> = [
    canEdit
      ? [Pencil, "You can add and remove items."]
      : [Eye, "You can see the list, but not change it."],
  ];
  if (invite.syncWatchStatus) {
    terms.push([
      RefreshCw,
      canEdit
        ? "This list syncs watch status. When a member updates one of its items, everyone's status changes, including yours."
        : "This list syncs watch status. When a member who can edit updates one of its items, your status changes too.",
    ]);
  }
  terms.push([
    Clapperboard,
    "You may appear in other members' Series Finale, and they may appear in yours.",
  ]);

  return (
    <>
      <div>
        <div className="mb-2 flex items-center gap-2">
          <ProfileImage
            src={invite.ownerProfilePictureUrl}
            username={invite.ownerUsername}
            size="sm"
          />
          <p className="min-w-0 truncate text-sm text-gray-300 md:text-base">
            <strong className="font-semibold text-gray-100">
              {invite.ownerUsername}
            </strong>{" "}
            invited you to
          </p>
        </div>
        <h1 className="text-[2rem] leading-tight font-bold text-balance break-words text-white md:text-5xl md:leading-tight">
          {invite.listName}
        </h1>
        <p className="mt-2 text-sm text-gray-400 md:text-base">
          {count(invite.itemCount, "item", "items")} ·{" "}
          {count(invite.peopleCount, "person", "people")}
        </p>
      </div>

      <ul className="space-y-3 text-sm text-gray-300 md:text-base">
        {terms.map(([Icon, text]) => (
          <li key={text} className="flex gap-3">
            <Icon
              aria-hidden="true"
              className="mt-0.5 h-4 w-4 flex-none text-gray-400 md:mt-1"
            />
            {text}
          </li>
        ))}
      </ul>
    </>
  );
}
```

Create `src/components/invites/JoinInvite.tsx`:

```tsx
"use client";

import { useMutation } from "@tanstack/react-query";
import Link from "next/link";

import { Button } from "@/components/ui/Button";
import { useProgressRouter } from "@/hooks/useProgressRouter";
import { api, errorMessage, isApiError } from "@/lib/api/client";
import { acceptInvite } from "@/lib/lists/contract";

interface JoinInviteProps {
  token: string;
  username: string;
}

export function JoinInvite({ token, username }: JoinInviteProps) {
  const router = useProgressRouter();
  const join = useMutation({
    mutationFn: () => api(acceptInvite, { params: { token } }),
    // Replaced, because going back to the invite would only lead here again.
    onSuccess: ({ listId }) => router.replace(`/lists/${listId}`),
    onError: (error) => {
      // The link stopped working since the page loaded, so show the page for that.
      if (isApiError(error, acceptInvite) && error.code === "invalid") {
        router.refresh();
      }
    },
  });

  return (
    <div className="flex flex-col gap-3 max-md:mt-auto">
      {join.isError && (
        <p role="alert" className="text-sm text-red-400">
          {errorMessage(join.error, "Failed to join the list")}
        </p>
      )}
      <Button
        size="lg"
        loading={join.isPending || join.isSuccess}
        onClick={() => join.mutate()}
      >
        Join List
      </Button>
      <Button variant="ghost" asChild>
        <Link href="/dashboard">Not Now</Link>
      </Button>
      <p className="text-center text-xs text-gray-400">
        Signed in as {username}
      </p>
    </div>
  );
}
```

- [ ] **Step 4: Run the tests and typecheck**

Run: `pnpm exec vitest run src/components/invites "src/app/(public)/invite" && pnpm typecheck`
Expected: PASS.

- [ ] **Step 5: Update the docs**

Change `docs/domain/lists.md`:

```diff
@@ -126,5 +126,6 @@ All endpoints below require authentication (`authedRoute`).
 Service: [invites.ts](../../src/lib/lists/invites.ts). Tables: `list_invites` and `list_invite_uses`.
 
-- The token is 128 random bits, stored as is so the owner can show the link again. It only ever allows joining one list.
+- The link opens [/invite/:token](../../src/app/%28public%29/invite/%5Btoken%5D/page.tsx), which works signed out and says what joining means: what they can do, whether statuses sync, and that they may appear in each other's Series Finale. Loading it never uses up the link. Someone who creates an account or signs in from there returns to it to join.
+- The token is 128 random bits, stored as is so the owner can show the link again. It only ever allows joining one list. [SiteAnalytics](../../src/components/analytics/SiteAnalytics.tsx) removes it from page addresses before they reach Vercel.
 - Accepting locks the invite row, so two people cannot take the last place.
 - Members and the owner are sent to the list without using a place, even when the link has expired, until the expired link is cleared up (see below).
```

- [ ] **Step 6: Commit**

```bash
git add src docs
git commit -m "feat: add the invite page

Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"
```

---

### Task 4: The sign-in page

`AuthPageClient` becomes `AuthForm`, without its page frame: rename both files with `git mv` first, so history follows them. The register and sign-in handlers change in one way: they replace the history entry, so going back does not offer to sign in again.

**Files:**
- Create: `src/components/auth/AuthForm.test.tsx`, `src/components/auth/AuthForm.tsx`
- Modify: `docs/architecture/routing-and-rendering.md`, `docs/auth/overview.md`, `src/app/(public)/auth/claim/page.tsx`, `src/app/(public)/auth/page.test.tsx`, `src/app/(public)/auth/page.tsx`, `src/components/auth/AuthPageClient.test.tsx`, `src/components/auth/AuthPageClient.tsx`, `src/components/providers/AuthProvider.test.tsx`

**Interfaces:**
- Consumes: `EntryPage`, `EntryPosters`, `EntryPostersSkeleton`, `OpenInvite` (Task 1); `getInvitePreview`, `safeRedirect`, `getSessionUser`.
- Produces: `<AuthForm />` (named export).

- [ ] **Step 1: Write the failing tests**

Change `src/app/(public)/auth/page.test.tsx`:

```diff
@@ -1,15 +1,51 @@
+import { render, screen } from "@testing-library/react";
 import { redirect } from "next/navigation";
-import { describe, expect, it, vi } from "vitest";
+import { beforeEach, describe, expect, it, vi } from "vitest";
 
-import { getCurrentUser } from "@/lib/auth/webauthn";
+import { EntryPosters } from "@/components/entry/EntryPosters";
+import { getSessionUser } from "@/lib/auth/session-user";
+import { getInvitePreview } from "@/lib/lists/invites";
+import { tmdbClient } from "@/lib/tmdb/client";
 
 import AuthPage from "./page";
 
-vi.mock("next/headers", () => ({
-  cookies: async () => ({ get: () => ({ value: "session-token" }) }),
-}));
 vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
-vi.mock("@/lib/auth/webauthn", () => ({ getCurrentUser: vi.fn() }));
-vi.mock("@/components/auth/AuthPageClient", () => ({ default: () => null }));
+vi.mock("@/lib/auth/session-user", () => ({ getSessionUser: vi.fn() }));
+vi.mock("@/lib/lists/invites", () => ({ getInvitePreview: vi.fn() }));
+vi.mock("@/lib/tmdb/client", () => ({
+  getImageUrl: (path: string) => `https://image.test${path}`,
+  tmdbClient: { getTrending: vi.fn() },
+}));
+vi.mock("@/components/auth/AuthForm", () => ({
+  AuthForm: () => <p>Sign-in form</p>,
+}));
+
+const TOKEN = "Abc-123_abcdefghijklmn";
+const invite = {
+  state: "open",
+  listName: "Friday movie night",
+  ownerUsername: "harper",
+  posterPaths: ["/1.jpg", "/2.jpg", "/3.jpg", "/4.jpg"],
+};
+
+const page = (value?: string) =>
+  AuthPage({ searchParams: Promise.resolve({ redirect: value }) });
+
+/** The trending posters stream in, which a synchronous render cannot follow. */
+async function trendingPosters() {
+  const element = await page();
+  const { posters } = element.props as { posters: React.ReactElement };
+  const { children } = posters.props as { children: React.ReactElement };
+  const load = children.type as () => Promise<React.ReactElement>;
+  const shown = await load();
+  expect(shown.type).toBe(EntryPosters);
+  return (shown.props as { posterPaths: string[] }).posterPaths;
+}
+
+beforeEach(() => {
+  vi.mocked(getSessionUser).mockResolvedValue(null);
+  vi.mocked(tmdbClient.getTrending).mockResolvedValue({ results: [] } as never);
+  vi.spyOn(console, "error").mockImplementation(() => undefined);
+});
 
 describe("AuthPage when already signed in", () => {
@@ -18,9 +54,57 @@ describe("AuthPage when already signed in", () => {
     ["https://evil.example", "/dashboard"],
   ])("with redirect=%s goes to %s", async (value, expected) => {
-    vi.mocked(getCurrentUser).mockResolvedValue({ id: "u1" } as never);
+    vi.mocked(getSessionUser).mockResolvedValue({ id: "u1" } as never);
+    await page(value);
+    expect(redirect).toHaveBeenCalledWith(expected);
+  });
+});
 
-    await AuthPage({ searchParams: Promise.resolve({ redirect: value }) });
+describe("AuthPage on the way to an invite", () => {
+  it("names the list", async () => {
+    vi.mocked(getInvitePreview).mockResolvedValue(invite as never);
+    render(await page(`/invite/${TOKEN}`));
 
-    expect(redirect).toHaveBeenCalledWith(expected);
+    expect(getInvitePreview).toHaveBeenCalledWith(null, TOKEN);
+    expect(screen.getByText("Joining harper's list")).toBeInTheDocument();
+    expect(screen.getByText("Friday movie night")).toBeInTheDocument();
+    expect(screen.getByText("Sign-in form")).toBeInTheDocument();
+  });
+
+  it.each([
+    ["no longer works", async () => ({ state: "invalid" })],
+    [
+      "cannot be read",
+      async () => {
+        throw new Error("database down");
+      },
+    ],
+  ])("still offers sign-in when it %s", async (_why, preview) => {
+    vi.mocked(getInvitePreview).mockImplementation(preview as never);
+    render(await page(`/invite/${TOKEN}`));
+
+    expect(screen.getByText("Sign-in form")).toBeInTheDocument();
+    expect(screen.queryByText(/Joining/)).not.toBeInTheDocument();
+  });
+
+  it.each(["/lists/abc", "/invite/abc/more", "https://evil.example/invite/abc"])(
+    "looks up nothing for %s",
+    async (value) => {
+      await page(value);
+      expect(getInvitePreview).not.toHaveBeenCalled();
+    },
+  );
+});
+
+describe("AuthPage posters", () => {
+  it("come from what is trending, skipping titles without one", async () => {
+    vi.mocked(tmdbClient.getTrending).mockResolvedValue({
+      results: [{ poster_path: "/a.jpg" }, { poster_path: null }],
+    } as never);
+    await expect(trendingPosters()).resolves.toEqual(["/a.jpg"]);
+  });
+
+  it("are left out when TMDB fails", async () => {
+    vi.mocked(tmdbClient.getTrending).mockRejectedValue(new Error("down"));
+    await expect(trendingPosters()).resolves.toEqual([]);
   });
 });
```

Create `src/components/auth/AuthForm.test.tsx`:

```tsx
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "@/lib/api/client";
import {
  authenticatePasskey,
  isPasskeySupported,
  isPlatformAuthenticatorAvailable,
  registerPasskey,
} from "@/lib/auth/client";

import { AuthForm } from "./AuthForm";

const { replace, query } = vi.hoisted(() => ({
  replace: vi.fn(),
  query: { current: "" },
}));

vi.mock("@/lib/auth/client", () => ({
  authenticatePasskey: vi.fn(),
  isPasskeySupported: vi.fn(() => true),
  isPlatformAuthenticatorAvailable: vi.fn(async () => true),
  registerPasskey: vi.fn(),
}));

const auth = vi.hoisted(() => ({ clearAuth: vi.fn(), refreshSession: vi.fn() }));
vi.mock("@/components/providers/AuthProvider", () => ({ useAuth: () => auth }));

vi.mock("@/hooks/useProgressRouter", () => ({
  useProgressRouter: () => ({ replace }),
}));

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(query.current),
}));

const mockedRegister = registerPasskey as unknown as ReturnType<typeof vi.fn>;

async function submitRegistration(username: string) {
  const user = userEvent.setup();
  render(<AuthForm />);
  await user.click(
    await screen.findByRole("button", { name: /create account/i }),
  );
  await user.type(screen.getByLabelText(/username/i), username);
  await user.click(screen.getByRole("button", { name: /create account/i }));
}

// The general error box, as opposed to the message under the username field.
const errorBox = (text: string) =>
  screen.getByText(text).closest(".border-red-500\\/30");

// Whoever was held before is not the person who just signed in, and a failed
// check keeps the held user.
describe("AuthForm session", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const expectClearedThenChecked = async () => {
    await waitFor(() => expect(auth.refreshSession).toHaveBeenCalledTimes(1));
    expect(auth.clearAuth).toHaveBeenCalledTimes(1);
    expect(auth.clearAuth).toHaveBeenCalledBefore(auth.refreshSession);
  };

  it("drops the held user before checking after a sign-in", async () => {
    render(<AuthForm />);
    await userEvent.click(
      await screen.findByRole("button", { name: "Sign In with Passkey" }),
    );
    await expectClearedThenChecked();
  });

  it("drops the held user before checking after a registration", async () => {
    mockedRegister.mockResolvedValue({});
    await submitRegistration("sam");
    await expectClearedThenChecked();
  });
});

describe("AuthForm registration errors", () => {
  beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });

  it("shows a taken username under the username field", async () => {
    mockedRegister.mockRejectedValue(
      new ApiError("usernameTaken", 409, "Username already exists"),
    );
    await submitRegistration("sam");

    expect(await screen.findByText("Username already exists")).toBeInTheDocument();
    expect(errorBox("Username already exists")).toBeNull();
  });

  it("shows a username validation issue under the field", async () => {
    mockedRegister.mockRejectedValue(
      new ApiError("validation", 400, "Username must be 3-50 characters", [
        { path: "username", message: "Username must be 3-50 characters" },
      ]),
    );
    await submitRegistration("ab");

    await waitFor(() =>
      expect(errorBox("Username must be 3-50 characters")).toBeNull(),
    );
  });

  it("shows other failures in the general error box", async () => {
    mockedRegister.mockRejectedValue(
      new ApiError("verificationFailed", 400, "Registration verification failed"),
    );
    await submitRegistration("sam");

    await screen.findByText("Registration verification failed");
    expect(errorBox("Registration verification failed")).not.toBeNull();
  });
});

describe("AuthForm after signing in", () => {
  beforeEach(() => {
    replace.mockClear();
  });

  it.each([
    ["redirect=%2Finvite%2Fabc", "/invite/abc"],
    ["redirect=https%3A%2F%2Fevil.example", "/dashboard"],
    ["", "/dashboard"],
  ])("with ?%s goes to %s", async (search, expected) => {
    query.current = search;
    vi.mocked(authenticatePasskey).mockResolvedValue(undefined as never);
    const user = userEvent.setup();
    render(<AuthForm />);

    await user.click(
      await screen.findByRole("button", { name: "Sign In with Passkey" }),
    );

    await waitFor(() => expect(replace).toHaveBeenCalledWith(expected));
  });

  it("ignores an off-site redirect after registering", async () => {
    query.current = "redirect=https%3A%2F%2Fevil.example";
    mockedRegister.mockResolvedValue({});

    await submitRegistration("sam");

    await waitFor(() => expect(replace).toHaveBeenCalledWith("/dashboard"));
  });
});

describe("AuthForm mode", () => {
  it.each([
    ["mode=register", "Create Account with Passkey"],
    ["mode=other", "Sign In with Passkey"],
    ["", "Sign In with Passkey"],
  ])("with ?%s offers %s", async (search, name) => {
    query.current = search;
    render(<AuthForm />);
    expect(await screen.findByRole("button", { name })).toBeInTheDocument();
  });
});

describe("AuthForm support for passkeys", () => {
  it("does not take a press before it knows", async () => {
    vi.mocked(isPlatformAuthenticatorAvailable).mockReturnValue(
      new Promise(() => {}),
    );
    render(<AuthForm />);
    expect(
      screen.getByRole("button", { name: "Sign In with Passkey" }),
    ).toBeDisabled();
  });

  it("warns when the device has no authenticator of its own", async () => {
    vi.mocked(isPlatformAuthenticatorAvailable).mockResolvedValue(false);
    render(<AuthForm />);
    expect(
      await screen.findByText("Limited Passkey Support"),
    ).toBeInTheDocument();
  });

  it("offers only a refresh to a browser without passkeys", async () => {
    vi.mocked(isPasskeySupported).mockReturnValue(false);
    render(<AuthForm />);
    expect(
      await screen.findByRole("heading", { name: "Passkeys Not Supported" }),
    ).toBeInTheDocument();
    expect(screen.getAllByRole("button")).toHaveLength(1);
  });
});
```

Change `src/components/providers/AuthProvider.test.tsx`:

```diff
@@ -9,5 +9,5 @@ import { type ReactElement, useLayoutEffect, useState } from "react";
 import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
 
-import AuthPageClient from "@/components/auth/AuthPageClient";
+import { AuthForm } from "@/components/auth/AuthForm";
 import { AppShell } from "@/components/shell/AppShell";
 import { ApiError } from "@/lib/api/client";
@@ -375,5 +375,5 @@ describe("AuthProvider", () => {
         <AuthProvider>
           <SessionProbe />
-          <AuthPageClient />
+          <AuthForm />
         </AuthProvider>,
         client,
@@ -391,5 +391,5 @@ describe("AuthProvider", () => {
       expect(client.getQueryData(SEEDED)).toBeUndefined();
       // The page they were heading for is not lost.
-      expect(router.push).toHaveBeenCalledExactlyOnceWith("/lists");
+      expect(router.replace).toHaveBeenCalledExactlyOnceWith("/lists");
       expect(router.refresh).not.toHaveBeenCalled();
     });
```

- [ ] **Step 2: Run them and see them fail**

Run: `pnpm exec vitest run src/components/auth src/components/providers "src/app/(public)/auth"`
Expected: FAIL. `./AuthForm` and `@/components/auth/AuthForm` cannot be found.

- [ ] **Step 3: Implement**

Change `src/app/(public)/auth/claim/page.tsx`:

```diff
@@ -4,8 +4,8 @@ import { startRegistration } from "@simplewebauthn/browser";
 import { useMutation } from "@tanstack/react-query";
 import { useSearchParams } from "next/navigation";
-import { Suspense,useEffect, useState } from "react";
+import { Suspense, useEffect, useState } from "react";
 
+import { EntryPage } from "@/components/entry/EntryPage";
 import { Button } from "@/components/ui/Button";
-import { Card, CardContent,CardHeader, CardTitle } from "@/components/ui/Card";
 import { LoadingSpinner } from "@/components/ui/LoadingSpinner";
 import { useProgressRouter } from "@/hooks/useProgressRouter";
@@ -50,35 +50,30 @@ function ClaimPageContent() {
 
   return (
-    <div className="min-h-screen bg-gray-950 flex items-center justify-center p-4">
-      <Card variant="entertainment" className="w-full max-w-md">
-        <CardHeader>
-          <CardTitle className="text-center">Add Passkey</CardTitle>
-        </CardHeader>
-        <CardContent>
-          {loading ? (
-            <div className="flex items-center justify-center py-6">
-              <LoadingSpinner
-                variant="primary"
-                size="lg"
-                text="Starting registration..."
-              />
-            </div>
-          ) : error ? (
-            <div className="space-y-4">
-              <div className="p-3 rounded-lg bg-red-600/20 border border-red-500/30">
-                <p className="text-red-400 text-sm">{error}</p>
-              </div>
-              <Button variant="outline" onClick={() => router.replace("/auth")}>
-                Back to Auth
-              </Button>
-            </div>
-          ) : (
-            <div className="text-gray-300 text-sm">
-              Passkey added. Redirecting...
-            </div>
-          )}
-        </CardContent>
-      </Card>
-    </div>
+    <>
+      <h1 className="text-2xl leading-tight font-bold text-white">
+        Add Passkey
+      </h1>
+      {loading ? (
+        <LoadingSpinner
+          variant="primary"
+          size="lg"
+          text="Starting registration..."
+        />
+      ) : error ? (
+        <>
+          <div
+            role="alert"
+            className="rounded-lg border border-red-500/30 bg-red-600/20 p-3"
+          >
+            <p className="text-sm text-red-400">{error}</p>
+          </div>
+          <Button variant="outline" onClick={() => router.replace("/auth")}>
+            Back to Auth
+          </Button>
+        </>
+      ) : (
+        <p className="text-sm text-gray-300">Passkey added. Redirecting...</p>
+      )}
+    </>
   );
 }
@@ -86,13 +81,9 @@ function ClaimPageContent() {
 export default function ClaimsPage() {
   return (
-    <Suspense
-      fallback={
-        <div className="min-h-screen bg-gray-950 flex items-center justify-center">
-          <LoadingSpinner variant="primary" size="xl" />
-        </div>
-      }
-    >
-      <ClaimPageContent />
-    </Suspense>
+    <EntryPage className="gap-6 md:w-100">
+      <Suspense fallback={<LoadingSpinner variant="primary" size="lg" />}>
+        <ClaimPageContent />
+      </Suspense>
+    </EntryPage>
   );
 }
```

Change `src/app/(public)/auth/page.tsx`:

```diff
@@ -1,8 +1,50 @@
-import { cookies } from "next/headers";
+import type { Metadata } from "next";
 import { redirect } from "next/navigation";
+import { Suspense } from "react";
 
-import AuthPageClient from "@/components/auth/AuthPageClient";
+import { AuthForm } from "@/components/auth/AuthForm";
+import { PosterImage } from "@/components/content/PosterImage";
+import { EntryPage } from "@/components/entry/EntryPage";
+import {
+  EntryPosters,
+  EntryPostersSkeleton,
+} from "@/components/entry/EntryPosters";
 import { safeRedirect } from "@/lib/auth/safe-redirect";
-import { getCurrentUser } from "@/lib/auth/webauthn";
+import { getSessionUser } from "@/lib/auth/session-user";
+import { getInvitePreview } from "@/lib/lists/invites";
+import type { OpenInvite } from "@/lib/lists/types";
+import { tmdbClient } from "@/lib/tmdb/client";
+
+export const metadata: Metadata = {
+  title: "Sign In | WatchThis",
+};
+
+/** The invite someone is on their way to, if it still works. */
+async function inviteAt(path: string): Promise<OpenInvite | null> {
+  const token = path.match(/^\/invite\/([\w-]+)(?:\?|$)/)?.[1];
+  if (!token) return null;
+  try {
+    const invite = await getInvitePreview(null, token);
+    return invite.state === "open" ? invite : null;
+  } catch (error) {
+    // Only decoration here, so signing in must still work.
+    console.error("Failed to load the invite for the sign-in page:", error);
+    return null;
+  }
+}
+
+async function trendingPosters(): Promise<string[]> {
+  try {
+    const { results } = await tmdbClient.getTrending();
+    return results.flatMap(({ poster_path }) => poster_path ?? []);
+  } catch (error) {
+    console.error("Failed to load posters for the sign-in page:", error);
+    return [];
+  }
+}
+
+async function TrendingPosters() {
+  return <EntryPosters posterPaths={await trendingPosters()} phone="fill" />;
+}
 
 export default async function AuthPage({
@@ -11,11 +53,48 @@ export default async function AuthPage({
   searchParams?: Promise<Record<string, string | string[] | undefined>>;
 }) {
-  const session = (await cookies()).get("session")?.value;
-  const user = await getCurrentUser(session);
+  const redirectTo = safeRedirect((await searchParams)?.redirect);
+  if (await getSessionUser()) return redirect(redirectTo);
 
-  if (user !== null) {
-    return redirect(safeRedirect((await searchParams)?.redirect));
-  }
+  const invite = await inviteAt(redirectTo);
+
+  return (
+    <EntryPage
+      posters={
+        invite ? (
+          <EntryPosters posterPaths={invite.posterPaths} phone="hidden" />
+        ) : (
+          <Suspense fallback={<EntryPostersSkeleton phone="fill" />}>
+            <TrendingPosters />
+          </Suspense>
+        )
+      }
+      className="gap-6 md:w-100 md:flex-none"
+    >
+      {invite && <JoiningStrip invite={invite} />}
+      <AuthForm />
+    </EntryPage>
+  );
+}
 
-  return <AuthPageClient />;
+function JoiningStrip({ invite }: { invite: OpenInvite }) {
+  const [posterPath] = invite.posterPaths;
+  return (
+    <div className="flex items-center gap-3 rounded-lg border border-gray-700 bg-gray-800/50 p-3">
+      {posterPath && (
+        <PosterImage
+          posterPath={posterPath}
+          title=""
+          className="h-13 w-9 flex-none rounded-md object-cover"
+        />
+      )}
+      <div className="min-w-0">
+        <p className="truncate text-xs text-gray-300">
+          Joining {invite.ownerUsername}&apos;s list
+        </p>
+        <p className="truncate text-sm font-medium text-gray-100">
+          {invite.listName}
+        </p>
+      </div>
+    </div>
+  );
 }
```

Create `src/components/auth/AuthForm.tsx`:

```tsx
"use client";

import { Fingerprint, Smartphone } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { UAParser } from "ua-parser-js";

import { useAuth } from "@/components/providers/AuthProvider";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { useProgressRouter } from "@/hooks/useProgressRouter";
import { errorMessage, isApiError } from "@/lib/api/client";
import {
  authenticatePasskey,
  isPasskeySupported,
  isPlatformAuthenticatorAvailable,
  registerPasskey,
} from "@/lib/auth/client";
import * as authApi from "@/lib/auth/contract";
import { safeRedirect } from "@/lib/auth/safe-redirect";

/** Whether a registration failure is about the username, to show it there. */
function isUsernameError(error: unknown) {
  return (
    isApiError(error, authApi.registerBegin) &&
    (error.code === "usernameTaken" ||
      (error.issues ?? []).some((issue) => issue.path === "username"))
  );
}

type AuthMode = "signin" | "register";

/** Signs in or creates an account with a passkey, then goes to `?redirect=`. */
export function AuthForm() {
  const router = useProgressRouter();
  const { refreshSession, clearAuth } = useAuth();
  const searchParams = useSearchParams();
  const redirectTo = safeRedirect(searchParams.get("redirect"));

  const [mode, setMode] = useState<AuthMode>(
    searchParams.get("mode") === "register" ? "register" : "signin",
  );
  const [username, setUsername] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [usernameError, setUsernameError] = useState("");
  const [support, setSupport] = useState<
    "checking" | "full" | "limited" | "none"
  >("checking");

  useEffect(() => {
    const checkSupport = async () => {
      if (!isPasskeySupported()) return setSupport("none");
      const available = await isPlatformAuthenticatorAvailable();
      setSupport(available ? "full" : "limited");
    };

    checkSupport();
  }, []);

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!username.trim()) {
      setUsernameError("Username is required");
      return;
    }

    setLoading(true);
    setError("");
    setUsernameError("");

    try {
      const { browser, os } = UAParser(navigator.userAgent);
      await registerPasskey({
        username: username.trim(),
        deviceName: `${browser.name ?? "Unknown Browser"} on ${
          os.name ?? "Unknown OS"
        } ${os.version}`,
      });
      // A failed refresh keeps the held user, who may be someone else.
      clearAuth();
      await refreshSession();
      // Replaced, so going back does not offer to sign in again.
      router.replace(redirectTo);
    } catch (err) {
      const message = errorMessage(err, "Registration failed");
      if (isUsernameError(err)) setUsernameError(message);
      else setError(message);
    } finally {
      setLoading(false);
    }
  };

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();

    setLoading(true);
    setError("");
    setUsernameError("");

    try {
      await authenticatePasskey();
      // A failed refresh keeps the held user, who may be someone else.
      clearAuth();
      await refreshSession();
      // Replaced, so going back does not offer to sign in again.
      router.replace(redirectTo);
    } catch (err) {
      setError(errorMessage(err, "Authentication failed"));
    } finally {
      setLoading(false);
    }
  };

  if (support === "none") {
    return (
      <>
        <Heading title="Passkeys Not Supported">
          Your browser doesn&apos;t support passkeys. Please use a modern browser
          like Chrome, Safari, or Firefox.
        </Heading>
        <Button
          size="lg"
          variant="outline"
          onClick={() => window.location.reload()}
        >
          Refresh Page
        </Button>
      </>
    );
  }

  const registering = mode === "register";

  return (
    <>
      <Heading title={registering ? "Create Account" : "Welcome Back"}>
        {registering
          ? "Pick a username, then confirm with your fingerprint, face or PIN."
          : "Sign in with your fingerprint, face or PIN."}
      </Heading>

      <form
        onSubmit={registering ? handleRegister : handleSignIn}
        className="flex flex-col gap-6"
      >
        {registering && (
          <Input
            label="Username"
            type="text"
            autoComplete="username"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder="Enter your username"
            required={true}
            error={usernameError || undefined}
          />
        )}

        {error && (
          <div
            role="alert"
            className="rounded-lg border border-red-500/30 bg-red-600/20 p-3"
          >
            <p className="text-sm text-red-400">{error}</p>
          </div>
        )}

        {support === "limited" && (
          <div className="flex gap-2 rounded-lg border border-yellow-500/30 bg-yellow-600/20 p-3">
            <Smartphone
              aria-hidden="true"
              className="mt-0.5 h-4 w-4 flex-none text-yellow-400"
            />
            <div>
              <p className="text-sm font-medium text-yellow-400">
                Limited Passkey Support
              </p>
              <p className="mt-1 text-xs text-yellow-300">
                Your device may not support platform authenticators. You can
                still use security keys.
              </p>
            </div>
          </div>
        )}

        <Button
          type="submit"
          size="lg"
          disabled={support === "checking"}
          loading={loading}
        >
          {loading ? (
            registering ? (
              "Creating Account..."
            ) : (
              "Signing In..."
            )
          ) : (
            <>
              <Fingerprint aria-hidden="true" className="mr-2 h-4 w-4" />
              {registering
                ? "Create Account with Passkey"
                : "Sign In with Passkey"}
            </>
          )}
        </Button>
      </form>

      <p className="text-sm text-gray-400">
        {registering ? "Already have an account?" : "Don't have an account?"}{" "}
        <button
          type="button"
          onClick={() => {
            setMode(registering ? "signin" : "register");
            setError("");
            setUsernameError("");
            setUsername("");
          }}
          className="-my-3 rounded px-1 py-3 font-medium text-red-400 hover:text-red-300 focus-visible:ring-2 focus-visible:ring-red-500 focus-visible:outline-none"
        >
          {registering ? "Sign In" : "Create Account"}
        </button>
      </p>
    </>
  );
}

function Heading({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <h1 className="mb-2 text-2xl leading-tight font-bold text-white">
        {title}
      </h1>
      <p className="text-sm text-gray-400">{children}</p>
    </div>
  );
}
```

- [ ] **Step 4: Run the tests and typecheck**

Run: `pnpm exec vitest run src/components/auth src/components/providers "src/app/(public)/auth" && pnpm typecheck`
Expected: PASS.

- [ ] **Step 5: Update the docs**

Change `docs/architecture/routing-and-rendering.md`:

```diff
@@ -5,5 +5,5 @@ WatchThis uses the Next.js App Router with route groups to separate public and a
 ## Route Groups
 
-- **Public**: `src/app/(public)` contains public routes and layout.
+- **Public**: `src/app/(public)` contains public routes and layout. The sign-in and invite pages share a frame, [EntryPage](../../src/components/entry/EntryPage.tsx).
 - **Authenticated**: `src/app/(authenticated)` contains protected pages, each guarded by `requireUser`. A public list is the exception: `/lists/[id]` renders it for anyone, and calls `requireUser` only when the list is not available.
 - **Shell**: `src/app/(authenticated)/(shell)` contains the pages with the app's navigation. The Series Finale story is full screen, so it sits outside.
```

Change `docs/auth/overview.md`:

```diff
@@ -168,5 +168,5 @@ When a request made from the browser fails with `unauthenticated` or `invalidSes
 `/auth?redirect=<path>` returns someone to the page they came from. The value is untrusted, so anything that navigates to it goes through [safeRedirect](../../src/lib/auth/safe-redirect.ts), which allows only paths on this site and otherwise uses `/dashboard`.
 
-`/auth?mode=register` opens on creating an account instead of signing in.
+`/auth?mode=register` opens on creating an account instead of signing in. When `redirect` leads to an invite that works, the page names the list they are joining and shows its posters. Otherwise the posters are trending titles. Neither is needed to sign in: if they cannot be loaded, the form stands alone.
 
 ## Authenticated Pages and Client Session Hydration
```

- [ ] **Step 6: Commit**

```bash
git add src docs
git commit -m "feat: redesign the sign-in page

Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"
```

---

### Task 5: Check it in a browser

**Files:** none. The scripts here are temporary and never committed.

- [ ] **Step 1: Check the pages against a throwaway database**

Use a Postgres container of your own on a free port, never one you did not start. Seed an owner, a member and an outsider, a public list with seven titles and an empty private list, and create links with `createInvite`: can edit, can view, and single use. Sign people in with `createSessionToken`, and use a CDP virtual authenticator for new accounts.

| Check | Expected |
| --- | --- |
| Invite at 390, 820 and 1280px, signed out and signed in | Matches `InviteLanding`, `InviteLandingDesktop`, `InviteJoin` |
| Unknown link | Matches `InviteDead` |
| Owner or member opens a link | Goes to the list |
| New person: link, Create Account to Join, passkey, Join List | Ends on the list as a member |
| Someone else with the same single-use page still open presses Join List | "This invite no longer works" |
| HTML of the invite page | `noindex`, names the list, and does not contain its id |
| Sign-in at 390, 820 and 1280px, both modes, with and without an invite | Matches `AuthPhone`, `AuthDesktop`, `InviteSignUp`, `InviteSignUpDesktop` |
| Sign-in at 375 x 640 and 375 x 520 | Posters drop to one row, then none; the form is never squeezed |
| TMDB failing | The form stands alone |

- [ ] **Step 2: Run the end-to-end suite**

The sign-in page is behind every signed-in spec. Follow `e2e/series-finale/README.md`.
Expected: the same results as on the base branch.

- [ ] **Step 3: Clean up and run every check**

Stop what you started, delete temporary scripts, then run `pnpm typecheck`, `pnpm lint:ci` and `pnpm test` together. Expected: all pass, and `git status` is clean.
