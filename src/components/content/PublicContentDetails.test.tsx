import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { TMDBContent } from "@/lib/content-status/types";

import { PublicContentDetails } from "./PublicContentDetails";

vi.mock("next/navigation", () => ({
  usePathname: () => "/lists/l1",
  useSearchParams: () => new URLSearchParams("sortOrder=descending&open=movie-1"),
}));

const severance: TMDBContent = {
  tmdbId: 95396,
  contentType: "tv",
  title: "Severance",
  overview: "Mark leads a team.",
  posterPath: null,
  backdropPath: null,
  releaseDate: "2022-02-18",
  voteAverage: 8.4,
  voteCount: 2140,
  popularity: 0,
  genreIds: [],
  adult: null,
  watchStatus: null,
  statusUpdatedAt: null,
};

describe("PublicContentDetails", () => {
  it("shows what the page already knows, without a request", () => {
    const fetchMock = vi.spyOn(global, "fetch");
    render(
      <PublicContentDetails content={severance} isOpen onClose={vi.fn()} />,
    );

    expect(
      screen.getByRole("dialog", { name: "Severance" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Mark leads a team.")).toBeInTheDocument();
    expect(screen.getByAltText("TMDB")).toBeInTheDocument();
    expect(screen.queryByRole("tab")).not.toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each(["Track this", "Add to a list", "sign in"])(
    "sends %s to sign in, and back to this title",
    (name) => {
      render(
        <PublicContentDetails content={severance} isOpen onClose={vi.fn()} />,
      );

      const href = screen.getByRole("link", { name }).getAttribute("href")!;
      const url = new URL(href, "https://watch.test");
      expect(url.pathname).toBe("/auth");
      expect(url.searchParams.get("redirect")).toBe(
        "/lists/l1?sortOrder=descending&open=tv-95396",
      );
    },
  );
});
