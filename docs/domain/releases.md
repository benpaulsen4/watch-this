# Releases Domain

When things come out: the data behind the release calendar, and the one place that notices a finished show has returned.

## Primary References

- Reading TMDB's answers (pure): [tmdb.ts](../../src/lib/releases/tmdb.ts)
- Fetching and storing: [refresh.ts](../../src/lib/releases/refresh.ts)
- Which titles are due: [followed.ts](../../src/lib/releases/followed.ts)
- Returning shows: [returning.ts](../../src/lib/releases/returning.ts)
- A show’s next episode: [next-episode.ts](../../src/lib/releases/next-episode.ts)
- The daily job: [job.ts](../../src/lib/releases/job.ts), [cron/releases/route.ts](../../src/app/api/cron/releases/route.ts), [vercel.json](../../vercel.json)
- The calendar: [calendar/service.ts](../../src/lib/calendar/service.ts), [entries.ts](../../src/lib/calendar/entries.ts), [CalendarClient.tsx](../../src/components/calendar/CalendarClient.tsx)

## Data

`title_releases` and `episode_releases` are global. A title is fetched once however many people follow it. See [schema.md](../database/schema.md#title_releases).

- Dates are calendar days. TMDB gives no time, and an episode's date is usually its home country's.
- Only seasons that can hold an episode in the calendar's range are fetched. Specials never are.
- A film has a cinema and a home date per country. Cinema is the theatrical date, or else the limited one. Home is the digital date, which covers renting and buying as well as streaming, or else the TV one.
- A 404 stores a row with no dates and deletes the show's episodes, so the title is not asked about daily. Any other failure stores nothing and keeps the old dates.
- Episodes TMDB withdraws are deleted, including whole seasons it stops listing. A season that is still listed but too old to fetch keeps its rows.

## The Daily Job

Vercel calls `GET /api/cron/releases` once a day, within 15 minutes of 10:00 UTC, with `Authorization: Bearer $CRON_SECRET`. At that time UTC-10 to UTC+13 share one calendar date, so a single run lands on the right day almost everywhere.

1. List every followed title that is due: daily for shows still running and films not yet out or less than a year old, monthly for the rest. Dropped titles do not count.
2. Refresh them four at a time, never-fetched first and then oldest, for up to 240 seconds. The rest are first in line the next day. A refresh still running after 270 seconds is abandoned, so step 3 always runs.
3. Reopen returned shows, even if step 2 failed.

Vercel does not retry a failed run and may run one twice. Both are harmless.

To run it by hand, use Run Schedule in Vercel, under Observability, Schedules. Each run's outcome is listed there too. Or:

```bash
curl -H "Authorization: Bearer $CRON_SECRET" http://localhost:3000/api/cron/releases
```

The response counts what happened: `{ refreshed, failed, leftOver, reopened }`. If it answers 401, `CRON_SECRET` is missing or wrong. The calendar still works, but dates go stale and returned shows are not noticed.

Titles nobody has fetched yet are also fetched on demand, 20 per calendar request.

## Returning Shows

`reopenReturnedShows()` is the only place a returning show is detected. It moves a show from `completed` to `watching` when it has an episode that:

- is in season 1 or later
- aired after the day the user completed the show, and on or before today, both in the user's time zone
- the user has not ticked

The completion day is `user_content_status.updated_at`. Marking the show completed again therefore sticks until another episode airs. Paused, planning and dropped shows never move, and the change is not synced to list members.

## The Next Episode

`nextEpisode()` says what marking the next episode watched would tick, from stored air dates and the user’s ticks. It must follow the same rule as `markNextEpisodeWatched`, which asks TMDB: the first episode after the latest ticked, or S1E1. [next-episode.dbtest.ts](../../src/lib/releases/next-episode.dbtest.ts) runs every case through both.

It answers `"unknown"` whenever the stored dates cannot say: the latest ticked season is not stored, or nothing follows the latest tick and a gap in the stored seasons comes before a later one. With nothing ticked, season 1 stored without an episode 1 is `"notOut"`.

## Tests

The SQL is tested against a real Postgres with `pnpm test:db`. See [testing](../testing/overview.md#database-tests).
