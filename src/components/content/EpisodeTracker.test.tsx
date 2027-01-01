import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach,beforeEach, describe, expect, it, vi } from "vitest";

import type { TMDBTVShowDetails } from "@/lib/tmdb/client";

import { EpisodeTracker } from "./EpisodeTracker";

function setupQueryClient() {
  return new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
}

function renderWithQuery(ui: React.ReactElement, client?: QueryClient) {
  const queryClient = client ?? setupQueryClient();
  return render(
    <QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>,
  );
}

describe("EpisodeTracker", () => {
  const tvShowId = 5;
  const pastDate = new Date();
  pastDate.setDate(pastDate.getDate() - 7);
  const futureDate = new Date();
  futureDate.setDate(futureDate.getDate() + 7);

  let seasonsData: any;

  beforeEach(() => {
    seasonsData = {
      season: {
        season_number: 1,
        name: "Season 1",
        episodes: [
          {
            episode_number: 1,
            air_date: pastDate.toISOString(),
            name: "Episode One",
            overview: "First",
            runtime: 42,
          },
          {
            episode_number: 2,
            air_date: futureDate.toISOString(),
            name: "Episode Two",
            overview: "Second",
            runtime: 44,
          },
        ],
      },
    };

    const fetchMock = vi.fn(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const method = (init?.method || "GET").toUpperCase();
        if (url === `/api/status/episodes?tmdbId=${tvShowId}`) {
          return { ok: true, json: async () => ({ episodes: [] }) } as Response;
        }
        if (url === `/api/tmdb/episodes/${tvShowId}?season=1`) {
          return { ok: true, json: async () => seasonsData } as Response;
        }
        if (url === "/api/status/episodes" && method === "POST") {
          return {
            ok: true,
            json: async () => ({ newStatus: "watching" }),
          } as Response;
        }
        if (url === "/api/status/episodes" && method === "PUT") {
          return { ok: true, json: async () => ({}) } as Response;
        }
        return { ok: true, json: async () => ({}) } as Response;
      },
    ) as any;
    vi.spyOn(global, "fetch").mockImplementation(fetchMock);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("treats an episode with no date as not aired", async () => {
    seasonsData.season.episodes[1].air_date = null;
    renderWithQuery(
      <EpisodeTracker
        tvShowId={tvShowId}
        tvShowDetails={{ number_of_seasons: 1 } as TMDBTVShowDetails}
      />,
    );
    await userEvent.click(
      await screen.findByRole("button", { name: /Season 1/i }),
    );

    const [, undated] = document.querySelectorAll(
      "button.w-6.h-6.rounded-full",
    );
    expect(undated).toBeDisabled();
  });

  it("loads seasons, expands, and toggles an episode", async () => {
    const details: TMDBTVShowDetails = {
      id: tvShowId,
      name: "Track Show",
      overview: "Overview",
      poster_path: null,
      backdrop_path: null,
      first_air_date: "2023-01-01",
      vote_average: 7.2,
      vote_count: 100,
      genre_ids: [],
      original_language: "en",
      original_name: "Track Show",
      popularity: 0,
      number_of_seasons: 1,
      number_of_episodes: 2,
      genres: [],
    } as any;

    renderWithQuery(
      <EpisodeTracker tvShowId={tvShowId} tvShowDetails={details} />,
    );

    // Wait for Episode Progress heading
    expect(await screen.findByText(/Episode Progress/i)).toBeInTheDocument();

    // Expand Season 1
    const seasonHeaderBtn = screen.getByRole("button", { name: /Season 1/i });
    const user = userEvent.setup();
    await user.click(seasonHeaderBtn);

    // Find first episode block
    const toggles = document.querySelectorAll(
      "button.w-6.h-6.rounded-full",
    ) as NodeListOf<HTMLButtonElement>;
    expect(toggles.length).toBeGreaterThan(0);
    const toggleBtn = toggles[0]!;
    expect(toggleBtn).not.toBeDisabled();

    // Toggle watch status
    await user.click(toggleBtn);
    await waitFor(() => expect(toggleBtn).toHaveClass("bg-green-500"));

    // Future episode should be disabled
    const futureToggle = toggles[1];
    expect(futureToggle).toBeDisabled();
  });

  it("marks the calendar stale once an episode tick is saved", async () => {
    const client = setupQueryClient();
    client.setQueryData(["calendar"], {});
    renderWithQuery(
      <EpisodeTracker
        tvShowId={tvShowId}
        tvShowDetails={{ number_of_seasons: 1 } as TMDBTVShowDetails}
      />,
      client,
    );
    await userEvent.click(
      await screen.findByRole("button", { name: /Season 1/i }),
    );
    expect(client.getQueryState(["calendar"])!.isInvalidated).toBe(false);

    await userEvent.click(
      document.querySelector<HTMLButtonElement>("button.w-6.h-6.rounded-full")!,
    );
    await waitFor(() =>
      expect(client.getQueryState(["calendar"])!.isInvalidated).toBe(true),
    );
  });

  describe("unaired episodes", () => {
    const ticked = (episodeNumber: number) => ({
      seasonNumber: 1,
      episodeNumber,
      watched: true,
    });

    async function renderTicked(...episodes: number[]) {
      const original = vi.mocked(global.fetch).getMockImplementation()!;
      vi.mocked(global.fetch).mockImplementation(async (input, init) =>
        String(input) === `/api/status/episodes?tmdbId=${tvShowId}`
          ? ({
              ok: true,
              json: async () => ({ episodes: episodes.map(ticked) }),
            } as Response)
          : original(input, init),
      );
      renderWithQuery(
        <EpisodeTracker
          tvShowId={tvShowId}
          tvShowDetails={{ number_of_seasons: 1 } as TMDBTVShowDetails}
        />,
      );
      await userEvent.click(
        await screen.findByRole("button", { name: /Season 1/i }),
      );
      return document.querySelectorAll<HTMLButtonElement>(
        "button.w-6.h-6.rounded-full",
      );
    }

    const sentBody = (method: string) =>
      JSON.parse(
        String(
          vi
            .mocked(global.fetch)
            .mock.calls.find(([, init]) => init?.method === method)![1]!.body,
        ),
      );

    it.each([
      ["no date", null],
      ["a future date", "2999-01-01"],
    ])("lets a ticked episode with %s be unticked", async (_, airDate) => {
      seasonsData.season.episodes[1].air_date = airDate;
      const [, toggle] = await renderTicked(2);

      expect(toggle).toBeEnabled();
      await userEvent.click(toggle!);

      await waitFor(() => expect(toggle).toBeDisabled());
      expect(sentBody("POST")).toMatchObject({
        episodeNumber: 2,
        watched: false,
      });
    });

    it("resets only the ticked episodes, aired or not", async () => {
      seasonsData.season.episodes[1].air_date = null;
      seasonsData.season.episodes.push(
        { ...seasonsData.season.episodes[0], episode_number: 3 },
      );
      await renderTicked(1, 2);

      await userEvent.click(screen.getByRole("button", { name: "Reset" }));

      expect(sentBody("PUT").episodes).toEqual([
        { seasonNumber: 1, episodeNumber: 1, watched: false },
        { seasonNumber: 1, episodeNumber: 2, watched: false },
      ]);
    });

    it("offers no Reset when nothing is ticked", async () => {
      await renderTicked();

      expect(
        screen.queryByRole("button", { name: "Reset" }),
      ).not.toBeInTheDocument();
    });

    it("skips an undated episode on Mark All", async () => {
      seasonsData.season.episodes[1].air_date = null;
      await renderTicked();

      await userEvent.click(screen.getByRole("button", { name: "Mark All" }));

      expect(sentBody("PUT").episodes).toMatchObject([
        { episodeNumber: 1, watched: true },
      ]);
      expect(sentBody("PUT").episodes).toHaveLength(1);
    });

    it("offers no Mark All when every aired episode is ticked", async () => {
      await renderTicked(1);

      expect(
        screen.queryByRole("button", { name: "Mark All" }),
      ).not.toBeInTheDocument();
    });

    const answerPut = (response: Partial<Response>) => {
      const original = vi.mocked(global.fetch).getMockImplementation()!;
      vi.mocked(global.fetch).mockImplementation(async (input, init) =>
        init?.method === "PUT"
          ? ({ headers: new Headers(), ...response } as Response)
          : original(input, init),
      );
    };

    it("reports the show's new status after Mark All", async () => {
      answerPut({ ok: true, json: async () => ({ newStatus: "completed" }) });
      const onShowStatusChanged = vi.fn();
      await renderTicked();
      cleanup();
      renderWithQuery(
        <EpisodeTracker
          tvShowId={tvShowId}
          tvShowDetails={{ number_of_seasons: 1 } as TMDBTVShowDetails}
          onShowStatusChanged={onShowStatusChanged}
        />,
      );

      await userEvent.click(
        await screen.findByRole("button", { name: "Mark All" }),
      );

      await waitFor(() =>
        expect(onShowStatusChanged).toHaveBeenCalledWith("completed"),
      );
    });

    it("says so when a season cannot be updated", async () => {
      await renderTicked();
      answerPut({ ok: false, status: 500, json: async () => ({}) });

      await userEvent.click(screen.getByRole("button", { name: "Mark All" }));

      expect(await screen.findByRole("alert")).toHaveTextContent(
        "Couldn't update this season",
      );
    });
  });

  describe("season failures", () => {
    const twoSeasons = {
      id: tvShowId,
      name: "Track Show",
      overview: "Overview",
      poster_path: null,
      backdrop_path: null,
      first_air_date: "2023-01-01",
      vote_average: 7.2,
      vote_count: 100,
      genre_ids: [],
      original_language: "en",
      original_name: "Track Show",
      popularity: 0,
      number_of_seasons: 2,
      number_of_episodes: 2,
      genres: [],
    } as any as TMDBTVShowDetails;

    function mockSeason2(
      respond: () => Promise<Response> | Response | never,
    ) {
      const original = vi.mocked(global.fetch).getMockImplementation()!;
      vi.mocked(global.fetch).mockImplementation(
        async (input: RequestInfo | URL, init?: RequestInit) => {
          if (String(input) === `/api/tmdb/episodes/${tvShowId}?season=2`) {
            return respond();
          }
          return original(input, init);
        },
      );
    }

    it("skips a season TMDB reports as not found", async () => {
      mockSeason2(
        () =>
          ({
            ok: false,
            status: 404,
            json: async () => ({
              error: "Season not found",
              code: "seasonNotFound",
            }),
          }) as Response,
      );

      renderWithQuery(
        <EpisodeTracker tvShowId={tvShowId} tvShowDetails={twoSeasons} />,
      );

      expect(
        await screen.findByRole("button", { name: /Season 1/i }),
      ).toBeInTheDocument();
      expect(
        screen.queryByRole("button", { name: /Season 2/i }),
      ).not.toBeInTheDocument();
    });

    it("shows the error state when a season is unavailable upstream", async () => {
      mockSeason2(
        () =>
          ({
            ok: false,
            status: 503,
            json: async () => ({
              error: "TMDB is unavailable",
              code: "upstreamUnavailable",
            }),
          }) as Response,
      );

      renderWithQuery(
        <EpisodeTracker tvShowId={tvShowId} tvShowDetails={twoSeasons} />,
      );

      expect(
        await screen.findByRole("button", { name: /Retry/i }),
      ).toBeInTheDocument();
      expect(
        screen.queryByRole("button", { name: /Season 1/i }),
      ).not.toBeInTheDocument();
    });

    it("shows the error state when a season request cannot reach the server", async () => {
      mockSeason2(() => {
        throw new TypeError("Failed to fetch");
      });

      renderWithQuery(
        <EpisodeTracker tvShowId={tvShowId} tvShowDetails={twoSeasons} />,
      );

      expect(
        await screen.findByRole("button", { name: /Retry/i }),
      ).toBeInTheDocument();
      expect(
        screen.queryByRole("button", { name: /Season 1/i }),
      ).not.toBeInTheDocument();
    });
  });
});
