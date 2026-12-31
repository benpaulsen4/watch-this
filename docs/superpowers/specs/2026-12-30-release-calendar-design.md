# Release Calendar

Date: 2026-12-30
Status: Approved. Small corrections made while planning.
Mockups: https://claude.ai/artifact/Kq8E3ysmGedrMMMKrJxYiY (Calendar, 9 frames)
Brief: [redesign briefs](./2026-12-30-redesign-briefs.md)

A Calendar page showing when everything the user follows comes out, the release
data behind it, and one mechanism for noticing that a finished show has returned.

## Goals

- One stored source of release dates, shared by every user and kept fresh daily.
- The Calendar page as mocked, added to the navigation.
- One rule, run in one place, that moves a returned show from Completed to
  Watching. The existing mechanism is removed, not kept alongside.

## Non-goals

- For You and its "new season" cards (homepage spec). They read the same data.
- Notifications, calendar export, and air times. TMDB gives dates only.
- Specials (season 0). They are not shown and never reopen a show.
- Restoring a weekly schedule when a show returns. Completing a show deletes it
  today and that does not change.
- Movie premieres, physical releases and re-releases.

## Decisions

| Decision | Choice | Why |
| --- | --- | --- |
| Freshness | A daily Vercel cron job, plus an on-demand fetch for titles never seen before | Each title is fetched once however many people follow it. Nobody waits for a refresh. |
| When it runs | 10:00 UTC | At that hour nearly every time zone is on the same calendar date (UTC-10 to UTC+13), so one run lands on the right day. Vercel's free plan runs a job once a day, some time within the chosen hour. |
| Returning shows | One SQL update, run by the job | Reading a page no longer changes a status or calls TMDB. |
| Digital movie releases | "At Home" | TMDB's digital date covers rent, buy and streaming. |
| Loading the page | One request for the whole range | Dates come from our database and the range is limited, so filters, the month grid and jumping are instant. This replaces "months load as you scroll" and its spinner. |
| Range | From the first of the month six months back, to the last known date | Agreed. |

## 1. Release data

Two new tables. Both are global, like `tmdb_cache`.

**`title_releases`**, one row per title, unique on (`tmdb_id`, `content_type`):

| Column | Meaning |
| --- | --- |
| `fetched_at` | When TMDB last answered. No row means never asked. |
| `tmdb_status` | TMDB's status, e.g. "Returning Series", "Ended", "Released". Null after a 404. |
| `primary_date` (date) | TMDB's main release date. Movies only. |
| `country_dates` (jsonb) | `{ "US": { "cinema": "2026-12-18", "home": null } }`. Movies only. Queries read one country's key, never the whole object. |
| `announced_season` | Number of a season TMDB lists with no dated episodes. Shows only. |

**`episode_releases`**, unique on (`tmdb_id`, `season_number`, `episode_number`),
indexed on (`tmdb_id`, `air_date`): `name`, `air_date` (date, nullable),
`is_finale`, `updated_at`.

Dates use Postgres `date`, not timestamps. TMDB gives calendar days, and turning
them into instants is what caused earlier off-by-one-day bugs.

`tmdb_episode_runtime` stays separate. Series Finale depends on what a missing
row means there.

### Fetching a title

`src/lib/releases/refresh.ts` exports `refreshTitle(tmdbId, contentType)`.

**Shows.** Fetch the details, then these seasons, leaving out season 0:

- the season of the last aired episode, the season of the next one, and any later
  season that has episodes
- any season that started on or after the calendar's `from` date
- the season before the last aired one, if the last aired one started on or after
  `from`, because the earlier one may have ended in range

`is_finale` is `episode_type === "finale"`, which real responses confirm. TMDB
can add it late, so the tag may appear only as the finale approaches.

**Movies.** Fetch the details with `append_to_response=release_dates`. For each
country:

- `cinema` is the earliest type 3 (theatrical), or else type 2 (limited)
- `home` is the earliest type 4 (digital), or else type 6 (TV)

Types 1 (premiere) and 5 (physical) are ignored. The date is the first ten
characters of TMDB's value.

**Writing.** One transaction per title: upsert the rows, then delete episodes TMDB
has withdrawn. That covers episodes missing from a season just fetched, seasons no
longer listed or listed with no episodes, and every episode of a show that is now
a 404. A season that is still listed but too old to fetch is left alone. TMDB can list an episode twice, so
they are deduplicated first, keeping the last. Upserts make overlapping runs safe.

**Title details.** `refreshTitle` also adds the title to `tmdb_cache`, or updates
it when it is over seven days old, using the existing cache functions. The calendar
then reads `tmdb_cache` as stored. It does not use `getAllCachedContent`, which
refetches every stale title at once and fails if any one of them does.

**Failures.** A 404 writes a `title_releases` row with no dates, so the title is
not asked about daily. Any other failure writes nothing, and the old data stays.

`tmdbClient` gains `getMovieReleaseDates` and an option to skip Next's one-hour
fetch cache, used only here. `TMDBEpisode` gains `episode_type`, and its
`air_date` becomes nullable, which it already is in practice. The episode tracker
reads a missing date as 1970, so it treats those episodes as aired; that is fixed
here.

### Daily job

`GET /api/cron/releases`, scheduled in a new `vercel.json`. Vercel sends
`Authorization: Bearer <CRON_SECRET>`. The route compares it in constant time,
reusing `secretsMatch` from the admin route (moved to `src/lib/auth`), and answers
401 when the secret is wrong or not configured.

1. List the distinct titles that any user has with a status other than Dropped.
2. Keep those that are due, never-fetched first, then oldest first:
   - after 20 hours: shows that are not Ended or Canceled, movies that are not
     Released or Canceled, and movies whose main date is within the last 12 months
   - after 30 days: everything else
3. Refresh them, at most four at a time, and start no new title after 240 seconds.
   The function limit is 300. Whatever is left is first in line the next day.
4. Always run `reopenReturnedShows()`, even if step 3 ran out of time or failed.
5. Log and return the counts: refreshed, failed, left over, reopened.

One title failing never stops the run. Vercel does not retry a failed run and may
occasionally run one twice. Both are harmless: the next run catches up, and every
step can be repeated.

### Titles never fetched

The calendar request refreshes up to 20 followed titles that have no
`title_releases` row, four at a time, before it answers. It returns `pending`, the
number still missing, or 0 if none of the batch could be fetched. While `pending`
is above 0 the page asks again and shows "Adding dates for 42 more titles…" above
the agenda. Whatever could not be fetched is left to the daily job.

This also covers a newly followed title and a large import, so nothing hooks into
status changes.

## 2. Returning shows

### What is wrong today

`user_content_status.next_episode_date` is a per-user copy of one TMDB date, taken
when an episode is ticked. If no next episode was known then, it stays null and
the show never comes back. When it is set, the check runs inside page reads, in
three places, and each one calls TMDB and writes to the database.

### The rule

`reopenReturnedShows()` in `src/lib/releases/returning.ts` is one `UPDATE`. A show
moves from Completed to Watching when it has an episode that:

- is in season 1 or later
- aired after the day the user completed the show
- aired on or before today
- the user has not ticked

Both days are worked out in the user's time zone. The completion day comes from
`updated_at`, which Series Finale already treats as the completion date.
`updated_at` is then set to now.

- Marking the show Completed again sticks until another episode airs.
- Paused, Planning and Dropped shows never move.
- Each user is judged on their own history. The change does not go through list
  sync and adds nothing to the activity feed, as today.

**First run.** Shows completed before this ships are included. Any that gained
episodes since will move to Watching together on the first run. That is the backlog
the old mechanism missed.

### What is removed

- Both "new episode" helpers and the checks that call them in
  `content-status/service.ts`. Reads return the stored status.
- Every read and write of `next_episode_date`, and `nextEpisodeDate` in the status
  API response, which nothing in the app uses.

The column itself stays in this release, because the old version of the app still
selects it while a deploy rolls out. A one-line follow-up migration drops it.

Ticking an episode still decides Completed or Watching at once, from live TMDB
data. That includes completing a show whose next episode is over a month away. The
rule above now reliably brings it back.

### Today's scheduled shows

The homepage hides a scheduled show when the user is caught up and the next
episode is still to come. It used `next_episode_date` for this, so a changed air
date left it wrong. It will use `episode_releases`: hide the show when every aired
episode we store is ticked and the next dated one is after today. With no stored
data, the show appears.

## 3. Calendar API

`GET /api/calendar`, signed in only, using the existing contract pattern
(`src/lib/calendar/{contract,schemas,types,service}.ts`). No parameters.

```ts
interface CalendarResponse {
  today: string; // YYYY-MM-DD in the user's time zone
  from: string; // first day of the month, six months back
  country: string | null;
  pending: number; // 0 once a request makes no progress
  titles: TMDBContent[]; // each title once, as the content dialog needs it
  entries: CalendarEntry[]; // by date, then title
  undated: UndatedEntry[];
}

type CalendarEntry =
  | {
      kind: "episodes";
      tmdbId: number;
      date: string;
      season: number;
      first: number; // episode numbers
      last: number;
      count: number;
      name: string | null; // only when count is 1
      wholeSeason: boolean;
      tag: "newSeason" | "seasonFinale" | null;
      watched: boolean;
    }
  | {
      kind: "movie";
      tmdbId: number;
      date: string;
      tags: Array<"inCinemas" | "atHome">;
      watched: boolean;
    };

interface UndatedEntry {
  tmdbId: number;
  contentType: "movie" | "tv";
  season: number | null;
}
```

**Included:** every title with a status other than Dropped.

**Episodes.** One entry per show, season and day.

- `name` is null when TMDB has none or it is a placeholder (`/^Episode \d+$/i`).
- `wholeSeason` is true when the day covers every episode stored for that season
  and there is more than one.
- `tag` is `newSeason` if the entry includes episode 1, or else `seasonFinale` if
  it includes a finale.
- `watched` is true when every episode in it is ticked, or when the show is
  Completed and the date is on or before the completion day.
- An episode with no date inside a season that has dates is left out.

**Movies.** Up to two entries, cinema and home, or one with both tags if the dates
match. With no country set, or no dates for that country, there is one entry on
the main release date with no tag. `watched` means the movie is Completed.

**Undated.** Shows with an `announced_season` that are not Ended or Canceled, and
movies with no date at all that are not Released or Canceled.

The main release date is not specific to the user's country, and episode dates are
TMDB's, usually the date in the show's home country. A US evening show can appear a
day early in Australia. The help page says so.

## 4. Calendar page

`/calendar`, in the `(shell)` group, using `requireUser` and `PageHeading`.
`NAV_ITEMS` gains Calendar between Lists and Discover, with a calendar icon. The
page is a client component with React Query, key `["calendar"]`.

| Component (`src/components/calendar/`) | Does |
| --- | --- |
| `CalendarClient` | Query, filter, revealed months, states |
| `CalendarAgenda` | Month headings and day rows |
| `CalendarRow` | Poster, title, detail line, tag |
| `CalendarFilter`, `CalendarSkeleton` | All / Shows / Movies, and the loading rows |
| `MonthGrid` | Month with dots, previous and next, pick a day |
| `JumpToDate` | Phone and tablet dialog holding `MonthGrid` |
| `NoDateYet` | Undated titles |

**Layout.** From `lg`: agenda on the left, with two columns of titles per day; on
the right a 320px sticky column with the month and No Date Yet. Below `lg`: one
column, a month button in the heading that opens the jump dialog, and No Date Yet
after the last month.

**Agenda.** Opens at today. Days with nothing are skipped, except today, which
reads "Nothing out today" so there is always an anchor. "Show Earlier" reveals the
latest earlier month that has something, without moving what is on screen, and goes
away when nothing earlier is left.

**Rows.** The detail line is one of:

- "S2E2 · Salt and Paper", or "S2E2" with no name
- "S6E1–3 · 3 episodes"
- "Season 6 · 10 episodes"
- "Movie"

Tags are New Season, Season Finale, In Cinemas and At Home. A watched entry is
dimmed and shows a green "Watched" in place of its tag. A row is a button that
opens `ContentDetailsModal`. There is no poster morph: the thumbnail is a
different, smaller image.

**Month grid.** A dot means an episode, a bar means a new season, finale or movie.
It follows the filter. Picking a day scrolls to it, or to the next day with
something, and reveals earlier months if needed. Months outside the range are
disabled. It is a `grid` with arrow-key movement, and each day's label says how much is
on it, for example "Friday 8 January, 3 releases". It follows the month being read
in the agenda. Jumping from the dialog also moves focus to the chosen day.

**Filter.** All, Shows, Movies, applied in the browser. It also filters No Date
Yet. It is not kept in the URL.

**Country prompt.** When `country` is null and the user follows a movie: "Set your
country to see local movie dates", linking to the streaming settings on the
profile page.

**States**, as mocked:

- Loading: skeleton rows.
- Error: "Couldn't load your calendar" and Try Again. If a refresh fails while
  data is on screen, the data stays.
- Nothing followed: "Nothing to look forward to" and Discover Content.
- No movies: "No movies coming up". Shows get the same with their own words.

**Staying current.** Closing the title dialog invalidates `["calendar"]`. The query also refetches when the app is resumed, as
other pages do, so `today` moves on after midnight.

## 5. Rollout

1. Set `CRON_SECRET` in Vercel (Production).
   The first run reopens the backlog, and a reopened show no longer counts as
   finished in a Series Finale recap generated later. This is accepted: the user
   has not finished it until they catch up, and then it counts again.
2. Apply the migration before deploying. It only adds tables.
3. Deploy, then run the job once by hand from the Vercel dashboard. Repeat until
   nothing is left over. This fills the tables and reopens the backlog.
4. In a later release, drop `next_episode_date`.

Without `CRON_SECRET` the calendar still works from on-demand fetches, but dates go
stale and returned shows are not noticed. The job answering 401 in Vercel's logs is
the sign.

The list sharing work also has migrations. Whichever merges second regenerates its
own on top.

## 6. Testing

**Unit and service**

- Season choice: between seasons, two seasons in range, announced only, never
  aired, only specials.
- Movie dates: limited and wide, digital only, premiere only, country missing.
- `refreshTitle`: duplicates, removed episodes, a 404, a 500 keeping old data.
- Job: wrong and missing secret, due order, time budget, one failure not stopping
  the rest, reopening always run.
- Calendar: grouping, tags, placeholder names, both tags on one day, Dropped left
  out, `today` in a zone ahead of and behind UTC.
- Scheduled shows: caught up, behind, date moved, no stored data.
- Status reads make no TMDB call and no write.

**Against a real database.** `reopenReturnedShows` is SQL, so mocks prove little.
In the e2e database: aired after completion, on the completion day, before it,
already ticked, a special, not yet aired in the user's zone, Paused, completed
again, and running it twice.

**Components.** Each state, the filter, Show Earlier, jumping to an empty day,
arrow keys, row to dialog, and `pending` reaching 0.

**Browser.** Phone, tablet and desktop against the mockups, scroll position after
Show Earlier, and one job run against real TMDB data.

## 7. Documentation

- New help article on the calendar, covering home-country dates, "At Home" and
  what happens when a show returns. Update "Watch status explained" and "Track TV
  episodes" to match.
- `openapi.yaml`: the calendar route, and `nextEpisodeDate` removed.
- `.env.example` and README: `CRON_SECRET`, the job, and the roadmap entry.
- `.design-sync/conventions.md`: the calendar components.
