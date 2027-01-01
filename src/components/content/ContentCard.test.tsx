import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Star } from "lucide-react";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import type { Mock } from "vitest";
import { afterEach,beforeEach, describe, expect, it, vi } from "vitest";

import type { TMDBContent } from "@/lib/content-status/types";

import { ContentCard } from "./ContentCard";

// Mock next/image to a simple img for jsdom
vi.mock("next/image", () => ({
  default: (props: any) => {
    const { src, alt, ...rest } = props;
    return <img src={typeof src === "string" ? src : ""} alt={alt} {...rest} />;
  },
}));

// Mock useStreamingPreferences for nested modal usage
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
  return new QueryClient({ defaultOptions: { queries: { retry: false } } });
}

function renderWithQuery(ui: React.ReactElement, client?: QueryClient) {
  const queryClient = client ?? setupQueryClient();
  return render(
    <QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>,
  );
}

function longPress(el: HTMLElement, pointerType = "touch") {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  const init = { pointerType, pointerId: 1, button: 0, width: 1, height: 1 };
  fireEvent.pointerDown(el, init);
  act(() => {
    vi.advanceTimersByTime(600);
  });
  fireEvent.pointerUp(el, init);
  fireEvent.click(el, { detail: 1 });
  vi.useRealTimers();
}

it("hydrates after other cards have mounted", async () => {
  const card = (tmdbId: number) => (
    <QueryClientProvider client={setupQueryClient()}>
      <ContentCard
        content={{ tmdbId, contentType: "tv", title: "A", releaseDate: "", voteAverage: 0, voteCount: 0 } as TMDBContent}
      />
    </QueryClientProvider>
  );
  const container = document.body.appendChild(document.createElement("div"));
  container.innerHTML = renderToString(card(2));
  render(card(1));
  const reported = vi.spyOn(console, "error").mockImplementation(() => {});

  const root = await act(async () =>
    hydrateRoot(container, card(2)),
  );

  expect(container.querySelector("[data-morph=card]")).toHaveAttribute(
    "aria-describedby",
  );
  expect(reported).not.toHaveBeenCalled();
  reported.mockRestore();
  act(() => root.unmount());
  container.remove();
});

describe("ContentCard", () => {
  let fetchMock: Mock<typeof fetch>;

  beforeEach(() => {
    fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = (init?.method || "GET").toUpperCase();
      if (url.startsWith("/api/status/content") && method === "POST") {
        return { ok: true, json: async () => ({}) } as Response;
      }
      if (url.startsWith("/api/status/episodes/next") && method === "POST") {
        return {
          ok: true,
          json: async () => ({
            newStatus: "watching",
            episodeDetails: {
              seasonNumber: 1,
              episodeNumber: 1,
              name: "Pilot",
            },
          }),
        } as Response;
      }
      if (url.startsWith("/api/tmdb/details")) {
        // minimal details to satisfy modal
        return {
          ok: true,
          json: async () => ({ runtime: 120, genres: [] }),
        } as Response;
      }
      if (url.startsWith("/api/watch/content")) {
        return {
          ok: true,
          json: async () => ({ providers: null }),
        } as Response;
      }
      return { ok: true, json: async () => ({}) } as Response;
    }) as any;
    vi.spyOn(global, "fetch").mockImplementation(fetchMock);
    // A closing dialog goes back a moment later, which would move the next test.
    vi.spyOn(window.history, "back").mockImplementation(() => undefined);
  });

  afterEach(async () => {
    cleanup();
    await Promise.resolve(); // An open dialog goes back now, while that is mocked.
    vi.restoreAllMocks();
  });

  it("renders movie card with title, badges, and rating", () => {
    const movie: TMDBContent = {
      tmdbId: 1,
      contentType: "movie",
      title: "Test Movie",
      overview: "A great movie",
      posterPath: "/poster.jpg",
      backdropPath: null,
      releaseDate: "2024-01-01",
      voteAverage: 8.3,
      voteCount: 1200,
      genreIds: [],
      popularity: 0,
      adult: false,
      watchStatus: "planning",
      statusUpdatedAt: null,
    };

    renderWithQuery(<ContentCard content={movie} />);
    expect(screen.getByText(/Test Movie/i)).toBeInTheDocument();
    expect(screen.getByText("Movie · 2024")).toBeInTheDocument();
    expect(screen.getByText("83%")).toBeInTheDocument();
    expect(screen.getByText("Planning")).toBeInTheDocument();
  });

  const unreleased: TMDBContent = {
    tmdbId: 5,
    contentType: "movie",
    title: "Someday",
    overview: "",
    posterPath: null,
    backdropPath: null,
    releaseDate: new Date(0).toISOString(),
    voteAverage: 0,
    voteCount: 0,
    genreIds: [],
    popularity: 0,
    adult: false,
    watchStatus: "planning",
    statusUpdatedAt: null,
  };

  it("shows no rating and no year for an undated, unrated title", () => {
    renderWithQuery(<ContentCard content={unreleased} />);

    expect(screen.getByText("Movie · TBA")).toBeInTheDocument();
    expect(screen.queryByText("N/A")).not.toBeInTheDocument();
  });

  it("neither shows nor changes a status when read-only", () => {
    renderWithQuery(<ContentCard content={unreleased} readOnly />);
    const card = screen.getByRole("button", { name: "Someday, movie" });

    expect(screen.queryByText("Planning")).not.toBeInTheDocument();
    expect(card).not.toHaveAccessibleDescription();

    longPress(card);

    expect(fetchMock).not.toHaveBeenCalledWith(
      expect.stringContaining("/api/status"),
      expect.anything(),
    );
  });

  it("opens details that need no account when read-only", async () => {
    renderWithQuery(<ContentCard content={unreleased} readOnly />);
    await userEvent.click(screen.getByRole("button", { name: "Someday, movie" }));

    expect(await screen.findByRole("dialog")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Track this" })).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("ignores the address unless asked to read it", async () => {
    const search = `?open=movie-${unreleased.tmdbId}`;
    window.history.replaceState(null, "", `/lists/l1${search}`);
    renderWithQuery(<ContentCard content={unreleased} />);
    await new Promise((resolve) => setTimeout(resolve, 10));

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(window.location.search).toBe(search);
  });

  it("opens the title named in the address, and drops only `open` from it", async () => {
    const { tmdbId } = unreleased;
    const other = { ...unreleased, contentType: "tv" as const, title: "Other" };
    window.history.replaceState(
      null,
      "",
      `/lists/l1?open=movie-${tmdbId}&sortOrder=x`,
    );
    renderWithQuery(
      <>
        <ContentCard content={other} openFromUrl />
        <ContentCard content={unreleased} openFromUrl />
      </>,
    );

    expect(
      await screen.findByRole("dialog", { name: "Someday" }),
    ).toBeInTheDocument();
    expect(window.location.search).toBe("?sortOrder=x");
  });

  it("asks for the same poster file in the card and its dialog", async () => {
    const movie: TMDBContent = {
      tmdbId: 78,
      contentType: "movie",
      title: "One Poster",
      overview: "Overview",
      posterPath: "/one.jpg",
      backdropPath: null,
      releaseDate: "2024-01-01",
      voteAverage: 7,
      voteCount: 10,
      genreIds: [],
      popularity: 0,
      adult: false,
      watchStatus: null,
      statusUpdatedAt: null,
    };
    renderWithQuery(<ContentCard content={movie} />);
    await userEvent.click(screen.getByRole("button", { name: /One Poster/ }));
    await screen.findByRole("dialog");

    const posters = [
      ...document.querySelectorAll<HTMLImageElement>("img[alt='One Poster']"),
    ];
    expect(posters).toHaveLength(2);
    // next/image builds the request from exactly these.
    const request = (img: HTMLImageElement) =>
      ["src", "width", "height", "sizes"].map((name) => img.getAttribute(name));
    const [card, dialog] = posters.map(request);
    expect(dialog).toEqual(card);
  });

  it("keeps the poster slot loading until the image arrives", () => {
    const movie: TMDBContent = {
      tmdbId: 77,
      contentType: "movie",
      title: "Slow Poster",
      overview: "Overview",
      posterPath: "/slow.jpg",
      backdropPath: null,
      releaseDate: "2024-01-01",
      voteAverage: 7,
      voteCount: 10,
      genreIds: [],
      popularity: 0,
      adult: false,
      watchStatus: null,
      statusUpdatedAt: null,
    };
    const { container } = renderWithQuery(<ContentCard content={movie} />);
    const slot = container.querySelector("[data-morph=poster]")!;
    expect(slot).toHaveClass("animate-pulse", "overflow-hidden", "rounded-xl");

    fireEvent.load(screen.getByAltText("Slow Poster"));

    expect(slot).not.toHaveClass("animate-pulse");
  });

  it("single click calls onContentClick when provided", async () => {
    const user = userEvent.setup();
    const movie: TMDBContent = {
      tmdbId: 11,
      contentType: "movie",
      title: "Clickable Movie",
      overview: "Overview",
      posterPath: null,
      backdropPath: null,
      releaseDate: "2024-01-01",
      voteAverage: 6.5,
      voteCount: 100,
      genreIds: [],
      popularity: 0,
      adult: false,
      watchStatus: "planning",
      statusUpdatedAt: null,
    };
    const onClick = vi.fn();
    renderWithQuery(<ContentCard content={movie} onContentClick={onClick} />);
    await user.click(screen.getByText(/Clickable Movie/i));
    await waitFor(() => expect(onClick).toHaveBeenCalledWith(movie));
  });

  it("single click opens details modal when no onContentClick", async () => {
    const user = userEvent.setup();
    const tv: TMDBContent = {
      tmdbId: 22,
      contentType: "tv",
      title: "Show",
      overview: "Overview",
      posterPath: null,
      backdropPath: null,
      releaseDate: "2023-01-01",
      voteAverage: 7.1,
      voteCount: 200,
      genreIds: [],
      popularity: 0,
      adult: null,
      watchStatus: "watching",
      statusUpdatedAt: null,
    };
    renderWithQuery(<ContentCard content={tv} />);
    await user.click(screen.getByRole("heading", { name: /Show/i }));
    // Modal shows Overview tab heading
    expect(
      await screen.findByRole("tab", { name: /Overview/i }),
    ).toBeInTheDocument();
  });

  // UI-03: the only way into the details modal was a mouse click on the card.
  it("opens the details modal from the keyboard", async () => {
    const user = userEvent.setup();
    const tv: TMDBContent = {
      tmdbId: 44,
      contentType: "tv",
      title: "Keyboard Show",
      overview: "Overview",
      posterPath: null,
      backdropPath: null,
      releaseDate: "2023-01-01",
      voteAverage: 7.1,
      voteCount: 200,
      genreIds: [],
      popularity: 0,
      adult: null,
      watchStatus: "watching",
      statusUpdatedAt: null,
    };
    renderWithQuery(<ContentCard content={tv} />);

    const card = screen.getByRole("button", {
      name: /Keyboard Show, TV show/i,
    });
    card.focus();
    await user.keyboard("{Enter}");

    expect(
      await screen.findByRole("tab", { name: /Overview/i }),
    ).toBeInTheDocument();
  });

  // UI-16: the two timers that dismiss the quick-complete overlay were created
  // with a bare setTimeout, unlike the click-detection one, so they survived
  // unmount and fired setState on a component that was gone.
  it("clears the quick-complete dismissal timer on unmount", async () => {
    const setTimeoutSpy = vi.spyOn(global, "setTimeout");
    const clearTimeoutSpy = vi.spyOn(global, "clearTimeout");

    const movie: TMDBContent = {
      tmdbId: 55,
      contentType: "movie",
      title: "Timer Movie",
      overview: "Overview",
      posterPath: null,
      backdropPath: null,
      releaseDate: "2024-01-01",
      voteAverage: 7.0,
      voteCount: 300,
      genreIds: [],
      popularity: 0,
      adult: false,
      watchStatus: "planning",
      statusUpdatedAt: null,
    };

    const { unmount } = renderWithQuery(<ContentCard content={movie} />);
    longPress(screen.getByRole("button", { name: /Timer Movie, movie/i }));
    await screen.findByText(/Movie marked as watched!/i);

    // The 2s delay identifies the overlay dismissal timer among everything else
    // the render scheduled.
    const scheduledIndex = setTimeoutSpy.mock.calls.findIndex(
      ([, delay]) => delay === 2000,
    );
    expect(scheduledIndex).toBeGreaterThanOrEqual(0);
    const handle = setTimeoutSpy.mock.results[scheduledIndex]!.value;

    unmount();

    expect(clearTimeoutSpy.mock.calls.map(([id]) => id)).toContain(handle);
  });

  it("long-press quick-completes without opening the modal", async () => {
    const movie: TMDBContent = {
      tmdbId: 33,
      contentType: "movie",
      title: "Complete Movie",
      overview: "Overview",
      posterPath: null,
      backdropPath: null,
      releaseDate: "2024-01-01",
      voteAverage: 7.0,
      voteCount: 300,
      genreIds: [],
      popularity: 0,
      adult: false,
      watchStatus: "planning",
      statusUpdatedAt: null,
    };
    renderWithQuery(<ContentCard content={movie} />);

    longPress(screen.getByRole("button", { name: /Complete Movie, movie/i }));

    expect(
      await screen.findByText(/Movie marked as watched!/i),
    ).toBeInTheDocument();
    expect(screen.getByText(/Completed/i)).toBeInTheDocument();
    expect(screen.queryByRole("tab", { name: /Overview/i })).toBeNull();
    await waitFor(
      () => expect(screen.queryByText(/Movie marked as watched!/i)).toBeNull(),
      { timeout: 3500 },
    );
  });

  it("opens the modal instead of quick-completing on a long mouse press", async () => {
    const movie: TMDBContent = {
      tmdbId: 34,
      contentType: "movie",
      title: "Held Movie",
      overview: "Overview",
      posterPath: null,
      backdropPath: null,
      releaseDate: "2024-01-01",
      voteAverage: 7.0,
      voteCount: 300,
      genreIds: [],
      popularity: 0,
      adult: false,
      watchStatus: "planning",
      statusUpdatedAt: null,
    };
    renderWithQuery(<ContentCard content={movie} />);

    longPress(screen.getByRole("button", { name: /Held Movie, movie/i }), "mouse");

    await act(async () => {});
    expect(
      fetchMock.mock.calls.some(([url]) => String(url).startsWith("/api/status")),
    ).toBe(false);
    expect(screen.queryByText(/Movie marked as watched!/i)).toBeNull();
    expect(screen.getByRole("tab", { name: /Overview/i })).toBeInTheDocument();
  });

  it("opens the modal on a mouse click", async () => {
    const user = userEvent.setup();
    const movie: TMDBContent = {
      tmdbId: 35,
      contentType: "movie",
      title: "Clicked Movie",
      overview: "Overview",
      posterPath: null,
      backdropPath: null,
      releaseDate: "2024-01-01",
      voteAverage: 7.0,
      voteCount: 300,
      genreIds: [],
      popularity: 0,
      adult: false,
      watchStatus: "planning",
      statusUpdatedAt: null,
    };
    renderWithQuery(<ContentCard content={movie} />);

    await user.pointer({
      keys: "[MouseLeft]",
      target: screen.getByRole("button", { name: /Clicked Movie, movie/i }),
    });

    expect(await screen.findByRole("tab", { name: /Overview/i })).toBeInTheDocument();
  });

  it("opens the modal on tap without waiting for a second tap", async () => {
    const setTimeoutSpy = vi.spyOn(global, "setTimeout");
    const user = userEvent.setup();
    const tv: TMDBContent = {
      tmdbId: 66,
      contentType: "tv",
      title: "Instant Show",
      overview: "Overview",
      posterPath: null,
      backdropPath: null,
      releaseDate: "2023-01-01",
      voteAverage: 7.1,
      voteCount: 200,
      genreIds: [],
      popularity: 0,
      adult: null,
      watchStatus: "watching",
      statusUpdatedAt: null,
    };
    renderWithQuery(<ContentCard content={tv} />);

    await user.click(screen.getByRole("button", { name: /Instant Show, TV show/i }));

    expect(screen.getByRole("tab", { name: /Overview/i })).toBeInTheDocument();
    expect(setTimeoutSpy.mock.calls.some(([, delay]) => delay === 300)).toBe(false);
  });

  describe("the status", () => {
    const planned = {
      ...unreleased,
      contentType: "tv",
      title: "Silo",
      watchStatus: "planning",
    } as const;
    const tick = { label: "Mark watched", done: false };
    const card = (watchStatus: TMDBContent["watchStatus"]) => (
      <ContentCard content={{ ...planned, watchStatus }} tick={tick} />
    );
    const open = () =>
      userEvent.click(screen.getByRole("button", { name: /^Silo/ }));
    const option = (name: string) => screen.findByRole("radio", { name: new RegExp(`^${name} status`) });
    /** Renders the card, and gives it new data when called. */
    function renderCard() {
      const client = setupQueryClient();
      const wrap = (ui: React.ReactElement) => (
        <QueryClientProvider client={client}>{ui}</QueryClientProvider>
      );
      const { container, rerender } = render(wrap(card("planning")));
      return {
        container,
        update: (status: TMDBContent["watchStatus"]) =>
          rerender(wrap(card(status))),
      };
    }

    it("is the new one in the dialog after a tick", async () => {
      renderCard();
      await userEvent.click(screen.getByRole("button", { name: tick.label }));
      await screen.findByText("S1E1: Pilot marked as watched!");
      await open();
      expect(await option("Watching")).toBeChecked();
    });

    it("follows new data, on the badge and in the open dialog", async () => {
      const { container, update } = renderCard();
      expect(container).toHaveTextContent("Planning");
      await open();
      expect(await option("Planning")).toBeChecked();

      update("completed");
      expect(await option("Completed")).toBeChecked();
      expect(container).toHaveTextContent("Completed");
      expect(container).not.toHaveTextContent("Planning");
    });

    it("keeps one picked in the dialog when rendered with the old data", async () => {
      const { container, update } = renderCard();
      await open();
      await userEvent.click(await option("Paused"));
      await waitFor(() => expect(container).toHaveTextContent("Paused"));

      update("planning");
      expect(await option("Paused")).toBeChecked();
      expect(container).toHaveTextContent("Paused");
    });
  });

  describe("with a strip and a tick", () => {
    const show = { ...unreleased, contentType: "tv", title: "Silo" } as const;
    const strip = { tone: "red", icon: Star, text: "Today · S3E6" } as const;
    const tick = { label: "Mark S3E6 of Silo watched", done: false };

    it("reads the strip out with the title", () => {
      renderWithQuery(<ContentCard content={show} strip={strip} />);
      expect(screen.getByText("Today · S3E6")).toBeInTheDocument();
      expect(
        screen.getByRole("button", { name: "Silo, TV show, Today · S3E6" }),
      ).toBeInTheDocument();
    });

    it("marks the next episode watched, then reports it when the message goes", async () => {
      const onQuickCompleted = vi.fn();
      renderWithQuery(
        <ContentCard
          content={show}
          tick={tick}
          onQuickCompleted={onQuickCompleted}
        />,
      );
      const card = screen.getByRole("button", { name: /^Silo/ });
      const button = screen.getByRole("button", { name: tick.label });
      expect(card).not.toContainElement(button);

      button.focus();
      await userEvent.keyboard("{Enter}");

      expect(
        await screen.findByText("S1E1: Pilot marked as watched!"),
      ).toBeInTheDocument();
      expect(card).toHaveFocus();
      expect(onQuickCompleted).not.toHaveBeenCalled();
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      await waitFor(() => expect(onQuickCompleted).toHaveBeenCalledTimes(1), {
        timeout: 3500,
      });
    });

    it("shows why a tick failed and offers it again", async () => {
      fetchMock.mockResolvedValue({
        ok: false,
        status: 400,
        json: async () => ({ error: "Not aired yet", code: "notAired" }),
      } as Response);
      const onQuickCompleted = vi.fn();
      renderWithQuery(
        <ContentCard
          content={show}
          tick={tick}
          onQuickCompleted={onQuickCompleted}
        />,
      );
      const button = screen.getByRole("button", { name: tick.label });
      await userEvent.click(button);

      expect(await screen.findByText("Not aired yet")).toBeInTheDocument();
      await waitFor(() => expect(button).toBeEnabled(), { timeout: 4500 });
      expect(onQuickCompleted).not.toHaveBeenCalled();
    });

    /** What was sent to mark an episode watched. */
    const sent = () =>
      fetchMock.mock.calls
        .filter(([url]) => url === "/api/status/episodes/next")
        .map(([, init]) => JSON.parse(String(init?.body)));

    it.each([
      ["the tick", () => fireEvent.click(screen.getByLabelText(tick.label))],
      ["a long press", () => longPress(screen.getByLabelText(/^Silo/))],
    ])("sends the episode it names from %s", async (_, mark) => {
      const episode = { season: 3, episode: 6 };
      renderWithQuery(
        <ContentCard content={show} tick={{ ...tick, episode }} />,
      );
      mark();
      await screen.findByText("S1E1: Pilot marked as watched!");
      expect(sent()).toEqual([
        {
          tmdbId: show.tmdbId,
          expected: { seasonNumber: 3, episodeNumber: 6 },
        },
      ]);
    });

    it("sends no episode when it names none", async () => {
      renderWithQuery(<ContentCard content={show} tick={tick} />);
      await tickOff();
      expect(sent()).toEqual([{ tmdbId: show.tmdbId }]);
    });

    it("reports a failure once its message has gone", async () => {
      fetchMock.mockResolvedValue(failed);
      const onQuickCompleteFailed = vi.fn();
      const onQuickCompleted = vi.fn();
      renderWithQuery(
        <ContentCard
          content={show}
          tick={tick}
          onQuickCompleted={onQuickCompleted}
          onQuickCompleteFailed={onQuickCompleteFailed}
        />,
      );
      await userEvent.click(screen.getByRole("button", { name: tick.label }));
      await screen.findByText("Not aired yet");
      expect(onQuickCompleteFailed).not.toHaveBeenCalled();

      await waitFor(
        () => expect(onQuickCompleteFailed).toHaveBeenCalledTimes(1),
        { timeout: 4500 },
      );
      expect(screen.queryByText("Not aired yet")).not.toBeInTheDocument();
      expect(onQuickCompleted).not.toHaveBeenCalled();
    });

    const failed = {
      ok: false,
      status: 400,
      json: async () => ({ error: "Not aired yet", code: "notAired" }),
    } as Response;

    /** Ticks from the button and waits for the message. */
    const tickOff = async () => {
      await userEvent.click(screen.getByRole("button", { name: tick.label }));
      await screen.findByText("S1E1: Pilot marked as watched!");
    };

    it("reports a success once when a long press then fails", async () => {
      const onQuickCompleted = vi.fn();
      const onQuickCompleteFailed = vi.fn();
      renderWithQuery(
        <ContentCard
          content={show}
          tick={tick}
          onQuickCompleted={onQuickCompleted}
          onQuickCompleteFailed={onQuickCompleteFailed}
        />,
      );
      await tickOff();
      fetchMock.mockResolvedValueOnce(failed);
      longPress(screen.getByRole("button", { name: /^Silo/ }));
      expect(await screen.findByText("Not aired yet")).toBeInTheDocument();

      await waitFor(
        () =>
          expect(
            screen.getByRole("button", { name: tick.label }),
          ).toBeEnabled(),
        { timeout: 4500 },
      );
      expect(onQuickCompleted).toHaveBeenCalledTimes(1);
      expect(onQuickCompleteFailed).not.toHaveBeenCalled();
    }, 10_000);

    it("waits for a later long press before reporting", async () => {
      const onQuickCompleted = vi.fn();
      renderWithQuery(
        <ContentCard
          content={show}
          tick={tick}
          onQuickCompleted={onQuickCompleted}
        />,
      );
      await tickOff();
      let answer!: (response: Response) => void;
      fetchMock.mockReturnValueOnce(
        new Promise<Response>((resolve) => (answer = resolve)),
      );
      longPress(screen.getByRole("button", { name: /^Silo/ }));

      // Longer than the success's message would have stayed.
      await act(() => new Promise((resolve) => setTimeout(resolve, 2500)));
      expect(onQuickCompleted).not.toHaveBeenCalled();

      await act(async () => answer(failed));
      await waitFor(() => expect(onQuickCompleted).toHaveBeenCalledTimes(1), {
        timeout: 4500,
      });
    }, 10_000);

    it("reports a success to the latest callback if unmounted first", async () => {
      const client = setupQueryClient();
      const stale = vi.fn();
      const latest = vi.fn();
      const card = (onQuickCompleted: () => void) => (
        <QueryClientProvider client={client}>
          <ContentCard
            content={show}
            tick={tick}
            onQuickCompleted={onQuickCompleted}
          />
        </QueryClientProvider>
      );
      const { rerender, unmount } = render(card(stale));
      await tickOff();
      rerender(card(latest));
      unmount();

      expect(latest).toHaveBeenCalledTimes(1);
      expect(stale).not.toHaveBeenCalled();
    });

    it("does not report a success again when unmounted", async () => {
      const onQuickCompleted = vi.fn();
      const { unmount } = renderWithQuery(
        <ContentCard
          content={show}
          tick={tick}
          onQuickCompleted={onQuickCompleted}
        />,
      );
      await tickOff();
      await waitFor(() => expect(onQuickCompleted).toHaveBeenCalledTimes(1), {
        timeout: 3500,
      });
      unmount();

      expect(onQuickCompleted).toHaveBeenCalledTimes(1);
    });

    it("has no button once watched", () => {
      const { container } = renderWithQuery(
        <ContentCard content={show} tick={{ ...tick, done: true }} />,
      );
      expect(screen.getAllByRole("button")).toHaveLength(1);
      // The mark lies over the card, so clicks have to pass through it.
      expect(
        container.querySelector(".lucide-check")!.parentElement,
      ).toHaveClass("pointer-events-none");
    });

    it("says when its dialog has closed", async () => {
      const onDetailsClosed = vi.fn();
      renderWithQuery(
        <ContentCard content={show} onDetailsClosed={onDetailsClosed} />,
      );
      await userEvent.click(screen.getByRole("button", { name: /^Silo/ }));
      await userEvent.click(
        await screen.findByRole("button", { name: /close/i }),
      );
      expect(onDetailsClosed).toHaveBeenCalledTimes(1);
    });

    it("says it is busy while its dialog is open", async () => {
      const onBusyChange = vi.fn();
      renderWithQuery(
        <ContentCard content={show} onBusyChange={onBusyChange} />,
      );
      expect(onBusyChange).not.toHaveBeenCalled();
      await userEvent.click(screen.getByRole("button", { name: /^Silo/ }));
      await waitFor(() => expect(onBusyChange.mock.calls).toEqual([[true]]));
      await userEvent.click(
        await screen.findByRole("button", { name: /close/i }),
      );
      await waitFor(() =>
        expect(onBusyChange.mock.calls).toEqual([[true], [false]]),
      );
    });

    it("is busy from a tick until its message has gone", async () => {
      const onBusyChange = vi.fn();
      renderWithQuery(
        <ContentCard content={show} tick={tick} onBusyChange={onBusyChange} />,
      );
      await tickOff();
      await screen.findByText(/marked as watched/);
      expect(onBusyChange.mock.calls).toEqual([[true]]);
      await waitFor(
        () => expect(onBusyChange.mock.calls).toEqual([[true], [false]]),
        { timeout: 3500 },
      );
    });

    it("says it is free if unmounted while busy", async () => {
      const onBusyChange = vi.fn();
      const { unmount } = renderWithQuery(
        <ContentCard content={show} tick={tick} onBusyChange={onBusyChange} />,
      );
      await tickOff();
      unmount();
      expect(onBusyChange.mock.calls).toEqual([[true], [false]]);
    });
  });
});
