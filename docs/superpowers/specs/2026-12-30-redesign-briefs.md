# Redesign Briefs — Calendar, Homepage, Discover

Date: 2026-12-30
Status: Briefs, not specs. Each needs its own spec before planning.
Mockups: https://claude.ai/artifact/Kq8E3ysmGedrMMMKrJxYiY

These follow the [shared UI foundation](./2026-12-30-shared-ui-foundation-design.md).
Layout is settled in the mockups. What follows is what the mockups cannot show:
decisions made along the way, what the code does today, and what is still open.

## Order

The [release calendar](./2026-12-30-release-calendar-design.md) is built (PR #71).
The [homepage](./2026-12-31-homepage-for-you-design.md) is next and builds on its data.
Discover is independent.

## Follow-ups

Small jobs that must not be forgotten. Remove each when done.

- **Drop `user_content_status.next_episode_date`.** Nothing reads or writes it since
  PR #71. Do this only once that version is live in production, because the version
  before it still selects the column. Remove `nextEpisodeDate` from
  `src/lib/db/schema.ts`, generate the migration, and tidy the tests and docs that
  mention it (`profile/data/service.test.ts`, `content-status/enrichment.test.ts`,
  `docs/database/schema.md`). Apply that migration after its deploy, not before:
  the running version still names the column in its queries.
- **Roll the end-to-end suite forward a year.** It refuses to run after 31 December
  2026. The steps are in `e2e/series-finale/README.md`, "Dated for 2026".
- **Mark All and Reset fail on seasons over 100 episodes.** The batch API refuses
  more than 100 at a time, and the error only reaches the console.

## Discover filters

**Decided**

- Desktop: one row with All / Shows / Movies, Genre, Released, On My Services,
  and sort on the right. No panel to open.
- Phones: type and sort stay visible; the rest is in a Filters dialog. Active
  filters appear above the results and can be removed one at a time.
- Several genres can be picked, and results match any of them.
- Released offers recent years, then decades, then Older.
- On My Services limits results to the user's saved streaming providers.
- While searching, only the type filter stays.
- Mocked states: picking genres, filters on, no matches, searching.

**Known**

- The API takes one genre and one year. `discoverMovies` and `discoverTVShows`
  already accept a list, but join it with commas, which TMDB treats as "all of".
  "Any of" needs a different separator. List recommendations rely on the current
  behaviour, so it must not change for them.
- Decades need a date range, which neither the route nor the client supports.
- Provider and country filtering is not wired up. The providers are stored.
- Movies and shows have different genre lists, merged by id on the page today. A
  genre from one list may match nothing in the other.
- The Release Date sort sends `release_date.desc` for shows too. Our own schema
  lists `first_air_date` as the equivalent for shows, so check whether TMDB
  ignores it.

**Open**

- On My Services when no providers or country are saved: hide it, or link to the
  profile page.
- Whether filters live in the URL, so Back and shared links keep them.
