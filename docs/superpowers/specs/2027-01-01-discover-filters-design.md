# Discover Filters

Date: 2027-01-01
Status: Approved.
Mockups: https://claude.ai/artifact/Kq8E3ysmGedrMMMKrJxYiY (Discover, 7 frames)
Brief: [redesign briefs](./2026-12-30-redesign-briefs.md)

Filters that are always in reach on a desktop and one tap away on a phone, several
genres at once, decades, and only what the user can stream. Sorting, which is
partly broken today, works for shows and films alike.

## Goals

- The filter bar, phone dialog and states as mocked.
- Every filter and sort does what it says for shows, films and both together.
- Going back to Discover, or opening its link, keeps the filters.

## Non-goals

- Filters while searching, other than type. TMDB's search does not support them.
- More than the first page of search results. That is how search works today.
- Filtering by rating, runtime, language, cast or watch status.
- Changing list recommendations or For You, which share the TMDB client.
- Rent or buy. On My Services means included with the service, or free with ads.

## What is wrong today

Checked against TMDB on 2027-01-01:

- **Release Date does nothing for shows.** TMDB ignores `release_date.desc` there
  and returns them by popularity.
- **No sort works with All selected.** The two lists are always merged by
  popularity, whatever was picked.
- **Release Date for films starts in 2115.** It lists unmade films first.
- **Rating is led by titles with a single vote.**
- **Eleven genres find no shows**, Action and Horror among them, and eight find no
  films. Each type has its own list, and the page merges them by id, so it offers
  near duplicates such as "War" and "War & Politics".
- **Load More can fail.** TMDB refuses pages after 500, but reports more, and All
  adds the two page counts together.
- **A failed request looks like an empty page.** It says "No content available".

## Decisions

| Decision | Choice | Why |
| --- | --- | --- |
| Where filters live | In the address, replacing the current entry | Back, reload and shared links keep them. One Back still leaves the page, however many filters were changed. |
| Applying, desktop | At once | As mocked: the results change behind the open menu. |
| Applying, phone | On Show Results | Results are hidden behind the dialog, so each tap would be a wasted request. |
| No services saved | The switch is off and disabled, with a link to set them up | Hiding it would hide that it exists. |
| Genres | One plain list, mapped to each type's own ids | TMDB's two lists do not match. |
| Several genres | Any of them | Decided in the brief. |
| Sorting All | Merge each pair of pages by the chosen sort | A perfect order would mean fetching far ahead. See [Merging](#merging-shows-and-films). |
| Minimum votes | 200 for Top Rated, 10 for Newest | Tested. See [Sorts](#sorts). |
| Trending Today | Only when nothing is filtered, sorted or searched | As in the mocked filtered states. It ignores filters, so it would be confusing under them. |

## 1. The page

### Desktop (768px and up)

Under the search box, one row that wraps: All / Shows / Movies, **Genre**,
**Released**, the **On My Services** switch, and the sort at the far right.

- **Genre** opens a menu of chips. The button names what is picked, "Mystery,
  Sci-Fi", and "Sci-Fi +2" from three. The foot says "Matches any you pick" and has
  Clear.
- **Released** opens the same kind of menu, for a single choice. Clear undoes it.
- **Clear All** appears beside the filters when any is on. It resets type, genre,
  released and services, and keeps the sort.

### Phone (below 768px)

Type on its own row, then **Filters** and the sort side by side.

- **Filters** opens a dialog with On My Services, Genre and Released, all as chips
  but the switch. Under the switch are the names of the user's services.
- The dialog edits a copy. **Show Results** applies it; closing any other way
  discards it. **Clear All** empties the copy.
- With filters on, the button says "Filters · 3" and each is a chip above the
  results that removes it. The count is of chips: each genre is one. Type is not
  counted, as it is always visible.

### States

| State | Shown |
| --- | --- |
| Loading | Skeleton grid on first load. Changing a filter dims the current results until the new ones arrive. |
| No matches | "Nothing matches those filters", "Remove one or two and try again.", Clear All |
| Failed | "Couldn't load titles" and Try Again. A failed Load More keeps the results and says so beside the button. |
| Searching | Only the type filter, then "Search Results for “…”". The other filters come back when the search is cleared. |
| No services saved | Switch disabled, with "Choose Your Services", linking to `/profile#streaming` |

The number of results is not shown: TMDB stops counting at 20,001. A status
message for screen readers says when results have changed.

### The address

`/search?type=tv&genre=mystery&genre=sci-fi&released=2020s&services=1&sort=rated&q=…`

- Defaults are left out, so plain `/search` is the unfiltered page.
- Anything not recognised is ignored, like the route today.
- Changes use `history.replaceState`, which Next.js follows without asking the
  server for the page again.
- On a phone, Show Results closes the dialog, which goes back one entry. The filters
  must be written after that (`afterBackToClose`), or going back undoes them.

## 2. Filters

### Genres

Ids are TMDB's. A dash means TMDB has no such genre for that type.

| Genre | Films | Shows |
| --- | --- | --- |
| Action | 28 | 10759 |
| Adventure | 12 | 10759 |
| Animation | 16 | 16 |
| Comedy | 35 | 35 |
| Crime | 80 | 80 |
| Documentary | 99 | 99 |
| Drama | 18 | 18 |
| Family | 10751 | 10751 |
| Fantasy | 14 | 10765 |
| History | 36 | – |
| Horror | 27 | – |
| Kids | – | 10762 |
| Music | 10402 | – |
| Mystery | 9648 | 9648 |
| Reality | – | 10764 |
| Romance | 10749 | – |
| Sci-Fi | 878 | 10765 |
| Thriller | 53 | – |
| War | 10752 | 10768 |
| Western | 37 | 37 |

- This is the mocked list plus History, Kids, Music and Reality, which can be picked
  today. TV Movie, News, Soap and Talk are dropped.
- Shows and Movies each list only the genres that exist for them. Switching type
  drops any picked genre the new type lacks.
- With All, a type that has none of the picked genres is not searched: Horror finds
  films only.
- Shows share one id for Action and Adventure, and one for Fantasy and Sci-Fi. Each
  pair finds the same shows.

### Released

This year, last year, this decade, the four before it, then Older. In 2027: 2027,
2026, 2020s, 2010s, 2000s, 1990s, 1980s, Older (before 1980). They follow the
calendar in the user's time zone.

Films use TMDB's main release date. Shows use the day they first aired, so a show
that began in 2015 is under 2010s even if it is still running.

### On My Services

The server reads the user's country and the services saved for it, and asks TMDB for
titles on any of them in that country, by subscription or with ads. The browser sends
only that the filter is on. If the user has none saved, the server ignores the filter,
and the page shows the disabled switch.

### Sorts

| Sort | Order | Limits |
| --- | --- | --- |
| Popular (default) | Popularity | None |
| Top Rated | Rating | At least 200 votes |
| Newest | Film's main release date, show's first air date | Out by today in the user's time zone, at least 10 votes |

200 votes leaves about 15,400 films and 2,700 shows. At 50, the top shows are
obscure titles with 60 to 150 votes. The limit does thin out narrow picks: 1980s
Westerns go from 29 films to 9.

## 3. Server

`GET /api/tmdb/discover` keeps its path and response. Its query becomes:

| Parameter | Values |
| --- | --- |
| `type` | `movie`, `tv`, or absent for both |
| `genre` | Genre names as in the address, repeated |
| `released` | A year, a decade such as `1990s`, or `older` |
| `services` | `1` |
| `sort` | `popular`, `rated`, `newest` |
| `page` | 1 to 500 |

The old `genre` ids, `year` and `sort_by` go. Only the Discover page uses this route.
An open tab from before the deploy falls back to unfiltered results until it reloads.

| File | Purpose |
| --- | --- |
| `src/lib/discover/filters.ts` | The filters' type, options, and reading and writing the address. Used by both sides. |
| `src/lib/discover/genres.ts` | The genre table |
| `src/lib/discover/service.ts` | Turns filters into TMDB requests, and merges shows with films |

`discoverMovies` and `discoverTVShows` gain date ranges, minimum votes, and services
with a country. What they send for list recommendations and For You must not change,
and a test pins it. Their unused `genre` and `year` go.

Also removed: `/api/tmdb/genres`, which nothing calls, and `year` from
`/api/tmdb/search`, which only the old filter used. The client's search methods keep
it for the end-to-end seeder. The page stops fetching TMDB's
genre lists, so it opens with two fewer requests.

### Merging shows and films

Page N of All is page N of each, merged by the chosen sort. Within a page the order
is right. Between pages it can step back slightly, because one list falls away
faster than the other.

There are more pages while either list has one, up to 500. A list that has run out
adds nothing. A title already shown is skipped, as popularity can change
between two requests.

If either request fails, the page fails. Showing only films would look like an
answer.

## 4. Browser

| Component | Purpose |
| --- | --- |
| `SearchClient` | Search box, results and states. Loses its filter code. |
| `useDiscoverFilters` | The filters and search, in the address |
| `DesktopFilters` | The row of filters |
| `PhoneFilters` | Type and sort, the dialog with its copy, and the removable chips |
| `FilterMenu` | A desktop button that opens a menu of chips |
| `FilterChips` | Chips to pick one or several, used by the menus and the dialog |
| `ServicesSwitch`, `SortSelect` | Shared by both layouts |
| `TypeFilter` | All / Shows / Movies, moved from `CalendarFilter` and shared with the calendar |

- Choices are toggle buttons in a named group, so their state is announced. Removing
  a chip moves focus to the next one, or to Filters after the last.
- The content card leaves its long-press hint out until it has hydrated. React Aria
  shares one element between cards with the same hint, so a card that hydrates late,
  as Trending now can, would not match the server's HTML.
- Touch targets are at least 44px on a phone, as elsewhere.

## Testing

- **Unit:** the address both ways, including bad values; genres by type; years around
  New Year and across time zones; each sort's parameters; merging, page limits and
  repeated titles.
- **Component:** picking and clearing; the dialog's discard and apply; removing chips
  and focus; switching type with Horror picked; every state in the table; Load More
  failing.
- **Unchanged:** what list recommendations and For You send to TMDB.
- **Postgres:** services are read only for the user's current country.
- **In a browser**, against TMDB, at 390, 820 and 1280px: each filter and sort with
  each type; filter, leave, and go back; reload; the phone dialog and the Back
  gesture.

## Release

No migration and no new environment variables. The help article
`browse-by-genre-and-filters` is rewritten and its old screenshot removed.

This finishes the redesign, so the briefs document goes too, once its two follow-ups
(PRs #82 and #83) are merged.
