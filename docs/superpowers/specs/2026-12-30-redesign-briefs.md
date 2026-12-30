# Redesign Briefs — Calendar, Homepage, Discover

Date: 2026-12-30
Status: Briefs, not specs. Each needs its own spec before planning.
Mockups: https://claude.ai/artifact/Kq8E3ysmGedrMMMKrJxYiY

These follow the [shared UI foundation](./2026-12-30-shared-ui-foundation-design.md).
Layout is settled in the mockups. What follows is what the mockups cannot show:
decisions made along the way, what the code does today, and what is still open.

## Order

All three need the foundation. After that, Discover is independent. The homepage
and the calendar both need **returning-show detection** (below), so whichever
goes first has to build it. Doing the calendar first is simplest, because the
same data feeds both.

## Shared requirement: detecting returning shows

**The gap.** A completed show only returns to "watching" if its
`next_episode_date` is set and has passed (`content-status/service.ts`, three
call sites). That date is stored when the last episode is marked watched, from
TMDB's `next_episode_to_air`. If TMDB had no next episode at that moment, the
usual case for a season announced months later, the date is null and the show
stays completed until the user marks another of its episodes themselves. Nothing
tells the user in either case.

**What is needed.** Something that rechecks completed shows against TMDB. The app
has no scheduled jobs today, so the spec has to choose between a scheduled job, a
refresh when the user visits, or both.

**Watch for.** TMDB request volume across every user's completed shows (shared
shows should be fetched once), and time zones when deciding "out now".

## Release calendar

**Decided**

- An agenda, not a month grid. On desktop a small month sits beside it, only for
  jumping to a date. On phones that is a dialog.
- Includes every title with a status except Dropped.
- All / Shows / Movies filter. Months load as you scroll. "Show Earlier" goes back.
- Rows show "S2E2 · Episode title". With no title, or a placeholder such as
  "Episode 5", only the number shows.
- Tags: New Season, Season Finale, In Cinemas, Streaming. A season released all at
  once is one row ("Season 6 · 10 episodes").
- Watched episodes are dimmed and marked. Announced titles with no date go under
  "No Date Yet".
- Adds Calendar to the navigation.
- It shows release dates. The weekly schedule is separate and stays on the
  homepage.

**Known**

- TMDB's season details give each episode's name and air date. The response also
  appears to include an `episode_type`, which could drive the finale tag. Confirm
  with a real response.
- Our `TMDBTVShowDetails` type says `next_episode_to_air` has a name, but TMDB's
  reference does not document its fields.
- Movies need TMDB's release dates by country, which the client does not fetch
  yet. The user's country is already stored with their streaming preferences.

**Open**

- Where release data is stored and how it stays fresh.
- Whether TMDB's digital release date is good enough to label "Streaming". It may
  only mean the film can be rented.
- What to show when the user has no country set.
- How far ahead and back to load.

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
