# For You Domain

The grid at the top of the homepage: today’s scheduled shows, then new seasons, then recommendations.

## Primary References

- What is in the grid: [for-you/service.ts](../../src/lib/for-you/service.ts), [types.ts](../../src/lib/for-you/types.ts)
- A user’s recommendations: [recommendations/for-user.ts](../../src/lib/recommendations/for-user.ts)
- The engine shared with lists: [recommendations/engine.ts](../../src/lib/recommendations/engine.ts)
- The page: [ForYou.tsx](../../src/components/for-you/ForYou.tsx)

## The Grid

`GET /api/for-you` returns items in display order. “Today” is the date in the user’s time zone, and a title appears once, in the first group it fits.

1. **Today’s shows:** scheduled for this weekday, and Watching or Planning. A show whose next episode is not out is left out, unless an episode of it was ticked today. See [releases.md](./releases.md#the-next-episode). Shows with an episode ticked today are `watched` and sort after the other scheduled shows.
2. **New seasons:** season 2 or later of a show being watched, started in the last 30 days, with nothing ticked in it.
3. **Recommendations:** the stored set, without anything the user now tracks, until there are 12 items. Only recommendations are limited.

It reads `tmdb_cache` as stored. TMDB is asked only for titles with no row. They get 3 seconds in total, and the grid is then built without any that failed or have not arrived.

After a tick on one of today’s cards the page updates its own copy instead of asking for a reload. Completing a show deletes its schedule, so a reload would drop the card the user has just ticked.

A tick sends the episode the card names as `expected`, so when another is next, nothing is marked, the card says so and the page reloads.

Nothing moves while a card is in use, meaning its dialog is open or its tick has not finished. Reloads wait until every card is free, and ticked shows move behind the unwatched ones then. If a reload was waiting, a show that the tick completed goes at that point.

## Recommendations

One set per user in `user_recommendations`, made from every title that is not Dropped. Nothing with any status is ever suggested.

Calculating one takes several seconds and over a hundred TMDB requests, so nothing waits for it. The grid says whether a set is `ready`, `due` or `missing`. On `due` or `missing` the page calls `POST /api/for-you/recommendations`, at most once every 5 minutes per visit:

- **missing:** placeholders show, and the grid reloads when it finishes. If the set is still missing, because another request is making it, the grid reloads every 3 seconds until a minute after the start. A failed request ends the wait.
- **due:** the old set stays on screen, and the new one appears on the next load

`isDue()` decides, for a user tracking something other than Dropped titles: no set yet, 7 days old, or a day old and out of date. Out of date means a status has changed since, or the number of tracked titles differs from the number the set was made from, which covers imports and removals. For a set made from fewer than 10 titles, a status changed since shortens the wait to 10 minutes, so a new user is not stuck with suggestions from their first title. A different number alone, or a date in the future, still waits a day: a title TMDB no longer has would otherwise start a calculation every 10 minutes.

Claiming `claimed_at` in one statement stops two calculations at once and spaces out retries by 5 minutes.

A run first caches tracked titles, other than Dropped ones, that have no cached details, starting no new one after 15 seconds. It starts no new lookup after 40 seconds. The old set stays if the run fails, including when more than half of the lookups for suggestions fail or none of the user’s titles load.

### Compared With Lists

Both use `recommend()`. Lists look for titles matching all of the top cast, genres or keywords. Over a whole catalogue that finds almost nothing, so For You accepts any of them. It also ranks shows and films apart and takes them in turn, because scores grow with the number of titles tracked and the commoner type would fill the grid.

### “Like Severance”

The title the user is Watching, has Paused or has Completed that shares most with the suggestion. They must share at least four keywords, where four cast members count as one. The strip says “Recommended” when no title shares that much, when the two have the same name, or when the named title no longer has one of those statuses.
