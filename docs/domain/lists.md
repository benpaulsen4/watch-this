# Lists Domain

Lists are the core collaborative feature: users create lists of movies/TV items, optionally share them with collaborators, and can enable cross-user syncing of watch status and TV progress.

Primary references:

- Service: [lists/service.ts](../../src/lib/lists/service.ts)
- Types: [lists/types.ts](../../src/lib/lists/types.ts)
- API routes: [app/api/lists](../../src/app/api/lists)
- Recommendations: [lists/recommendations.ts](../../src/lib/lists/recommendations.ts), on the engine shared with [For You](./for-you.md) in [recommendations/engine.ts](../../src/lib/recommendations/engine.ts)
- Recommendations UI: [ListRecommendations](../../src/components/lists/ListRecommendations.tsx)
- Sync helpers (status): [syncStatusToCollaborators](../../src/lib/activity/activityUtils.ts)
- Sync helpers (schedules): [schedules/service.ts](../../src/lib/schedules/service.ts)
- Sync helpers (episodes): [syncEpisodeStatusToCollaborators](../../src/lib/episodes/episodeUtils.ts)

Related domains:

- Content status: [content-status.md](./content-status.md)
- Schedules: [schedules.md](./schedules.md)
- Episodes: [episodes.md](./episodes.md)

## Concepts

- **List**: a named container owned by a single user. Lists can be archived, made public, and configured to sync watch status.
- **List type**: constrains what items can be added: `movies`, `tv`, or `mixed`.
- **List item**: membership row `(listId, tmdbId, contentType)` plus a timestamp for ordering.
- **Collaborator**: a user with access to a list. Collaborators are tracked with a `permissionLevel` (`collaborator` / `viewer`). `viewer` is read-only for list content.
- **Invite link**: lets up to a set number of people (1 to 25) join a list with a chosen permission level. Links last 7 days.
- **Sync watch status**: if enabled, a user’s status/schedule/episode updates can propagate to other members of the shared list (see [Sync Watch Status](#sync-watch-status)).

## Data Model

Tables live in [schema.ts](../../src/lib/db/schema.ts).

- `lists`
  - Owner: `owner_id` (FK → `users.id`, cascade on delete)
  - Settings: `list_type`, `is_public`, `is_archived`, `sync_watch_status`
  - Timestamps: `created_at`, `updated_at`
- `list_items`
  - FK: `list_id` (cascade on delete)
  - Identity: unique `(list_id, tmdb_id, content_type)`
  - Timestamp: `created_at` (used for sorting)
- `list_collaborators`
  - FK: `list_id` + `user_id` (both cascade on delete)
  - Identity: unique `(list_id, user_id)`
  - `permission_level` string (default `collaborator`)
- `list_recommendations_cache`
  - FK: `list_id` (cascade on delete), unique `(list_id)`
  - `recommendations`: JSON array of `{ tmdbId, contentType }` keys
  - `items_updated_at`: latest list item timestamp at time of generation
  - `updated_at`: cache freshness timestamp (used for time-based invalidation)

List UI and API responses are hydrated from the TMDB cache (`tmdb_cache`) and enriched with user status via the content-status domain.

## Access Control

Every `/api/lists/*` route requires a session through `authedRoute`. The table below is what the person may then do with a list, in the terms of [getListAccess](../../src/lib/lists/access.ts). `getList`, `getListItems`, `listListCollaborators` and the owner's [invite functions](../../src/lib/lists/invites.ts) use it. The functions that update or delete a list, or add, change or remove a member, check ownership themselves and use it only when they refuse, to choose between `forbidden` and `notFound`. The other service functions still check ownership or membership themselves.

| Access | Who | Read items | Change items | Manage |
| --- | --- | --- | --- | --- |
| `owner` | Created the list | Yes | Yes | Yes |
| `collaborator` | Member who can edit | Yes | Yes | No |
| `viewer` | Member who can view | Yes | No | No |
| `visitor` | Signed in, not a member, public list | Yes | No | No |
| `anonymous` | Signed out, public list | Yes, without watch status | No | No |

`getListAccess` returns null for a private list and for a list that does not exist. Callers must not reveal which.

- **Manage** covers settings, deletion, and adding, changing or removing members.
- Members can read the member list. A visitor gets the same `notFound` as for a missing list.
- `getList` and `getListItems` accept a null user for signed-out visitors. The API routes never pass one.
- `getList` returns the caller's `access`. Someone who is not a member gets only the name, description, type, item count and owner's username.
- Recommendations are for members only.

## Public Lists

`/lists/[id]` is one page for every level of access ([page.tsx](../../src/app/%28authenticated%29/%28shell%29/lists/%5Bid%5D/page.tsx)).

- **Signed out**: read-only cards, and title details that make no requests ([PublicContentDetails](../../src/components/content/PublicContentDetails.tsx)), because the routes behind the full dialog need a session.
- **Visitor**: the normal cards and dialog, since tracking a title does not change the list.
- **No access**: signed out goes to `/auth`, signed in gets a 404. Private and missing lists look the same.
- `?open=<contentType>-<tmdbId>` opens that title and is then removed from the address ([ContentCard](../../src/components/content/ContentCard.tsx)). It brings someone back to a title after signing in.
- Lists are never indexed. The page sends `noindex`, and `/lists` stays out of `robots.txt` because a crawler that may not load a page never sees its `noindex`. A private list's name never appears in the metadata.

## Settings & Invariants

- **List type enforcement**: adding an item is rejected if the list is not compatible with the item’s `contentType` (`movies` ↔ `movie`, `tv` ↔ `tv`) ([createListItem](../../src/lib/lists/service.ts)).
- **Archiving behavior**: when a list is archived via `updateList`, `syncWatchStatus` is forcibly disabled ([updateList](../../src/lib/lists/service.ts)).
- **No duplicate membership**: `(listId, tmdbId, contentType)` is unique, and the service also checks for conflicts to return a clean 409 ([createListItem](../../src/lib/lists/service.ts)).

## API Surface

All endpoints below require authentication (`authedRoute`).

| Endpoint                               | Method   | Purpose                                      |
| -------------------------------------- | -------- | -------------------------------------------- |
| `/api/lists`                           | `GET`    | List non-archived lists for the current user |
| `/api/lists`                           | `POST`   | Create a new list                            |
| `/api/lists/archived`                  | `GET`    | List archived lists for the current user     |
| `/api/lists/:id`                       | `GET`    | Get list metadata                            |
| `/api/lists/:id`                       | `PUT`    | Update list metadata (owner-only)            |
| `/api/lists/:id`                       | `DELETE` | Delete list (owner-only)                     |
| `/api/lists/:id/items`                 | `GET`    | Get list items (hydrated + status-enriched)  |
| `/api/lists/:id/items`                 | `POST`   | Add an item (owner/collaborator)             |
| `/api/lists/:id/items/:itemId`         | `DELETE` | Remove an item (owner/collaborator)          |
| `/api/lists/:id/collaborators`         | `GET`    | List collaborators (members)                 |
| `/api/lists/:id/collaborators`         | `POST`   | Add collaborator by username (owner-only)    |
| `/api/lists/:id/collaborators/:userId` | `PUT`    | Update collaborator permission (owner-only)  |
| `/api/lists/:id/collaborators/:userId` | `DELETE` | Remove collaborator (owner), or leave (self) |
| `/api/lists/:id/invites`               | `GET`    | Unexpired invite links (owner-only)          |
| `/api/lists/:id/invites`               | `POST`   | Create an invite link (owner-only)           |
| `/api/lists/:id/invites/:inviteId`     | `DELETE` | Revoke an invite link (owner-only)           |
| `/api/invites/:token/accept`           | `POST`   | Join a list from an invite link              |

### List Items Filtering

`GET /api/lists/:id/items` supports:

- `watchStatus` (repeatable): `planning`, `watching`, `paused`, `completed`, `dropped`, `none`
  - `none` means there is no `user_content_status` row for the current user
  - combining `none` with other statuses returns `(status IN ...) OR (status IS NULL)`
- `sortOrder`: `ascending` (default) or `descending` (sorts by list item `created_at`)

## Invite Links

Service: [invites.ts](../../src/lib/lists/invites.ts). Tables: `list_invites` and `list_invite_uses`.

- The link opens [/invite/:token](../../src/app/%28public%29/invite/%5Btoken%5D/page.tsx), which works signed out and says what joining means: what they can do, whether statuses sync, and that they may appear in each other's Series Finale. Loading it never uses up the link. Someone who creates an account or signs in from there returns to it to join.
- The token is 128 random bits, stored as is so the owner can show the link again. It only ever allows joining one list. [SiteAnalytics](../../src/components/analytics/SiteAnalytics.tsx) removes it from page addresses before they reach analytics, and [next.config.ts](../../next.config.ts) keeps it out of referrers.
- Accepting locks the invite row, so two people cannot take the last place.
- Members and the owner are sent to the list without using a place, even when the link has expired, until the expired link is cleared up (see below).
- Unknown, revoked, expired, full and already-used links all answer `invalid`. A response never says why a link does not work.
- Each person can use a link once, so someone who joined with it and then left or was removed cannot return with the same one. A different active link still works.
- Creating a link deletes that list's expired ones. There is no scheduled clean-up.
- Someone added by username is not asked first, including on synced lists. That is by decision: only invite links ask.

## Share Dialog

[ShareListModal](../../src/components/lists/share/ShareListModal.tsx) opens from the Share button in [ListHeader](../../src/components/lists/ListHeader.tsx), which members see. It holds three views in one dialog: the main view, New Invite Link and Invite Link.

| Section | Owner | Other members |
| --- | --- | --- |
| Invite People (by username, or make a link) | Yes | No |
| People with Access | With a menu to change or remove each member | Read-only |
| Active Invite Links (only those with places left) | Yes | No |
| Public Link | A switch, and the link while it is on | The link, if the list is public |
| Leave List | No | Yes |

- While the Invite Link view is showing, members and invites are refetched every 5 seconds, so the owner sees someone join after scanning the code.
- The public switch saves at once and sends only `isPublic`. The List Settings edit form does not send `isPublic`, so saving an old form cannot undo it. The create form still has the switch.
- Adding or removing someone refreshes the page behind the dialog. So does closing it, if someone joined or left meanwhile.

## Flows

### List Collection (With Poster Previews)

List “cards” include a preview collage of up to 4 posters.

```mermaid
flowchart LR
  UI[Lists UI] --> API[/api/lists]
  API --> Svc[listLists]
  Svc --> DB[(lists + list_items)]
  Svc --> Cache[tmdb_cache hydration]
  Cache --> Svc --> API --> UI
```

Implementation notes:

- List counts are computed per list via subqueries in one query ([fetchLists](../../src/lib/lists/service.ts)).
- Posters come from the 6 most recently added items; up to 4 non-null `posterPath` values are returned ([fetchLists](../../src/lib/lists/service.ts)).

### List Items (Hydration + Status Enrichment)

List items are stored as keys and hydrated from `tmdb_cache`; the response is enriched with the current user’s watch status via the content-status domain.

```mermaid
sequenceDiagram
  participant UI as List UI
  participant API as /api/lists/:id/items
  participant Svc as getListItems
  participant DB as list_items + user_content_status
  participant Cache as tmdb_cache

  UI->>API: GET items (watchStatus?, sortOrder?)
  API->>Svc: getListItems(userId, listId, ...)
  Svc->>DB: load list_items (+ optional status join/filter)
  Svc->>Cache: getAllCachedContent(keys, userId)
  Cache-->>Svc: hydrated + status-enriched items
  Svc-->>API: { items: ListItem[] }
  API-->>UI: JSON
```

### Activity Feed Events

Lists emit activity items to `activity_feed` for core user-visible actions:

- `LIST_CREATED`, `LIST_UPDATED`, `LIST_DELETED`
- `LIST_ITEM_ADDED`, `LIST_ITEM_REMOVED`
- `COLLABORATOR_ADDED`, `COLLABORATOR_REMOVED`

See: [lists/service.ts](../../src/lib/lists/service.ts), [lists/invites.ts](../../src/lib/lists/invites.ts) (joining with a link) and the activity domain: [activity.md](./activity.md).

### Recommendations (Cached Per List)

Recommendations are computed server-side (not via a dedicated API route) and cached per list.

```mermaid
flowchart TD
  UI[List page] --> RSC[ListRecommendations]
  RSC --> Recs[getListRecommendations]
  Recs --> CacheTbl[(list_recommendations_cache)]
  Recs --> Items[(list_items)]
  Recs --> TMDB[TMDB discover + details]
  Recs --> TMDBCache[(tmdb_cache)]
  TMDBCache --> Recs --> RSC --> UI
```

Cache rules (current):

- Cache is considered fresh for 14 days.
- Cache is also invalidated when list items change (tracked by `items_updated_at` vs latest list item `created_at`).

See: [getListRecommendations](../../src/lib/lists/recommendations.ts).

## Sync Watch Status

If `lists.sync_watch_status` is enabled for a shared list, updates to content status and TV progress can be propagated to other members of the list. This includes syncing TV schedules (`show_schedules`) created/removed by one member to the other members of the shared list (subject to some guardrails, like not creating schedules for users who have already completed/dropped the show).

Only the owner and members who can edit cause a sync. Members who can only view receive synced changes, but their own updates stay their own.

```mermaid
sequenceDiagram
  participant U as User A
  participant Status as Status/Schedule/Episode update
  participant Sync as Sync helper
  participant DB as list_items + list_collaborators + user_content_status
  participant C as Collaborators

  U->>Status: Updates status/progress for (tmdbId, contentType)
  Status->>Sync: sync...ToCollaborators(userId, tmdbId, contentType, ...)
  Sync->>DB: find sync-enabled shared lists containing the item
  Sync->>DB: upsert collaborator statuses (and prune schedules on completed/dropped)
  Sync-->>C: collaborators see consistent status/progress
```

Current implementation entry point for content status sync:

- [syncStatusToCollaborators](../../src/lib/activity/activityUtils.ts)

Related sync entry points for collaborative lists:

- Schedules: [schedules/service.ts](../../src/lib/schedules/service.ts)
- Episode progress: [syncEpisodeStatusToCollaborators](../../src/lib/episodes/episodeUtils.ts)

Important note: adding/removing list items does not directly write `user_content_status`; sync is triggered by status/progress updates, gated by list membership and the `sync_watch_status` flag.
