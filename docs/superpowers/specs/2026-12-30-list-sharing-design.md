# List Sharing: Invites and Public Lists — Design

Date: 2026-12-30
Status: Mockups approved; awaiting spec review
Mockups: https://claude.ai/artifact/TLRrcrCpi2tXFsAcZMG373

## Summary

Today a list can only be shared with someone whose username you already know, and
a public list can only be opened by someone with an account. This work adds:

1. **Invite links.** The owner creates a link or QR code that lets a set number
   of people join. Someone without an account can sign up from it and join in the
   same visit.
2. **Public lists without an account.** Anyone with the link can view a public
   list, read-only.
3. **A new Share dialog** that brings people, invite links and the public link
   together.
4. **A redesigned auth page**, because it is one of the first pages an invited
   person sees.

## Dependency

Implementation starts only after the
[shared UI foundation](./2026-12-30-shared-ui-foundation-design.md) has merged
(its spec is on the `homepage-for-you-release-calendar` branch until then). This spec uses these parts of it: `AppShell`, `TopBar`,
`PageHeading`, `PosterGrid`, `ContentCard` with `readOnly`, `getSessionUser()`,
and the overridable selected nav item.

## Non-goals

- Discovery of public lists. They are not listed, searchable or indexed anywhere.
- Email, notifications, or a pending-invitations inbox.
- Asking for consent when someone is added by username. That stays instant.
- Letting anyone but the owner invite people.
- Copying someone else's public list into your own.
- The Discover and calendar dialogs, which reuse the `Modal` header built here.

## Decisions

| Decision | Choice | Why |
| --- | --- | --- |
| Public link address | The existing `/lists/[id]` | Links already shared keep working. List ids are random v4 UUIDs, so they cannot be guessed. |
| Lists that are already public | Open to signed-out visitors at launch | Decided. No migration and no second opt-in. |
| Invite address | `/invite/[token]`, separate from the list | An invite grants membership. The list address never does. |
| Token storage | Plain text, 128 random bits | The owner can reopen a link and its QR code later, so the server must be able to show it again. It only allows joining one list, expires, and can be revoked. |
| Expiry | Always 7 days | A forgotten link should not stay open. Shown once the link exists, not on the create screen. |
| Uses per link | 1 to 25, default 1 | Single use is the safe default. The cap keeps a link from becoming a public sign-up page. |
| Carrying the invite through sign-up | The existing `?redirect=` parameter | The invite page is the state. No cookie, no storage, and it survives a reload. |
| Joining | Always one explicit tap | A link must not change someone's account by being opened. On synced lists, joining also shares watch status. |
| Counting uses | One row per person per link | Gives an exact count and stops a removed person rejoining with the same link. |
| Read-only list data | Rendered on the server | No new public API. Every `/api/lists/*` route keeps requiring a session. |

## 1. Data model

One new migration, two tables. Nothing existing changes.

**`list_invites`**

| Column | Type | Notes |
| --- | --- | --- |
| `id` | uuid | Primary key |
| `list_id` | uuid | FK → `lists`, cascade, indexed |
| `token` | varchar(32) | Unique. 16 random bytes, base64url (22 characters) |
| `permission_level` | varchar(20) | `collaborator` or `viewer` |
| `max_uses` | integer | Check constraint: 1 to 25 |
| `expires_at` | timestamptz | Creation + 7 days |
| `created_at` | timestamptz | |

**`list_invite_uses`**

| Column | Type | Notes |
| --- | --- | --- |
| `invite_id` | uuid | FK → `list_invites`, cascade |
| `user_id` | uuid | FK → `users`, cascade, indexed |
| `created_at` | timestamptz | |

Primary key `(invite_id, user_id)`.

Revoking a link deletes its row. People who joined keep their access. Creating a
link also deletes that list's expired ones, so no scheduled job is needed.

## 2. Access levels

Access rules are currently repeated in each query. Add one function in
`src/lib/lists/access.ts`:

```ts
type ListAccess = "owner" | "collaborator" | "viewer" | "visitor" | "anonymous";

getListAccess(userId: string | null, listId: string): Promise<ListAccess | null>
```

`visitor` is signed in but not a member, on a public list. `anonymous` is signed
out, on a public list. `null` means no access, or no such list; callers cannot
tell which.

| | Owner | Can edit | Can view | Visitor | Signed out |
| --- | --- | --- | --- | --- | --- |
| View items | ✓ | ✓ | ✓ | ✓ | ✓ |
| Own watch status and status filter | ✓ | ✓ | ✓ | ✓ | – |
| Add and remove items | ✓ | ✓ | – | – | – |
| Recommendations | ✓ | ✓ | ✓ | – | – |
| Share dialog | Manage | People, public link, leave | People, public link, leave | – | – |
| Invite, change roles, remove people, make public | ✓ | – | – | – | – |

`getList` and `getListItems` accept a null user and return the access level with
their data. With a null user, `getListItems` skips the watch-status join, ignores
any status filter, and does not enrich items with status. `getAllCachedContent`
takes a nullable user for the same reason.

The current queries join every collaborator and take the first row. For a public
list that row may belong to someone else, so the viewer's own permission has to
be looked up by user id.

What a visitor or signed-out person receives is limited to: list name,
description, type, item count, items, and the owner's username. The number and names of
other members, the sync setting and internal ids that the page does not need are
not sent to the browser. `GET /api/lists/[id]` returns the same reduced data to a
visitor.

## 3. Invite service and API

`src/lib/lists/invites.ts`, with contracts and schemas following
[API conventions](../../api/conventions.md).

| Endpoint | Method | Who | Purpose |
| --- | --- | --- | --- |
| `/api/lists/[id]/invites` | `GET` | Owner | Unexpired links with uses, including full ones |
| `/api/lists/[id]/invites` | `POST` | Owner | `{ permissionLevel, maxUses }` → the link |
| `/api/lists/[id]/invites/[inviteId]` | `DELETE` | Owner | Revoke |
| `/api/invites/[token]/accept` | `POST` | Signed in | Join → `{ listId }` |

A link is returned with its full `url`, built with `getSiteUrl`.

`GET /api/lists/[id]/collaborators` opens up from the owner to all members, for
the member view of the dialog. Visitors get the same 404 as for a list that does
not exist. `DELETE /api/lists/[id]/collaborators/[userId]` also accepts a member
removing themselves.

### Accepting

In one transaction:

1. Lock the invite row (`SELECT … FOR UPDATE`). Missing → `invalid`.
2. If the person is the owner or already a member, return the list and use
   nothing. This runs before the checks below, so a double tap, or a member
   opening a dead link, still reaches the list.
3. If it has expired, all uses are taken, or this person has already used it →
   `invalid`.
4. Insert the use and the collaborator row.

The lock means two people cannot take the last place. `invalid` is one 404 error
with one message, so a response never says why a link does not work.

Someone who was removed, or who left, cannot rejoin with the link they used
before. They could with a
different active link, so the remove confirmation says to revoke links that are
still active, if there are any.

### Activity

- Joining records `COLLABORATOR_ADDED` for the person who joined, with
  `via: "invite"`. It reads: joined "Friday movie night".
- Leaving records `COLLABORATOR_REMOVED` for the person who left, with
  `self: true`. It reads: left "Friday movie night".
- Both set `isCollaborative`, so the owner sees them in the activity feed. That
  is how the owner learns someone joined.

As elsewhere in the lists service, a failed activity write never fails the action.

### Protection

No new rate limit: a 128-bit token cannot be found by trying, and creating or
accepting needs a session. The token does appear in the page address, so the
`Analytics` and `SpeedInsights` components in the root layout get a `beforeSend`
that replaces `/invite/<token>` with `/invite/[token]`. The root layout is a
server component and cannot pass a function to them, so they move into a small
client component. The existing referrer
policy already keeps the path from other sites.

## 4. Share dialog

`ShareListModal` replaces `CollaborationModal`. It has three views in one dialog:
main, New Invite Link, and Invite Link.

### Owner

- **Invite People:** username, role and Add, as today, then a Create an Invite
  Link row that opens the second view.
- **People with Access:** the owner, then members with a role menu: Can edit,
  Can view, Remove. Remove asks for confirmation.
- **Active Invite Links:** only links with places left. "2 of 5 joined", role,
  expiry date, and Show. The section is hidden when there are none.
- **Public Link:** a switch that saves immediately and returns to its old state
  if saving fails. The link and Copy appear while it is on.

**New Invite Link:** Can edit or Can view, a 1 to 25 stepper, Create Link. The
hint reads "Single use" at 1 and "Stops working after 5 people" above it.

**Invite Link:** QR code, link with Copy, Share with Another App, how many have
joined, expiry, Revoke Link. While open it refreshes every 5 seconds, so the
owner sees someone join when they scan the code in person. Share with Another App
uses the browser's share sheet and is hidden where that is unavailable. If
copying is blocked, the link text is selected instead.

### Member

People with Access without controls, the public link if there is one, "Only
<owner> can invite people.", and Leave List. Leaving asks for confirmation, then
returns to My Lists. This replaces today's message that only the owner can manage
collaborators.

### Wording

"Can edit" and "Can view" replace "Collaborator" and "Viewer" in the interface.
The stored values stay `collaborator` and `viewer`.

### List Settings

The public switch leaves the edit form, and `isPublic` leaves the update it
sends. Otherwise saving an old form would undo a change made in Share. The create
form keeps the switch, because a new list has no Share dialog yet, with the new
label and text. Its current text says public lists can be discovered, which was
never true.

### `Modal` header

Back and close become matching 36px `gray-800` circles, vertically centred. A new
optional `onBack` shows the back button. The three existing users of `Modal` get
the new header with no change of their own. The browser's back gesture still
closes the dialog; it does not step between views.

## 5. Invite page

`src/app/(public)/invite/[token]/page.tsx`, rendered on the server with `TopBar`
showing the logo alone.

| State | What they see |
| --- | --- |
| Already a member, or the owner | Redirect to the list |
| Link works, signed out | The invite, Create Account to Join, I Have an Account |
| Link works, signed in | The invite, Join List, Not Now, "Signed in as june" |
| Link does not work | "This invite no longer works", Go to WatchThis |

Expired, full, revoked and unknown links look the same. Not Now goes to the
dashboard. If the link stops working between opening the page and tapping Join
List, the page switches to the last state.

**The invite** shows the owner, list name, item count, number of people including
the owner, up to four of the newest posters, and what joining means:

- Can edit: "You can add and remove items."
- Can view: "You can see the list, but not change it."
- Synced, can edit: "This list syncs watch status. When a member updates one of
  its items, everyone's status changes, including yours."
- Synced, can view: "This list syncs watch status. When a member who can edit
  updates one of its items, your status changes too."

The last one differs because people who can only view receive synced changes but
never cause them.

One more line follows, whatever the access: "You may appear in other members'
Series Finale, and they may appear in yours." Sharing those statistics is on by
default, and Profile has the setting to turn it off.

Posters sit beside the text from `md` and in one row above it on phones. With no
posters, the text stands alone.

**Link preview.** Title: Join "Friday movie night" on WatchThis. Description:
harper invited you. A link that does not work gets a generic title. Loading a
preview never uses up the link.

## 6. Auth page

One form for signing in, creating an account, and both of those from an invite.

- `TopBar` with the logo alone, over the landing page's red and orange glow.
- From `md`: posters on the left, form on the right. On phones: posters fill the
  space above the form, dropping to one row and then none as the form needs more
  room.
- One red button. The fingerprint badge, gradient button and large logo go.
- The username error, general error, limited-support notice and unsupported-
  browser message all stay.
- Button names stay the same ("Sign In with Passkey", "Create Account with
  Passkey"), so the end-to-end helpers keep working.

**Posters.** With an invite, they are the list's. Otherwise they are the first
four titles with posters from `tmdbClient.getTrending`, which is already cached
for an hour. If TMDB fails, the form is centred without them. They are decorative
and hidden from screen readers.

**From an invite.** When `redirect` points at an invite that works, the server
loads it and the form shows "Joining harper's list" with the list name. On phones
this strip replaces the posters.

**Parameters.** `mode=register` opens on Create Account. Switching between the
two keeps `redirect`.

**Redirect safety.** The server checks `redirect`, but the form reads the raw
value again and navigates to it, so a crafted link could send someone to another
site after signing in. Both will use one helper, `safeRedirect`, that resolves
the value against the site's own origin and falls back to `/dashboard`. This has
to land before `redirect` is used more widely.

The page for adding a passkey from another device (`/auth/claim`) uses the same
layout, without posters.

## 7. Public list view

### Page

`/lists/[id]` stays in the `(shell)` group and uses `getSessionUser()` in place
of `requireUser`:

- `getListAccess` returns a level → render for that level.
- `null` and signed out → `/auth?redirect=…`, for private and unknown lists alike,
  so the response does not confirm a list exists.
- `null` and signed in → not found, as today.

It is one page for every level, with the access level passed down. `ListHeader`
stops working out ownership from `useUser()`.

**Signed out:** the signed-out top bar; heading with "harper • 24 items" and the
description; the sort control; read-only cards; the panel below.

**Visitor:** full navigation with nothing selected, the same heading, their own
statuses and the status filter. No back arrow, Share, Settings, Add Content or
recommendations. Opening a title gives them the normal details dialog, because
tracking it does not change the list.

The page tells `AppShell` that nothing is selected through a small client
component. On a direct load, Lists can appear selected until the page becomes
interactive. That is accepted.

**Empty list:** "Nothing here", without the Add Content button for people who
cannot add.

### "Keep a list like this with your friends"

Shown to signed-out visitors only, below the items. Up to five posters from the
list are fanned out on the right, or below the text on phones. With fewer than
three posters, the text stands alone. Create Your Own List goes to
`/auth?mode=register&redirect=/lists`.

### Title details

`ContentDetailsModal` loads details, streaming and status from routes that need a
session. Split its frame (backdrop, poster, title, badges, rating and date) into
`ContentDetailsFrame`, used by both the existing dialog and a new
`PublicContentDetails`.

`PublicContentDetails` makes no requests. It shows what the page already has, plus
the overview and TMDB credit. In place of the status picker: Track this, Add to a
list, and "You'll need to sign in first." All three go to the auth page.

They return to the list with `?open=tv-95396`, which reopens the same title in
the normal dialog. Without it, someone who chose Track this would come back to
the list and have to find the title again. The parameter is removed once the
dialog opens, and ignored if the title is not in the list.

### Search engines and link previews

- The list and invite pages send `noindex, nofollow`.
- `/lists` comes out of the disallowed paths in `robots.ts`, and `/invite` is not
  added. A crawler that is not allowed to read a page never sees its `noindex`,
  so the address could still be indexed, and chat apps could not show a preview.
- A public list's preview has its name, owner and item count. A private list's
  metadata is generic and never includes its name.

## 8. Testing

Test-driven, following [the testing overview](../../testing/overview.md).

- **Access:** every level against every action in the table; a public list with
  other collaborators does not give a visitor their permission; a null user gets
  no status data.
- **Invites:** create, list, revoke; owner-only; limits on `maxUses`; accepting
  as a new member, existing member and owner; expired, full, revoked and reused
  links all return the same error; a removed member cannot reuse a link.
- **Concurrency:** two accepts racing for the last place, and the same person
  accepting twice at once. Unit tests mock the database, so these run as a script
  against a throwaway Postgres.
- **Leaving:** members can remove themselves only; the owner cannot leave.
- **`safeRedirect`:** absolute URLs, `//host`, `/\host`, `javascript:`, encoded
  forms, and normal paths with queries.
- **Components:** each Share dialog view for owner and member; the public switch
  rolling back; each invite page state; auth modes and notices; the public page
  has no edit controls and makes no requests to authenticated routes; `?open=`.
- **Metadata:** a private list's name never appears for someone without access.
- **End to end:** one new spec in the existing harness: the owner creates a
  single-use link; a signed-out person opens it, creates an account and joins; a
  second person finds it no longer works; a signed-out visitor views a public list
  and is sent to sign in from a private one. It changes data, so it belongs with
  the mutating specs. The existing suite runs too, since the auth page changes.
- **By eye:** every mockup at 390, 820 and 1280px, a QR code scanned with a real
  phone, and a link preview in a real chat app from a preview deployment.

## 9. Documentation

- Help: `share-a-list-with-collaborators` and `manage-collaborator-permissions`
  rewritten for links, the new role names and leaving; `create-and-manage-lists`,
  `create-an-account-with-passkeys` and `what-is-watchthis` updated. Screenshots
  `manage-collaborators.png` and `create-account.png` retaken.
- `docs/domain/lists.md`, `docs/domain/activity.md`, `docs/database/schema.md`,
  `docs/auth/overview.md`, `docs/architecture/routing-and-rendering.md`,
  `docs/api/openapi.yaml`.
- The `TODO(FOLLOW-UP)` in `activityUtils.ts` about consent is replaced with a
  note that adding by username is instant by decision, and invite links ask first.

## 10. Rollout

A stack of four PRs on top of the foundation, merged together from the bottom.
Each leaves the app working on its own. The server work (access levels, the
migration, the invite service and routes, `safeRedirect`) became a PR of its own,
below these three. Run the migration before the new code goes live.

1. **Public list view.** The public page, title details, `noindex` and the
   `mode` parameter. The public switch stays in
   List Settings for now, with corrected text.
2. **Invites and auth page.** The invite page, auth redesign, analytics
   redaction.
3. **Share dialog.** `Modal` header, `ShareListModal`, leaving a list, the public
   switch moving out of List Settings, help articles.

There is no feature flag. The migration only adds tables, so rolling back the
code is safe.

## Risks

| Risk | Handling |
| --- | --- |
| A page opened to signed-out visitors leaks private data | One access function, a fixed list of fields for non-members, and tests for each level |
| An invite link is posted somewhere public | Single use by default, a cap of 25, 7-day expiry, revoke, and the owner sees who joined |
| People do not realise sync changes their own statuses | Stated on the invite page before they join |
| Owners of public lists did not expect signed-out viewers | Accepted. The switch text says so, and they can turn it off |
| The auth redesign breaks passkey sign-in | The ceremony code does not change. The end-to-end suite covers both flows |
