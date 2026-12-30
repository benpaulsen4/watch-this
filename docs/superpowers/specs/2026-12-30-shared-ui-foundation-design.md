# Shared UI Foundation — Design

Date: 2026-12-30
Status: Direction approved from mockups; awaiting spec review
Mockups: https://claude.ai/artifact/Kq8E3ysmGedrMMMKrJxYiY (pages "Cards" and
"Lists and other pages")

## Summary

The first of four pieces of the 2026-12 redesign. It replaces the parts every
screen shares: the content card, the list card, the poster grid, the navigation,
the page heading and the button sizes. It ships as one PR, before anything else
in the redesign and before the list-sharing work, because both build on it.

The other three pieces (release calendar, homepage, Discover filters) are
outlined in [the briefs](./2026-12-30-redesign-briefs.md).

There are no database, API or TMDB changes in this PR.

## Goals

- One content card and one list card, identical at every size and on every page.
- One navigation, on every signed-in page, that does not depend on the page
  requiring a session.
- One page heading that every signed-in page uses.
- `/lists/[id]` can later render for a signed-out visitor without the
  navigation or the layout having to change again.

## Non-goals

- For You, the reason strips and the tick on cards (homepage spec).
- The Calendar page and its nav item (calendar spec).
- New Discover filters. The current filter panel keeps working inside the new
  heading until that spec ships.
- Signed-out and non-member list access, the Share dialog, the auth page (list
  sharing work).
- Dialog headers and a back button in `ui/Modal`. List sharing owns the agreed
  36px round back and close buttons. The calendar and Discover dialogs reuse them.
- The public landing page and Help Center. They keep their own headers.
- The Series Finale story. It is full screen and stays without navigation.

## Decisions

| Decision | Choice | Why |
| --- | --- | --- |
| Why redesign the content card | The current card crops posters | On a 390px phone the poster is about 133×256, so a 2:3 image loses roughly a fifth of its width. Removing the box and padding shows the whole poster and reads better in a dense grid. |
| Where the navigation renders | A layout in a new `(shell)` route group | It survives page changes without remounting, and the story can sit outside it. |
| Who decides signed in or out | The layout reads the session but never redirects | `requireUser` stays the auth boundary in each page, as its comment explains. A null user gets the signed-out bar. |
| Calendar tab | Not shown until the page exists | No dead link, no "coming soon". |
| Phone and desktop switch | Tab bar below `md` (768px), top nav from `md` | At 768px the logo, nav and profile button fit on one line. With Calendar added they still fit at 820px, as mocked. |
| Keep `PageHeader` | Yes, for Help Center only | It is a public page with its own back link. Props nobody else uses are removed. |

## 1. Navigation shell

### Routes

Add `src/app/(authenticated)/(shell)/layout.tsx` and move these under it, with
no URL changes: `dashboard`, `activity`, `lists`, `search`, `profile` and
`series-finale/[period]/page.tsx`. `series-finale/[period]/story` stays where it
is, outside the group.

### Session

`getCurrentUser` verifies a token and reads the database on every call. The
layout and the page would each call it, so add `getSessionUser()` in
`src/lib/auth/session-user.ts`: it reads the cookie, calls `getCurrentUser`, and
is wrapped in React's `cache`. The layout, `requireUser`, `ListItems` and
`ListRecommendations` use it. API routes are unchanged.

`getCurrentSession` (`src/lib/auth/client.ts`) currently returns null for every
failure, so a dropped connection, a 500 or a 429 looks the same as being signed
out. With navigation depending on it, a signed-in person would see Sign In. It
will return null only when the server says there is no session (`unauthenticated`
or `invalidSession`) and rethrow anything else, which `AuthProvider` already
catches and records in `error`.

The layout carries a comment saying it must never redirect, because
`lists/[id]` will become readable without an account.

### `AppShell`

`src/components/shell/AppShell.tsx` takes `user: ClientUser | null` and
`children`. It renders:

- **Top bar:** sticky, 64px, the current header's border, background and blur.
  The WatchThis logo on the left links to `/dashboard`, or `/` when signed out.
  It is its own component, `TopBar`, with an optional centre and right side, so
  the auth and invite pages can use it with the logo alone.
- **Top nav, from `md`:** centred, icon plus label: Home, Lists, Discover.
- **Profile button, right:** today's secondary button with the picture, and the
  username from `sm`. Links to `/profile` and is always named "Profile for
  <username>".
- **Tab bar, below `md`:** fixed to the bottom, 68px plus
  `env(safe-area-inset-bottom)`, the same items with icon over label. This needs
  `viewportFit: "cover"` in the root `viewport` export.
- **Signed out:** the logo and an outline Sign In button linking to
  `/auth?redirect=<current path and query>`. No nav, no tab bar.

The shell adds bottom padding below `md` so the tab bar never covers content.
Its layers stay below modals (`z-50`).

Once `AuthProvider` has loaded without an error, its user decides both whether the
bar is signed in and what the profile button shows. While it is loading, or if the
check failed, the layout's user does. A layout
does not re-render on client navigation, so without this a changed picture, or a
sign-in from a public page, would stay stale until a reload.

### Selected item

| Item | Selected on |
| --- | --- |
| Home | `/dashboard`, `/activity` |
| Lists | `/lists` and below |
| Discover | `/search` |
| Profile button | `/profile`, `/series-finale/[period]` |

Selected uses the My Profile sidebar's style: `bg-red-500/20`,
`border-red-500/30`, `text-red-400`, plus `aria-current="page"`. Each list has
an accessible name, and only the visible one is exposed to assistive technology.

The selected item is worked out in one place and passed to both navs, and it can be
overridden, including with "none". Links do not check the path themselves. List
sharing needs this for signed-in people viewing a public list they have not
joined, and owns how that page reports it.

## 2. Page heading

`src/components/shell/PageHeading.tsx`:

| Prop | Purpose |
| --- | --- |
| `title` | The `h1`: 24px, bold. Wraps instead of truncating. |
| `back` | `{ href, label }`. A 40px arrow button beside the title. |
| `meta` | A line under the title, such as "Private • 3 collaborators • 24 items". |
| `description` | Plain text, see below. |
| `actions` | Buttons, on the right from `sm`, below the text on phones when they do not fit. |

Used by:

| Page | Back | Actions |
| --- | --- | --- |
| My Lists | – | Archive, Create List |
| Archived Lists | My Lists | – |
| Inside a list | My Lists | Share, Settings, Add Content |
| Discover | – | Filters (until the Discover spec) |
| Activity Timeline | Home | – |
| My Profile | – | Logout |
| Series Finale recap | My Profile, data tab | Play as story, Share |

The dashboard has no page heading: its sections have their own.

**List description.** Replaces the bordered card. It sits under the title in
`gray-300`, at most 65 characters wide. Below `md` it is clamped to three lines
with a "Show more" / "Show less" button, shown only when the text overflows.
Descriptions can be 500 characters.

**Inside a list on phones.** The three actions share one row at equal width:
Share, Settings, Add. "Add" keeps the accessible name "Add Content". On My Lists,
Archive becomes a 40px icon button named "Archive" and Create List keeps its
label.

**Discover.** The "Discover Content" heading goes, because it repeats the page
title. "Search Results for …" stays while searching.

**My Profile.** From `lg` the sidebar is unchanged. Below `lg` the four sections
become one row of tabs, Profile, Security, Streaming and Data, in the
segmented style of `StatusSegmentedSelector`. The round icons beside each setting
are hidden below `sm` to give the text room.

**Series Finale recap.** The failure notice for sharing sits at `top-16`, which
is still directly under the bar, so it stays correct.

## 3. Content card

`ContentCard` keeps its name, props and behaviour, including the poster morph,
long-press to complete, and the completion overlay. Its look changes:

- No border, background or padding. The article is a poster, then text, 12px
  apart.
- **Poster:** 2:3, 12px radius, a 1px `gray-800` ring so dark art keeps an edge.
  Uses `next/image` with `fill` and a `sizes` that matches the grid.
- **On the poster:** rating top left, status badge bottom right, as today. The
  rating is hidden when there is none, instead of showing "N/A".
- **Text:** title (16px, one line, truncated), then "Movie · 2016" in `gray-400`,
  replacing the two badges, then "Added …" when shown.
- **Hover:** lifts 4px and the title turns `red-400`. **Focus:** a red ring
  around the card.
- **No poster:** the grey block with the play icon, at 2:3.

**Undated titles.** The cache stores a missing date as the Unix epoch, so an
unscheduled title can show "1970" today. The card shows "TBA" for the epoch and
for an invalid date.

**`readOnly`.** A new prop for signed-out visitors: no status badge, no
long-press and no long-press description for screen readers, but the card still
opens its details. Nothing uses it in this PR. It
is included because the list-sharing work needs it and it is only a condition on
code being rewritten here.

**Semantics.** `Card` currently supplies `role="button"` and `tabIndex` to the
card. If the new markup stops using `Card`, it has to set both itself. The
existing keyboard test covers this.

`ContentCardSkeleton` takes the same shape: a pulsing 2:3 block and two bars.

## 4. Poster grid

`src/components/content/PosterGrid.tsx` replaces eight copies of
`grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-6`:

| Width | Columns |
| --- | --- |
| Phone | 2 |
| `sm` | 3 |
| `md` | 4 |
| `xl` | 6 |

The gap stays 24px. The extra steps are needed because posters now keep their
shape: two columns at 820px would make each one over 550px tall.

It takes `children`, and a `skeletonCount` for loading states, so a skeleton can
never use a different grid from the content that replaces it. The dashboard's six
trending items show four between `md` and `xl`, to avoid a half-empty row.

## 5. List card

`ListCard` keeps its props and changes its look to match:

- **Artwork:** an 8:3 strip with a 12px radius, holding up to four whole posters,
  2px apart.
- **One to three posters:** centred at the same size, over a darkened, blurred
  copy of the same posters. The blur is decorative (`aria-hidden`), static, and
  only rendered in this case.
- **Empty:** the popcorn icon and "Nothing here", as today.
- **Text:** the name (16px, one line), then "Movies · 24 items". On the right, in
  the same line: Public, Sync and the collaborator count, each only when it
  applies. Private is the default and is no longer shown.
- Hover, focus and the ring match the content card.

"1 collaborators" becomes "1 collaborator" wherever the words appear, and
"1 items" becomes "1 item".

The grid stays at one, two (`md`) and three (`lg`) columns, with a 32px row gap.

## 6. Buttons

Rule: secondary buttons are the same height as primary ones, 40px. `size="sm"`
stays only for controls repeated inside dense rows.

- **Change to default size:** page heading actions, "View All", the list filter's
  sort control, and the buttons on My Profile, including Save and Cancel, except
  those repeated in a row per passkey or per provider.
- **Keep `sm`:** those My Profile rows, `EpisodeTracker`, `ListSelector`,
  `CastTab`, and "Mark Next" in the details modal.
- **Not touched here:** `UpcomingActivityCard` (removed by the homepage spec),
  `CollaborationModal` (replaced by list sharing), and the public pages.

On phones the list's sort control becomes a 40px icon button named with its
current order, so the status filter fits beside it.

## 7. Testing

Test-driven, following [the testing overview](../../testing/overview.md).

- **`AppShell`:** selected item for each route in the table; none on an unknown
  route; the override; signed-out bar and its redirect, query included; the
  profile button's name, and its update when `AuthProvider`'s user changes; the
  navigation stays when the session check fails on a signed-in page.
- **`getCurrentSession`:** null for a 401, rethrows a 500, a 429 and a network
  failure.
- **`PageHeading`:** back link name, actions, description toggle only when the
  text overflows.
- **`ContentCard`:** existing behaviour tests keep passing. New: hidden rating,
  "TBA" for the epoch and an invalid date, `readOnly` hides status and ignores
  long-press.
- **`ListCard`:** zero, one, three and four posters; each marker present and
  absent; singular wording.
- **`getSessionUser`:** null without a cookie. One lookup per request is checked
  by hand, since React's `cache` only works in a server render.
- **Existing tests that change:** the `PageHeader`, `ListHeader`, `ListsClient`
  and dashboard tests that assert on header contents.
- **Series Finale end-to-end:** `70-share-button.e2e.ts` finds Share inside the
  page's `banner` and checks it lies within the bar. Share moves to the heading,
  so both need updating. Run the whole suite, since the recap moves route group.
- **By eye:** every page at 390, 820 and 1280px against the mockups, with real
  TMDB posters. Check the card-to-modal morph, which now starts from a card with
  no background, and an iPhone home-screen install for the safe area.

## 8. Documentation

- Help pages that describe the header or lists: `lists/*`, `discover/*`,
  `getting-started/what-is-watchthis.md`.
- Screenshots under `public/help` that show the old header or cards are retaken.
  `upcoming-activity.png` and `discover-filters.png` wait for their own specs.
- `docs/architecture/routing-and-rendering.md`: the `(shell)` group and
  `getSessionUser`.
- `.design-sync` previews and conventions for `ContentCard`, `ListCard`,
  `PageHeader` and the new components, so future mockups start from the right
  parts. Re-syncing the published design system is a separate manual step.

## 9. Rollout

One PR, no feature flag, in commits that each leave the app working: session
helper, grid, content card, list card, shell and headings, buttons, docs.

The visible in-between state is the dashboard: it gets the new navigation, cards
and grid, but keeps the large "Have you watched this today?" cards until the
homepage spec ships.

## Risks

| Risk | Handling |
| --- | --- |
| Moving pages into a route group breaks a path or import | URLs do not change; the build, the typecheck and the end-to-end suite cover it. |
| The tab bar covers content or a focused input on phones | Shell padding, plus a check on a real device. |
| Large blurred images are slow on old phones | Only lists with one to three items use it, and it never animates. |
| `ListHeader` is changed twice in a row | Only its layout changes here. List sharing replaces its ownership check with a server-side access level, so nothing new is built on it. |

The list-sharing thread has reviewed this spec and its points are included.
