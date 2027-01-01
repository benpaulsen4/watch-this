# Redesign Briefs — Calendar, Homepage, Discover

Date: 2026-12-30
Status: Briefs, not specs. Each needs its own spec before planning.
Mockups: https://claude.ai/artifact/Kq8E3ysmGedrMMMKrJxYiY

These follow the [shared UI foundation](./2026-12-30-shared-ui-foundation-design.md).
Layout is settled in the mockups. What follows is what the mockups cannot show:
decisions made along the way, what the code does today, and what is still open.

## Order

The [release calendar](./2026-12-30-release-calendar-design.md) is built (PR #71).
The homepage is next and builds on its data. Discover is independent.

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

## Homepage

**Decided**

- "For You" is one grid at the top: today's scheduled shows, then returning shows,
  then recommendations. Watched shows move behind the unwatched ones.
- At most 12 titles. Two rows are shown, with "Show All 12" where that hides some:
  4 on phones, 8 on tablets, all 12 on desktop.
- Each card has a strip saying why it is there: red for today, white for a new
  season, dark for a recommendation, green once watched.
- Scheduled shows get a visible tick that marks the next episode watched.
- Then Activity, then Trending Today. The Series Finale banner stays on top.
- The large "Have you watched this today?" cards are removed.
- Mocked states: nothing scheduled, new account, everything expanded.

**Known**

- Recommendations exist per list only (`lists/recommendations.ts`), cached per
  list for 14 days. The scoring can be reused with the user's whole catalogue as
  input, which was agreed for now. A proper rework comes later.
- A label like "Like Severance" is new. Today's scoring tallies genres, cast and
  keywords and does not record which title drove a match.
- The upcoming shows arrive inside the activity API response, so separating them
  changes that contract.

**Open**

- Which statuses count towards taste, and whether Dropped counts against.
- When a returning show leaves For You: once started, once dismissed, or after a
  set time. The final mockup has no dismiss control.
- When recommendations are recalculated, and what the first load shows meanwhile.
- What happens with more than 12 scheduled and returning shows.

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
