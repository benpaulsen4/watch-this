import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { ForYouItem, ForYouResponse } from "@/lib/for-you/types";

import { ForYou } from "./ForYou";

vi.mock("@/components/content/ContentDetailsModal", () => ({
  ContentDetailsModal: ({ isOpen, onClose }: any) =>
    isOpen ? <button onClick={onClose}>Close dialog</button> : null,
}));

const content = (tmdbId: number, title: string) =>
  ({
    tmdbId,
    contentType: "tv",
    title,
    posterPath: null,
    releaseDate: "2022-01-01T00:00:00.000Z",
    voteAverage: 8,
    watchStatus: null,
  }) as any;

const today = (
  tmdbId: number,
  title: string,
  over: Partial<Extract<ForYouItem, { kind: "today" }>> = {},
): ForYouItem => ({
  kind: "today",
  content: content(tmdbId, title),
  episode: { season: 3, episode: 6 },
  watched: false,
  ...over,
});
const suggestion = (
  tmdbId: number,
  title: string,
  like: string | null = null,
): ForYouItem => ({
  kind: "recommendation",
  content: content(tmdbId, title),
  like,
});

const response = (over: Partial<ForYouResponse> = {}): ForYouResponse => ({
  today: "2027-01-02",
  items: [],
  tracksAnything: true,
  recommendations: "ready",
  ...over,
});

const json = (body: unknown, ok = true) => ({
  ok,
  status: ok ? 200 : 500,
  json: async () => body,
});

describe("ForYou", () => {
  const getForYou = vi.fn();
  const calculate = vi.fn();
  const markNext = vi.fn();

  beforeEach(() => {
    calculate.mockResolvedValue(json({ updated: true }));
    markNext.mockResolvedValue(
      json({
        newStatus: null,
        episodeDetails: { seasonNumber: 3, episodeNumber: 6, name: "Barricades" },
      }),
    );
    vi.stubGlobal("fetch", (url: string) => {
      if (url === "/api/for-you") return getForYou();
      if (url === "/api/for-you/recommendations") return calculate();
      if (url === "/api/status/episodes/next") return markNext();
      throw new Error(`Unexpected request: ${url}`);
    });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetAllMocks();
  });

  function renderForYou(...answers: Partial<ForYouResponse>[]) {
    for (const answer of answers)
      getForYou.mockResolvedValueOnce(json(response(answer)));
    render(
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: 0 } } })}
      >
        <ForYou />
      </QueryClientProvider>,
    );
  }
  const cards = () =>
    screen
      .getAllByRole("button", { name: /, TV show/ })
      .map((card) => card.getAttribute("aria-label"));
  const placeholders = () => screen.queryAllByLabelText("Loading content");

  it("says why each title is there", async () => {
    renderForYou({
      items: [
        today(1, "Silo"),
        today(2, "The Office", { episode: null }),
        today(3, "Bluey", { episode: null, watched: true }),
        { kind: "newSeason", content: content(4, "Severance"), season: 3 },
        suggestion(5, "Dark", "Severance"),
        suggestion(6, "Andor"),
      ],
    });
    expect(placeholders()).toHaveLength(12);
    await screen.findByText("Silo");

    expect(cards()).toEqual([
      "Silo, TV show, Today · S3E6",
      "The Office, TV show, Today",
      "Bluey, TV show, Watched",
      "Severance, TV show, Season 3 out now",
      "Dark, TV show, Like Severance",
      "Andor, TV show, Recommended",
    ]);
    expect(
      screen
        .getAllByRole("button", { name: /^Mark/ })
        .map((tick) => tick.getAttribute("aria-label")),
    ).toEqual([
      "Mark S3E6 of Silo watched",
      "Mark the next episode of The Office watched",
    ]);
    expect(screen.getByText(/2 January|January 2/)).toBeInTheDocument();
    expect(calculate).not.toHaveBeenCalled();
  });

  it("moves a ticked show behind the unwatched ones, without reloading", async () => {
    renderForYou({
      items: [
        today(1, "Bluey"),
        today(2, "Silo"),
        today(3, "Andor", { episode: null, watched: true }),
        suggestion(4, "Dark"),
      ],
    });
    const tick = await screen.findByRole("button", {
      name: "Mark S3E6 of Bluey watched",
    });
    tick.focus();
    await userEvent.keyboard("{Enter}");
    await screen.findByText(/marked as watched/);
    expect(cards()[0]).toMatch(/^Bluey/);

    await waitFor(
      () =>
        expect(cards()).toEqual([
          "Silo, TV show, Today · S3E6",
          "Andor, TV show, Watched",
          "Bluey, TV show, Watched",
          "Dark, TV show, Recommended",
        ]),
      { timeout: 3500 },
    );
    expect(
      screen.getByRole("button", { name: "Bluey, TV show, Watched" }),
    ).toHaveFocus();
    expect(getForYou).toHaveBeenCalledTimes(1);
  });

  it("reloads after a title's dialog closes", async () => {
    renderForYou(
      { items: [suggestion(1, "Dark"), suggestion(2, "Andor")] },
      { items: [suggestion(2, "Andor")] },
    );
    await userEvent.click(await screen.findByText("Dark"));
    await userEvent.click(screen.getByText("Close dialog"));
    await waitFor(() =>
      expect(cards()).toEqual(["Andor, TV show, Recommended"]),
    );
  });

  it("works out a due set without reloading the grid", async () => {
    renderForYou({ items: [suggestion(1, "Dark")], recommendations: "due" });
    await screen.findByText("Dark");
    await waitFor(() => expect(calculate).toHaveBeenCalledTimes(1));
    expect(placeholders()).toHaveLength(0);
    await calculate.mock.results[0]!.value;
    expect(getForYou).toHaveBeenCalledTimes(1);
  });

  it("holds places for a first set, then shows it", async () => {
    let finish = (_: unknown) => {};
    calculate.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    renderForYou(
      { items: [today(1, "Silo")], recommendations: "missing" },
      { items: [today(1, "Silo"), suggestion(2, "Dark")] },
    );
    await screen.findByText("Silo");
    expect(placeholders()).toHaveLength(11);

    finish(json({ updated: true }));
    expect(await screen.findByText("Dark")).toBeInTheDocument();
    expect(placeholders()).toHaveLength(0);
    expect(calculate).toHaveBeenCalledTimes(1);
  });

  it("drops the placeholders when a first set cannot be worked out", async () => {
    calculate.mockResolvedValue(json({ error: "no" }, false));
    renderForYou({ recommendations: "missing" });
    expect(
      await screen.findByText("Nothing to suggest right now"),
    ).toBeInTheDocument();
    expect(placeholders()).toHaveLength(0);
    expect(calculate).toHaveBeenCalledTimes(1);
  });

  it("tells a new user what fills it", async () => {
    renderForYou({ tracksAnything: false });
    expect(await screen.findByText("Nothing here yet")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Discover Content" }),
    ).toHaveAttribute("href", "/search");
    expect(screen.queryByText(/January/)).not.toBeInTheDocument();
  });

  it("offers to try again when it cannot load", async () => {
    getForYou.mockResolvedValueOnce(json({ error: "no" }, false));
    renderForYou({ items: [suggestion(1, "Dark")] });
    // Queued first, so the first request fails.
    expect(
      await screen.findByText("Couldn't load your picks"),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Try Again" }));
    expect(await screen.findByText("Dark")).toBeInTheDocument();
  });
});
