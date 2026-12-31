import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { Mock } from "vitest";
import { afterEach,beforeEach, describe, expect, it, vi } from "vitest";

import type { TMDBContent } from "@/lib/content-status/types";
import type { TMDBTVShowDetails } from "@/lib/tmdb/client";

import { ContentDetailsModal } from "./ContentDetailsModal";

// Mock next/image to a simple img for jsdom
vi.mock("next/image", () => ({
  default: (props: any) => {
    const { src, alt, ...rest } = props;
    return <img src={typeof src === "string" ? src : ""} alt={alt} {...rest} />;
  },
}));

// Mock useStreamingPreferences to provide a region
vi.mock("@/components/providers/AuthProvider", () => {
  return {
    useStreamingPreferences: () => ({
      streamingPreferences: { country: "US", providers: [] },
      streamingLoading: false,
      refreshStreamingPreferences: vi.fn(),
    }),
  };
});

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

describe("ContentDetailsModal", () => {
  let fetchMock: Mock<typeof fetch>;

  beforeEach(() => {
    fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.startsWith("/api/tmdb/details?type=tv")) {
        const data: Partial<TMDBTVShowDetails> = {
          id: 2,
          name: "Test Show",
          overview: "Show overview",
          poster_path: null,
          backdrop_path: null,
          first_air_date: "2023-01-01",
          vote_average: 7.2,
          vote_count: 500,
          genre_ids: [],
          original_language: "en",
          original_name: "Test Show",
          popularity: 0,
          number_of_seasons: 2,
          number_of_episodes: 20,
          genres: [{ id: 1, name: "Drama" }],
        } as any;
        return {
          ok: true,
          json: async () => data,
        } as Response;
      }
      if (url.startsWith("/api/watch/content?type=tv")) {
        const data = {
          providers: {
            flatrate: [
              { provider_id: 8, provider_name: "Netflix", logo_path: null },
            ],
          },
        };
        return { ok: true, json: async () => data } as Response;
      }
      if (url.startsWith("/api/status/content") && init?.method === "POST") {
        return {
          ok: true,
          json: async () => ({ status: "completed" }),
        } as Response;
      }
      if (url.startsWith("/api/status/episodes/next") && init?.method === "POST") {
        return {
          ok: true,
          status: 201,
          json: async () => ({
            newStatus: "watching",
            episode: {},
            episodeDetails: {
              seasonNumber: 2,
              episodeNumber: 3,
              name: "Third",
              airDate: "2023-02-01",
            },
          }),
        } as Response;
      }
      // Default empty
      return { ok: true, json: async () => ({}) } as Response;
    }) as any;
    vi.spyOn(global, "fetch").mockImplementation(fetchMock);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("renders tabs for TV content when open", async () => {
    const tv: TMDBContent = {
      tmdbId: 2,
      contentType: "tv",
      title: "Test Show",
      overview: "Overview",
      posterPath: null,
      backdropPath: null,
      releaseDate: "2023-01-01",
      voteAverage: 7.2,
      voteCount: 500,
      genreIds: [],
      popularity: 0,
      adult: null,
      watchStatus: "watching",
      statusUpdatedAt: null,
    };

    renderWithQuery(
      <ContentDetailsModal content={tv} isOpen={true} onClose={() => {}} />,
    );

    // Tabs
    expect(
      await screen.findByRole("tab", { name: /Overview/i }),
    ).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /Episodes/i })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /Lists/i })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /Schedule/i })).toBeInTheDocument();
    // Streaming provider chip appears
    await waitFor(() =>
      expect(screen.getByText(/Netflix/i)).toBeInTheDocument(),
    );
  });

  describe("release date", () => {
    const released = (releaseDate: string): TMDBContent => ({
      tmdbId: 3,
      contentType: "movie",
      title: "Test Movie",
      overview: "Overview",
      posterPath: null,
      backdropPath: null,
      releaseDate,
      voteAverage: 7.2,
      voteCount: 500,
      genreIds: [],
      popularity: 0,
      adult: null,
      watchStatus: null,
      statusUpdatedAt: null,
    });

    afterEach(() => {
      vi.unstubAllEnvs();
    });

    it("shows the same day and year west of UTC", () => {
      vi.stubEnv("TZ", "America/Los_Angeles");
      renderWithQuery(
        <ContentDetailsModal
          content={released("2024-01-01")}
          isOpen={true}
          onClose={() => {}}
        />,
      );

      expect(screen.getByText("2024")).toBeInTheDocument();
      expect(
        screen.getByText(
          new Date("2024-01-01").toLocaleDateString(undefined, {
            timeZone: "UTC",
          }),
        ),
      ).toBeInTheDocument();
    });

    // A cached title with no date is stored as the epoch.
    it.each(["1970-01-01T00:00:00.000Z", ""])(
      "says TBA and shows no date for %j",
      (releaseDate) => {
        renderWithQuery(
          <ContentDetailsModal
            content={released(releaseDate)}
            isOpen={true}
            onClose={() => {}}
          />,
        );

        expect(screen.getByText("TBA")).toBeInTheDocument();
        expect(screen.queryByText(/19(69|70)|Invalid/)).not.toBeInTheDocument();
      },
    );
  });

  it("updates watch status via segmented selector", async () => {
    const user = userEvent.setup();
    const tv: TMDBContent = {
      tmdbId: 3,
      contentType: "tv",
      title: "Another Show",
      overview: "Overview",
      posterPath: null,
      backdropPath: null,
      releaseDate: "2023-01-01",
      voteAverage: 8.1,
      voteCount: 100,
      genreIds: [],
      popularity: 0,
      adult: null,
      watchStatus: "planning",
      statusUpdatedAt: null,
    };
    const onChanged = vi.fn();

    renderWithQuery(
      <ContentDetailsModal
        content={tv}
        isOpen={true}
        onClose={() => {}}
        onShowStatusChanged={onChanged}
      />,
    );

    const completed = await screen.findByRole("radio", { name: /completed/i });
    await user.click(completed);
    await waitFor(() => expect(onChanged).toHaveBeenCalledWith("completed"));
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/status/content",
      expect.objectContaining({ method: "POST" }),
    );
  });

  it("follows its prop, but not back over a status picked in it", async () => {
    const client = setupQueryClient();
    const modal = (watchStatus: TMDBContent["watchStatus"]) => (
      <QueryClientProvider client={client}>
        <ContentDetailsModal
          content={{
            tmdbId: 8,
            contentType: "tv",
            title: "Status Show",
            overview: "Overview",
            posterPath: null,
            backdropPath: null,
            releaseDate: "2023-01-01",
            voteAverage: 8.1,
            voteCount: 100,
            genreIds: [],
            popularity: 0,
            adult: null,
            watchStatus,
            statusUpdatedAt: null,
          }}
          isOpen={true}
          onClose={() => {}}
        />
      </QueryClientProvider>
    );
    const option = (name: string) => screen.findByRole("radio", { name: new RegExp(`^${name} status`) });

    const { rerender } = render(modal("planning"));
    rerender(modal("watching"));
    expect(await option("Watching")).toBeChecked();

    await userEvent.click(await option("Paused"));
    await waitFor(async () => expect(await option("Paused")).toBeChecked());
    rerender(modal("watching"));
    expect(await option("Paused")).toBeChecked();
  });

  it("is a dialog named by the title, closed by Escape or the Close button", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    const movie: TMDBContent = {
      tmdbId: 6,
      contentType: "movie",
      title: "Dialog Movie",
      overview: "Overview",
      posterPath: null,
      backdropPath: null,
      releaseDate: "2023-01-01",
      voteAverage: 8.1,
      voteCount: 100,
      genreIds: [],
      popularity: 0,
      adult: false,
      watchStatus: "planning",
      statusUpdatedAt: null,
    };
    renderWithQuery(
      <ContentDetailsModal content={movie} isOpen={true} onClose={onClose} />,
    );

    expect(
      await screen.findByRole("dialog", { name: "Dialog Movie" }),
    ).toBeInTheDocument();
    await user.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledTimes(1);
    await user.click(screen.getByRole("button", { name: "Close" }));
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it("closes when the backdrop is clicked", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    const movie: TMDBContent = {
      tmdbId: 7,
      contentType: "movie",
      title: "Backdrop Movie",
      overview: "Overview",
      posterPath: null,
      backdropPath: null,
      releaseDate: "2023-01-01",
      voteAverage: 8.1,
      voteCount: 100,
      genreIds: [],
      popularity: 0,
      adult: false,
      watchStatus: "planning",
      statusUpdatedAt: null,
    };
    renderWithQuery(
      <ContentDetailsModal content={movie} isOpen={true} onClose={onClose} />,
    );

    const dialog = await screen.findByRole("dialog", { name: "Backdrop Movie" });
    const overlay = dialog.closest("[data-details-panel]")!.parentElement!;
    await user.click(overlay);
    expect(onClose).toHaveBeenCalled();
  });

  it("marks the next episode watched from the modal for TV", async () => {
    const user = userEvent.setup();
    const tv: TMDBContent = {
      tmdbId: 4,
      contentType: "tv",
      title: "Next Show",
      overview: "Overview",
      posterPath: null,
      backdropPath: null,
      releaseDate: "2023-01-01",
      voteAverage: 8.1,
      voteCount: 100,
      genreIds: [],
      popularity: 0,
      adult: null,
      watchStatus: "planning",
      statusUpdatedAt: null,
    };
    const onChanged = vi.fn();
    renderWithQuery(
      <ContentDetailsModal
        content={tv}
        isOpen={true}
        onClose={() => {}}
        onShowStatusChanged={onChanged}
      />,
    );

    await user.click(await screen.findByRole("button", { name: "Mark Next" }));

    expect(await screen.findByText("S2E3 watched")).toBeInTheDocument();
    expect(onChanged).toHaveBeenCalledWith("watching");
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/status/episodes/next",
      expect.objectContaining({ method: "POST" }),
    );
  });

  it("keeps the Mark Next live region mounted and shows a failure in it", async () => {
    const user = userEvent.setup();
    const original = fetchMock.getMockImplementation()!;
    fetchMock.mockImplementation(async (input, init) => {
      if (String(input).startsWith("/api/status/episodes/next")) {
        return {
          ok: false,
          status: 400,
          json: async () => ({
            error: "No next episode available. You're all caught up!",
            code: "noNextEpisode",
          }),
        } as Response;
      }
      return original(input, init);
    });
    const tv: TMDBContent = {
      tmdbId: 6,
      contentType: "tv",
      title: "Caught Up Show",
      overview: "Overview",
      posterPath: null,
      backdropPath: null,
      releaseDate: "2023-01-01",
      voteAverage: 8.1,
      voteCount: 100,
      genreIds: [],
      popularity: 0,
      adult: null,
      watchStatus: "watching",
      statusUpdatedAt: null,
    };
    renderWithQuery(
      <ContentDetailsModal content={tv} isOpen={true} onClose={() => {}} />,
    );

    const status = await screen.findByRole("status");
    expect(status).toHaveTextContent("");

    await user.click(await screen.findByRole("button", { name: "Mark Next" }));

    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent(
        "No next episode available. You're all caught up!",
      ),
    );
    expect(screen.getByRole("status")).toBe(status);
  });

  it("does not offer Mark Next for movies", async () => {
    const movie: TMDBContent = {
      tmdbId: 5,
      contentType: "movie",
      title: "A Movie",
      overview: "Overview",
      posterPath: null,
      backdropPath: null,
      releaseDate: "2023-01-01",
      voteAverage: 8.1,
      voteCount: 100,
      genreIds: [],
      popularity: 0,
      adult: false,
      watchStatus: "planning",
      statusUpdatedAt: null,
    };
    renderWithQuery(
      <ContentDetailsModal content={movie} isOpen={true} onClose={() => {}} />,
    );

    await screen.findByRole("tab", { name: /Overview/i });
    expect(screen.queryByRole("button", { name: "Mark Next" })).toBeNull();
  });
});
