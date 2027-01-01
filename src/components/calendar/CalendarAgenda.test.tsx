import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { EpisodesEntry } from "@/lib/calendar/types";
import type { TMDBContent } from "@/lib/content-status/types";

import { CalendarAgenda } from "./CalendarAgenda";
import { groupByMonth } from "./days";

const episodes = (
  tmdbId: number,
  overrides: Partial<EpisodesEntry> = {},
): EpisodesEntry => ({
  kind: "episodes",
  tmdbId,
  date: "2027-01-05",
  season: 2,
  first: 1,
  last: 1,
  count: 1,
  name: null,
  wholeSeason: false,
  tag: null,
  watched: false,
  ...overrides,
});

function row(name: string) {
  return screen.getByRole("button", { name: new RegExp(name) });
}

describe("CalendarAgenda", () => {
  function setup() {
    const months = groupByMonth(
      [
        {
          kind: "movie",
          tmdbId: 1,
          date: "2027-01-05",
          tags: ["inCinemas", "atHome"],
          watched: false,
        },
        episodes(2, { tag: "newSeason" }),
        episodes(3, { tag: "seasonFinale" }),
        episodes(4, { tag: "newSeason", watched: true }),
      ],
      "2027-01-10",
    );
    render(
      <CalendarAgenda
        months={months}
        today="2027-01-10"
        titleFor={(entry) =>
          ({ title: `Title ${entry.tmdbId}`, posterPath: null }) as TMDBContent
        }
        onOpen={vi.fn()}
      />,
    );
  }

  it("tags movies, new seasons and finales", () => {
    setup();
    expect(within(row("Title 1")).getByText("In Cinemas")).toBeVisible();
    expect(within(row("Title 1")).getByText("At Home")).toBeVisible();
    expect(within(row("Title 2")).getByText("New Season")).toBeVisible();
    expect(within(row("Title 3")).getByText("Season Finale")).toBeVisible();
  });

  it("shows Watched in place of a tag", () => {
    setup();
    expect(within(row("Title 4")).getByText("Watched")).toBeVisible();
    expect(within(row("Title 4")).queryByText("New Season")).toBeNull();
  });

  it("names today in its heading, and only today", () => {
    setup();
    const [other, today] = screen.getAllByRole("heading", { level: 3 });
    expect(today).toHaveAccessibleName(/^Today, .*10/);
    expect(other).not.toHaveAccessibleName(/Today/);
  });
});
