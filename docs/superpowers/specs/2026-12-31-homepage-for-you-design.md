# Homepage: For You

Date: 2026-12-31
Status: Approved. Small corrections made while planning and in review.
Mockups: https://claude.ai/artifact/Kq8E3ysmGedrMMMKrJxYiY (Home frames)
Brief: [redesign briefs](./2026-12-30-redesign-briefs.md)
Builds on: [release calendar](./2026-12-30-release-calendar-design.md) (PR #71)

One grid at the top of the homepage that answers "what should I watch?": today's
scheduled shows, then new seasons, then recommendations.

## Goals

- The For You grid as mocked, replacing the large "Have you watched this today?"
  cards.
- Recommendations from everything the user tracks, reusing the list scoring.
- The homepage never waits for a recommendation calculation.

## Non-goals

- A better scoring formula. That rework comes later, for lists as well.
- A dismiss control, on any card.
- Changing what list recommendations suggest.
- Mid-season returns. The calendar covers them.

## Decisions

| Decision | Choice | Why |
| --- | --- | --- |
| Taste | Watching, Completed, Planning and Paused all count, equally. Dropped is ignored. | Paused means "later", not "no". Dropping one crime show does not mean disliking crime. |
| Never recommended | Anything with any status, Dropped included | The user already knows it. |
| A new season leaves | When an episode of it is ticked, or 30 days after it starts | No dismiss button needed. |
| Size | All of today's shows and new seasons, then recommendations up to 12 in total | A show scheduled for today must never be cut, or it could not be ticked. |
| Calculation | In the background after the page loads, at most once a day | It takes about 8 to 13 seconds and 160 TMDB requests. The daily job has a five-minute limit and would work for people who never visit. |

## 1. What is in the grid

"Today" is the date in the user's time zone. A title appears once, in the first
group it fits.

### Today's shows

Shows scheduled for this weekday with status Watching or Planning. The old prompt
cards also included Paused shows. Completing or dropping a show already clears its
schedule.

`nextEpisode()` in `src/lib/releases/next-episode.ts` works out what the tick
would mark, from the stored episodes and the user's ticks. It follows the same rule
as `markNextEpisodeWatched`: the first episode after the latest one ticked, or
S1E1 with none ticked.

| Result | When | Card |
| --- | --- | --- |
| Known and aired | The episode is stored and dated today or earlier | "Today · S6E4" |
| Not out | It is stored with a later date or none, or the latest ticked season is stored and nothing follows it | Hidden |
| Unknown | The stored dates cannot say: the latest ticked season is not stored (old seasons are not), or nothing follows the latest tick and a gap in the stored seasons comes before a later one | "Today" |

With none ticked the result is S1E1. It is not out if season 1 is stored and its episode 1 is missing or not yet aired.

This replaces `isCaughtUp`, which could show a card whose tick then failed: with a
gap in the ticks, it looked at the skipped episode while the tick looked at the
next one. `progress.ts` is removed.

A show with an episode ticked today is **watched**, whatever comes next. Watched
shows sort after the unwatched ones and stay until midnight. Both groups are in
title order.

One exception: ticking the last available episode can complete the show, and
completing a show deletes its schedule. Its card stays until the page next loads.

### New seasons

Shows with status Watching that have a season, 2 or later, that:

- started in the last 30 days, today included. Its start is its earliest stored
  air date.
- has no ticked episode

The newest such season per show is used, and the most recent start comes first.
Shows the daily job has just reopened qualify, because they are Watching again.

### Recommendations

The stored set, in order, without anything the user now tracks, until the grid has
12 titles.

## 2. Recommendations

### Shared engine

The calculation in `lists/recommendations.ts` moves to
`src/lib/recommendations/engine.ts`: tally, discover, fetch details, score. Lists
call it with today's settings, so what they suggest does not change. For You differs in
three ways, each because of what a trial against TMDB showed for a 100-title
catalogue:

| | Lists | For You | Why |
| --- | --- | --- | --- |
| Top 3 cast, genres, keywords | Must match all three | May match any | All three together found 6 films by keyword and 16 by cast |
| Discover pages per search | 4 | 2 | 163 requests instead of 260, about 8 seconds instead of 10 |
| Shows and movies | One ranking | Ranked apart, then alternated, starting with the type the user tracks more | Scores grow with the number of titles tracked, so one ranking gave twelve shows and no movies |

For You also leaves out titles that are not released yet, and skips a candidate
whose details cannot be fetched instead of failing, unless more than half of the
lookups fail. Tracked titles with no cached details are cached first. A user who
tracks only one type gets only that type.

It keeps the best 12 of each type, so there are spares when the user starts
tracking some.

### "Like Severance"

For each recommendation, compare it with every title the user is Watching, has
Paused or has Completed, using the same weights on shared genres, keywords and
cast. The highest wins, and a tie goes to the most recently updated. A film can be
like a show. The two must share at least four keywords, where four cast members
count as one: fewer is often chance, such as both being tagged "school". With less
in common, for a user with only Planning titles, or for a remake with the same
name, the strip says "Recommended". It also does when the named title no longer has one
of those three statuses.

### Storage

A new table, `user_recommendations`, one row per user:

| Column | Meaning |
| --- | --- |
| `user_id` | Primary key, deleted with the user |
| `items` (jsonb) | `{ tmdbId, contentType, like: { tmdbId, contentType } \| null }[]` |
| `source_count` | How many titles it was calculated from, dropped or unloadable ones aside |
| `computed_at` | Null until the first one finishes |
| `claimed_at` | When the latest calculation started |

### When it is recalculated

A set is due when the user tracks something that counts as taste, and:

- there is no set yet, or
- it is 7 days old, or
- it is a day old and out of date, or
- it is 10 minutes old, was made from fewer than 10 titles, and a status has
  changed since, dated no later than now. Otherwise a new user would be stuck all
  day with suggestions based on their first title.

Out of date means a title's status has changed since, or the number of tracked
titles differs from the number the set was made from, which covers imports and
removals. A different number alone always waits a day, because a title TMDB no
longer has makes it differ for good.

`POST /api/for-you/recommendations` does the work. It checks again that the set is
due, then claims it in one statement that fails if someone else claimed it in the
last 5 minutes. So two tabs, or a TMDB outage, cannot start a pile of
calculations. It answers `{ updated: boolean }` when finished. `maxDuration` is 60.

A run loads no missing title after 15 seconds and starts no new lookup after 40.
On failure the old set stays. That includes more than half of the lookups failing,
and none of the user's titles loading.

## 3. API

`GET /api/for-you`, signed in only, using the existing contract pattern in
`src/lib/for-you/`.

```ts
interface ForYouResponse {
  today: string; // YYYY-MM-DD in the user's time zone
  items: ForYouItem[]; // in display order
  tracksAnything: boolean; // false shows the new account state
  recommendations: "ready" | "due" | "missing"; // missing: due, with no set yet
}

type ForYouItem = { content: TMDBContent } & (
  | { kind: "today"; episode: { season: number; episode: number } | null; watched: boolean }
  | { kind: "newSeason"; season: number }
  | { kind: "recommendation"; like: string | null } // the title's name
);
```

It reads `tmdb_cache` as stored, like the calendar, and makes TMDB requests only
for a title with no row at all. Those titles get 3 seconds in total, and the grid
is then built without any that failed or have not arrived.

`tracksAnything` is true when any title has a status that counts as taste.

`GET /api/activity` loses `upcoming`, which only the homepage used.

## 4. The page

Order: Series Finale banner, For You, Activity, Trending Today.

| Component (`src/components/for-you/`) | Does |
| --- | --- |
| `ForYou` | Query, key `["for-you"]`, heading, states. `useRecommendationCalculation` starts the calculation, and `useHoldWhileInUse` holds reloads while a card is in use |
| `ForYouGrid` | Two rows, Show All and Show Less |
| `ForYouCard` | `ContentCard` with its strip and tick |

**Cards.** `ContentCard` gains an optional strip across the bottom of the poster.
The watch status badge is not shown here, because the strip takes its place.

| Strip | Colour | Text |
| --- | --- | --- |
| Today | Red | "Today · S6E4" or "Today" |
| Watched | Green | "Watched" |
| New season | White | "Season 3 out now" |
| Recommendation | Dark | "Like Severance" or "Recommended" |

Long text is cut with an ellipsis.

**The tick.** A round button at the top right of today's cards, labelled "Mark
S6E4 of Slow Horses watched". It does what a long press already does, with the
same green animation naming the episode. The card turns green where it is once the
animation ends. It moves behind the unwatched ones when no card is in use, not
under the user's finger. On a watched card it is a green mark, not a button. An
error shows in the same overlay, and the grid reloads once it has gone, because the
card may be out of date. To undo a tick, open the show and untick the episode.

The tick sits beside the card's own button, not inside it, so both work with a
keyboard and a screen reader. After a tick by keyboard, focus goes to the show's
card, or to Show All when the card moves into the hidden rows.

**Two rows.** The grid's columns decide how many are shown first: 4 on phones, 6 on
large phones, 8 on tablets, 12 on desktop. "Show All 12" appears only where some
are hidden, and gives the real number. "Show Less" returns to the heading if it
has scrolled away. This is CSS, so nothing jumps while loading, and it starts
collapsed on every visit.

**Loading recommendations.** On `due`, the page shows the stored set and starts
the calculation quietly. Finishing it does not reload the grid. The new set
appears the next time the grid loads for another reason: a visit or a closed
dialog, for example. On `missing`, placeholder cards fill the grid up to 12 and
the page refetches when the calculation finishes. If the set is still missing,
because another request is making it, the page refetches every 3 seconds until a
minute after the start. If the calculation fails or the minute runs out, the
placeholders go.

**States**

- Loading: two rows of placeholder cards.
- Error: "Couldn't load your picks" and Try Again. If a refresh fails while data is
  on screen, the data stays. Activity and Trending load separately either way.
- New account: "Nothing here yet", "Set a watch status on a few shows and movies,
  and this fills up with what to watch next.", and Discover Content.
- Something tracked but nothing to show: "Nothing to suggest right now", with
  Discover Content.

**Activity.** The section is hidden when it has no entries, as in the new account
mockup. Its own empty state goes, including the Create List shortcut, which is on
the Lists page.

**Staying current.** The query refetches when the app is resumed, so it moves on
after midnight, and when the network returns. It also refetches after a title's
dialog closes, after a tick or long press that fails, and after a long press on a
card other than today's, including Trending's. While a For You card is in use these wait until it is free, except
those from a Trending card. A tick also refreshes Activity.

`UpcomingActivityCard` is removed.

## 5. Rollout

1. PR #71 must be live first, and its job run once. Without release dates, new
   seasons do not appear and today's shows mostly say just "Today".
2. Apply the migration before deploying. It only adds a table.
3. Deploy. There is nothing to run by hand and no new environment variable.

List sharing also has migrations. Whichever merges second regenerates its own.

## 6. Testing

The end-to-end suite refuses to run after 31 December 2026, so it is rolled
forward to 2027 before this work starts, as its own change.

**Unit and service**

- `nextEpisode`: none ticked, mid-season, season end with and without a next one,
  a gap in the ticks, not aired, no date, season not stored. One test runs the same
  cases through `markNextEpisodeWatched`, so the two cannot drift apart.
- Grid: order, a show in two groups, more than 12, a tracked recommendation left
  out, each status, a time zone ahead of and behind UTC.
- Engine: the existing list tests pass unchanged. For You: any-match, alternating,
  one type only, a failing candidate, unreleased titles, likeness, ties and the
  "Recommended" fallback.
- Due rules at each boundary.

**Against a real database.** New seasons on day 0, 30 and 31, with a tick, and
season 1. Two claims at once, where only one may win.

**Components.** Each state, each strip, tick success and failure, focus after a
tick, Show All at each count, and a due set not reloading the grid when it finishes.

**Browser.** Phone, large phone, tablet and desktop against the mockups, a tick by
keyboard, and one full calculation against real TMDB data.

## 7. Documentation

- Help: a new article on For You, covering why a title is there and how to change
  it. Update "Weekly TV schedule", "Mark the next episode watched" and "What is
  WatchThis" where they describe the homepage.
- `docs/domain/activity.md` and `schedules.md`: `upcoming` moves out. New
  `docs/domain/for-you.md`. `releases.md`: `nextEpisode`.
- `openapi.yaml` and `docs/database/schema.md`.
- `.design-sync/conventions.md`: the card strip and tick.
