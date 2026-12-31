# For You Domain

The grid at the top of the homepage: today’s scheduled shows, then new seasons, then recommendations.

## Primary References

- What is in the grid: [for-you/service.ts](../../src/lib/for-you/service.ts), [types.ts](../../src/lib/for-you/types.ts)
- A user’s recommendations: [recommendations/for-user.ts](../../src/lib/recommendations/for-user.ts)
- The engine shared with lists: [recommendations/engine.ts](../../src/lib/recommendations/engine.ts)
- The page: [ForYou.tsx](../../src/components/for-you/ForYou.tsx)

## The Grid

`GET /api/for-you` returns items in display order. “Today” is the date in the user’s time zone, and a title appears once, in the first group it fits.

1. **Today’s shows:** scheduled for this weekday, and Watching or Planning. A show whose next episode is not out is left out. See [releases.md](./releases.md#the-next-episode). Shows with an episode ticked today are `watched` and sort last.
2. **New seasons:** season 2 or later of a show being watched, started in the last 30 days, with nothing ticked in it.
3. **Recommendations:** the stored set, without anything the user now tracks, until there are 12 items. Only recommendations are limited.

It reads `tmdb_cache` as stored. TMDB is asked only for a title with no row, and one that fails is left out.

After a tick the page updates its own copy instead of reloading. Completing a show deletes its schedule, so a reload would drop the card the user has just ticked.

## Recommendations

One set per user in `user_recommendations`, made from every title that is not Dropped. Nothing with any status is ever suggested.

Calculating one takes several seconds and over a hundred TMDB requests, so nothing waits for it. The grid says whether a set is `ready`, `due` or `missing`, and the page then calls `POST /api/for-you/recommendations`:

- **missing:** placeholders show, and the grid reloads when it finishes
- **due:** the old set stays on screen, and the new one appears on the next load

`isDue()` decides: no set yet, 7 days old, or a day old with a status changed since. A set made from fewer than 10 titles only has to be 10 minutes old, so a new user is not stuck with suggestions from their first title.

Claiming `claimed_at` in one statement stops two calculations at once and spaces out retries by 5 minutes. A failure keeps the old set.

### Compared With Lists

Both use `recommend()`. Lists look for titles matching all of the top cast, genres or keywords. Over a whole catalogue that finds almost nothing, so For You accepts any of them. It also ranks shows and films apart and takes them in turn, because scores grow with the number of titles tracked and the commoner type would fill the grid.

### “Like Severance”

The title the user has started or finished that shares most with the suggestion. They must share a keyword or cast member. Otherwise, or when the two have the same name, the strip says “Recommended”.
