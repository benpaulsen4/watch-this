# Routing & Rendering

WatchThis uses the Next.js App Router with route groups to separate public and authenticated experiences.

## Route Groups

- **Public**: `src/app/(public)` contains public routes and layout. The sign-in and invite pages share a frame, [EntryPage](../../src/components/entry/EntryPage.tsx).
- **Authenticated**: `src/app/(authenticated)` contains protected pages, each guarded by `requireUser`. A public list is the exception: `/lists/[id]` renders it for anyone, and calls `requireUser` only when the list is not available.
- **Shell**: `src/app/(authenticated)/(shell)` contains the pages with the app's navigation. The Series Finale story is full screen, so it sits outside.

Route-group directory names (like `(authenticated)`) are not part of the URL path; they are only for organization. For example, `src/app/(authenticated)/(shell)/dashboard/page.tsx` routes to `/dashboard`.

## Server Components First

Pages are written as server components by default, with client components used only where necessary (interactive UI, hooks, browser-only APIs).

Practical examples:

- A server page can read cookies and fetch data before render.
- A client component can manage forms, modals, infinite scroll, and use React Query.

## Authenticated Guarding Strategy

There are two distinct enforcement layers:

- **API protection** is enforced on the server by `authedRoute`, which authenticates through `withAuth` before validating any input.
- **Page protection** is enforced during each authenticated page's server render by `requireUser(pathname)`, which redirects to `/auth?redirect=<path>`. If the session expires while a page is open, `AuthProvider` refreshes the route so the same check runs. A public list needs no session, so it shows its signed-out view instead.

The shell layout reads the same session to draw the navigation, but it never redirects: guarding stays with the page, and a public list opened without an account gets the signed-out bar. A page can override which navigation item is marked by rendering [NavSelection](../../src/components/shell/NavSelection.tsx). Both read the session through `getSessionUser`, which is wrapped in React's `cache`, so one render does one lookup.

Relevant code:

- Page guard: [requireUser.ts](../../src/app/%28authenticated%29/requireUser.ts)
- Shell layout: [layout.tsx](../../src/app/%28authenticated%29/%28shell%29/layout.tsx) and [AppShell.tsx](../../src/components/shell/AppShell.tsx)
- Session lookup: [session-user.ts](../../src/lib/auth/session-user.ts)
- API wrappers: [route.ts](../../src/lib/api/route.ts) and [api-middleware.ts](../../src/lib/auth/api-middleware.ts)

## Rendering Model (Mental Model)

```mermaid
flowchart TD
  A[Next.js Server Component Render] --> B{Needs interactivity?}
  B -- No --> C[Render server component only]
  B -- Yes --> D[Render server component shell]
  D --> E[Embed client component island]
  E --> F[Client hydrates island]
```

## Suspense & Loading States

Interactive modules and data-heavy sections can be wrapped in Suspense at the page level. This keeps the initial server render fast while allowing client data fetching (React Query) to proceed independently.

## Navigation Progress Bar

Because most pages are server components, a client-side navigation waits on a server render before the URL changes. A thin red-to-orange bar along the top of the viewport covers that wait.

- The bar is mounted once in the root layout: [NavigationProgress.tsx](../../src/components/ui/NavigationProgress.tsx).
- Link clicks start it automatically. A document-level click listener catches any same-origin `<a>` (including `next/link`), skipping modifier clicks, cancelled clicks, `target="_blank"`, downloads, and same-URL or hash-only links.
- Programmatic navigation uses `useProgressRouter` from [useProgressRouter.ts](../../src/hooks/useProgressRouter.ts) in place of `useRouter`; its `push` and `replace` start the bar, and everything else (`refresh`, `back`, …) passes through untouched. ESLint rejects importing `useRouter` from `next/navigation` outside that hook and tests.
- The bar finishes when the pathname or search params change. It only appears if the navigation takes longer than 120ms, so prefetched routes never flash it.
- Some navigations never change the URL, so the bar also finishes on back/forward (`popstate`), on a back/forward-cache restore (`pageshow` with `persisted`), on a navigation to the current URL, and after 15 seconds regardless ([navigation-progress.ts](../../src/lib/navigation-progress.ts)).
