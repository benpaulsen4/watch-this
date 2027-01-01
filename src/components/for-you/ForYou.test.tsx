import {
  focusManager,
  onlineManager,
  QueryClient,
  QueryClientProvider,
} from "@tanstack/react-query";
import { act, render, screen, waitFor } from "@testing-library/react";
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
    vi.stubGlobal("fetch", (url: string, init?: RequestInit) => {
      if (url === "/api/for-you") return getForYou();
      if (url === "/api/for-you/recommendations") return calculate();
      if (url === "/api/status/episodes/next") 
        return markNext(JSON.parse(String(init?.body)));
      throw new Error(`Unexpected request: ${url}`);
    });
  });
  afterEach(() => {
    vi.useRealTimers();
    focusManager.setFocused(undefined);
    onlineManager.setOnline(true);
    vi.unstubAllGlobals();
    vi.resetAllMocks();
  });

  function renderForYou(...answers: Partial<ForYouResponse>[]) {
    for (const answer of answers)
      getForYou.mockResolvedValueOnce(json(response(answer)));
    const client = new QueryClient({
      defaultOptions: { queries: { retry: 0 } },
    });
    const view = render(
      <QueryClientProvider client={client}>
        <ForYou />
      </QueryClientProvider>,
    );
    return { ...view, client };
  }
  /** Fake timers, and a user who can act while they run. */
  function fakeTime() {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    return userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  }
  const later = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
  /** Comes back to the app after long enough away to reload. */
  async function resume(away = 61_000) {
    await later(away);
    await act(async () => {
      focusManager.setFocused(false);
      focusManager.setFocused(true);
    });
  }
  async function reconnect() {
    await act(async () => {
      onlineManager.setOnline(false);
      onlineManager.setOnline(true);
    });
  }
  /** An answer that arrives when the test says. */
  function held() {
    let send = (_: unknown) => {};
    const answer = new Promise((resolve) => (send = resolve));
    return { answer, send: (body: unknown) => act(async () => send(json(body))) };
  }
  const tickOf = (title: string) =>
    screen.getByRole("button", { name: `Mark S3E6 of ${title} watched` });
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

  it("moves ticked shows together, once no card is in use", async () => {
    const user = fakeTime();
    renderForYou({
      items: [
        today(1, "Bluey"),
        today(2, "Silo"),
        today(3, "Taskmaster"),
        suggestion(4, "Dark"),
      ],
    });
    await screen.findByText("Silo");
    await user.click(tickOf("Silo"));
    await later(1000);
    await user.click(tickOf("Bluey"));

    await later(1500);
    expect(cards()).toEqual([
      "Bluey, TV show, Today · S3E6",
      "Silo, TV show, Watched",
      "Taskmaster, TV show, Today · S3E6",
      "Dark, TV show, Recommended",
    ]);

    await later(1000);
    expect(cards()).toEqual([
      "Taskmaster, TV show, Today · S3E6",
      "Bluey, TV show, Watched",
      "Silo, TV show, Watched",
      "Dark, TV show, Recommended",
    ]);
    expect(getForYou).toHaveBeenCalledTimes(1);
  });

  it("ticks only the episode it names, and reloads when that is not next", async () => {
    const user = fakeTime();
    markNext.mockResolvedValue({
      ok: false,
      status: 409,
      json: async () => ({
        error: "That's no longer the next episode",
        code: "differentEpisode",
      }),
    });
    renderForYou(
      { items: [today(1, "Silo"), today(2, "Bluey", { episode: null })] },
      { items: [today(1, "Silo", { episode: null, watched: true })] },
    );
    await screen.findByText("Silo");
    await user.click(tickOf("Silo"));
    await screen.findByText("That's no longer the next episode");
    expect(markNext).toHaveBeenLastCalledWith({
      tmdbId: 1,
      expected: { seasonNumber: 3, episodeNumber: 6 },
    });

    // Bluey is still in use when Silo's message goes, so the reload waits.
    await later(1500);
    await user.click(
      screen.getByRole("button", {
        name: "Mark the next episode of Bluey watched",
      }),
    );
    expect(markNext).toHaveBeenLastCalledWith({ tmdbId: 2 });
    await later(2000);
    expect(getForYou).toHaveBeenCalledTimes(1);

    await later(2000);
    await waitFor(() => expect(cards()).toEqual(["Silo, TV show, Watched"]));
    expect(getForYou).toHaveBeenCalledTimes(2);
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
    const { client } = renderForYou({
      items: [suggestion(1, "Dark")],
      recommendations: "due",
    });
    await screen.findByText("Dark");
    await waitFor(() => expect(calculate).toHaveBeenCalledTimes(1));
    expect(placeholders()).toHaveLength(0);
    await waitFor(() => expect(client.isMutating()).toBe(0));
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

  it.each([
    ["coming back to the app", () => resume()],
    ["the network returning", () => reconnect()],
  ])("keeps a card with its dialog open through %s", async (_, trigger) => {
    const user = fakeTime();
    renderForYou(
      { items: [suggestion(1, "Dark"), suggestion(2, "Andor")] },
      { items: [suggestion(2, "Andor")] },
    );
    await user.click(await screen.findByText("Dark"));
    await trigger();
    await later(0);
    expect(getForYou).toHaveBeenCalledTimes(1);

    await user.click(screen.getByText("Close dialog"));
    await waitFor(() =>
      expect(cards()).toEqual(["Andor, TV show, Recommended"]),
    );
    expect(getForYou).toHaveBeenCalledTimes(2);
  });

  it("drops a reload paused offline when a card comes into use", async () => {
    const user = fakeTime();
    renderForYou(
      { items: [suggestion(1, "Dark"), suggestion(2, "Andor")] },
      { items: [suggestion(2, "Andor")] },
    );
    await screen.findByText("Dark");
    await act(async () => onlineManager.setOnline(false));
    await resume();
    await user.click(screen.getByText("Dark"));
    await act(async () => onlineManager.setOnline(true));
    await later(0);
    expect(getForYou).toHaveBeenCalledTimes(1);

    await user.click(screen.getByText("Close dialog"));
    await waitFor(() =>
      expect(cards()).toEqual(["Andor, TV show, Recommended"]),
    );
    expect(getForYou).toHaveBeenCalledTimes(2);
  });

  it("waits for a tick's message before showing a finished calculation", async () => {
    const user = fakeTime();
    const calculation = held();
    calculate.mockReturnValue(calculation.answer);
    renderForYou(
      { items: [today(1, "Silo")], recommendations: "missing" },
      {
        items: [
          today(1, "Silo", { episode: null, watched: true }),
          suggestion(2, "Dark"),
        ],
      },
    );
    await screen.findByText("Silo");
    await user.click(tickOf("Silo"));
    await screen.findByText(/marked as watched/);
    await calculation.send({ updated: true });
    await later(0);
    expect(getForYou).toHaveBeenCalledTimes(1);

    await later(2500);
    expect(await screen.findByText("Dark")).toBeInTheDocument();
  });

  it("never lets a load from before a tick land after it", async () => {
    const user = fakeTime();
    const slow = held();
    renderForYou({ items: [today(1, "Silo")] });
    getForYou.mockReturnValueOnce(slow.answer);
    getForYou.mockResolvedValue(
      json(
        response({
          items: [today(1, "Silo", { episode: null, watched: true })],
        }),
      ),
    );
    await screen.findByText("Silo");
    await resume();
    expect(getForYou).toHaveBeenCalledTimes(2);

    await user.click(tickOf("Silo"));
    await later(2500);
    await slow.send(response({ items: [today(1, "Silo")] }));
    await later(0);
    expect(cards()).toEqual(["Silo, TV show, Watched"]);
    expect(getForYou).toHaveBeenCalledTimes(3);
  });

  it("reloads only once every card is free", async () => {
    const user = fakeTime();
    renderForYou({ items: [today(1, "Bluey"), today(2, "Silo")] });
    getForYou.mockResolvedValue(json(response({ items: [] })));
    await screen.findByText("Silo");
    await later(61_000);
    await user.click(tickOf("Bluey"));
    await later(1000);
    await user.click(tickOf("Silo"));
    await resume(0);
    await later(1500);
    expect(getForYou).toHaveBeenCalledTimes(1);

    await later(1500);
    expect(getForYou).toHaveBeenCalledTimes(2);
  });

  /** Every load says the same thing. */
  const alwaysAnswer = (answer: Partial<ForYouResponse>) =>
    getForYou.mockResolvedValue(json(response(answer)));

  it("works out a set again if still due 5 minutes on", async () => {
    fakeTime();
    alwaysAnswer({ items: [suggestion(1, "Dark")], recommendations: "due" });
    renderForYou();
    await screen.findByText("Dark");
    await resume(4 * 60_000);
    await later(0);
    expect(getForYou).toHaveBeenCalledTimes(2);
    expect(calculate).toHaveBeenCalledTimes(1);

    await resume();
    await waitFor(() => expect(calculate).toHaveBeenCalledTimes(2));
  });

  it("waits for a first set being worked out elsewhere", async () => {
    fakeTime();
    calculate.mockResolvedValue(json({ updated: false }));
    renderForYou(
      { recommendations: "missing" },
      { recommendations: "missing" },
      { recommendations: "missing" },
      { items: [suggestion(1, "Dark")] },
    );
    await later(5000);
    expect(placeholders()).toHaveLength(12);

    await later(1500);
    expect(await screen.findByText("Dark")).toBeInTheDocument();
    expect(placeholders()).toHaveLength(0);
    await later(30_000);
    expect(getForYou).toHaveBeenCalledTimes(4);
  });

  it("gives up on a first set after a minute", async () => {
    fakeTime();
    alwaysAnswer({ recommendations: "missing" });
    renderForYou();
    await later(58_000);
    expect(placeholders()).toHaveLength(12);
    expect(
      screen.queryByText("Nothing to suggest right now"),
    ).not.toBeInTheDocument();

    await later(3000);
    expect(
      screen.getByText("Nothing to suggest right now"),
    ).toBeInTheDocument();
    const loads = getForYou.mock.calls.length;
    await later(60_000);
    expect(getForYou).toHaveBeenCalledTimes(loads);
    expect(calculate).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["between loads", false],
    ["during the calculation", true],
  ])("stops waiting when the page goes away %s", async (_, early) => {
    fakeTime();
    const calculation = held();
    if (early) calculate.mockReturnValue(calculation.answer);
    alwaysAnswer({ recommendations: "missing" });
    const { client, unmount } = renderForYou();
    await later(4000);
    const reload = vi.spyOn(client, "invalidateQueries");

    unmount();
    await calculation.send({ updated: true });
    await later(60_000);
    expect(reload).not.toHaveBeenCalled();
    expect(client.isMutating()).toBe(0);
  });

  describe("when a ticked card moves into the hidden rows", () => {
    // jsdom has no layout, so it has no checkVisibility either.
    beforeEach(() => {
      Element.prototype.checkVisibility = function (this: Element) {
        return !this.getAttribute("aria-label")?.endsWith("Watched");
      };
    });
    afterEach(() => {
      delete (Element.prototype as Partial<Element>).checkVisibility;
    });

    const items = [today(1, "Bluey"), today(2, "Silo"), suggestion(3, "Dark")];
    const moved = () =>
      waitFor(() => expect(cards()[1]).toMatch(/^Bluey.*Watched/), {
        timeout: 3500,
      });

    it("hands its focus to Show All", async () => {
      renderForYou({ items });
      await screen.findByText("Silo");
      const showAll = screen.getByRole("button", { name: "Show All 3" });
      const focus = vi.spyOn(showAll, "focus");
      tickOf("Bluey").focus();
      await userEvent.keyboard("{Enter}");
      await moved();
      expect(showAll).toHaveFocus();
      // A tick by touch focuses the card too, and the page must not jump.
      expect(focus).toHaveBeenCalledExactlyOnceWith({ preventScroll: true });
    });

    it("hands focus to Show All however late the move is", async () => {
      const user = fakeTime();
      // A third show stays unwatched, so there is somewhere to move behind.
      renderForYou({ items: [...items, today(4, "Taskmaster")] });
      await screen.findByText("Silo");
      await user.click(tickOf("Bluey"));
      await later(1000);
      await user.click(tickOf("Silo"));
      // Back to the first card, which is not the last to be freed.
      const bluey = () => screen.getByRole("button", { name: /^Bluey/ });
      act(() => bluey().focus());

      await later(1500);
      expect(bluey()).toHaveFocus();
      await later(1000);
      expect(screen.getByRole("button", { name: "Show All 4" })).toHaveFocus();
    });

    it("leaves focus that has gone elsewhere", async () => {
      renderForYou({ items });
      await screen.findByText("Silo");
      await userEvent.click(tickOf("Bluey"));
      tickOf("Silo").focus();
      await moved();
      expect(tickOf("Silo")).toHaveFocus();
    });
  });

  it("keeps Try Again in place while trying", async () => {
    const retry = held();
    getForYou.mockResolvedValueOnce(json({ error: "no" }, false));
    getForYou.mockReturnValueOnce(retry.answer);
    renderForYou();
    await userEvent.click(
      await screen.findByRole("button", { name: "Try Again" }),
    );
    expect(screen.getByText("Couldn't load your picks")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Loading..." })).toBeDisabled();

    await retry.send(response({ items: [suggestion(1, "Dark")] }));
    expect(await screen.findByText("Dark")).toBeInTheDocument();
    expect(
      screen.queryByText("Couldn't load your picks"),
    ).not.toBeInTheDocument();
  });

  it("keeps what it has when a reload fails", async () => {
    fakeTime();
    renderForYou({ items: [suggestion(1, "Dark")] });
    getForYou.mockResolvedValue(json({ error: "no" }, false));
    await screen.findByText("Dark");
    await resume();
    await later(0);
    expect(getForYou).toHaveBeenCalledTimes(2);
    expect(screen.getByText("Dark")).toBeInTheDocument();
    expect(
      screen.queryByText("Couldn't load your picks"),
    ).not.toBeInTheDocument();
  });

  it.each([
    ["above the screen", -1, 1],
    ["on screen", 0, 0],
  ])(
    "after Show Less, scrolls to a heading that is %s",
    async (_, top, scrolls) => {
      const scrollIntoView = vi.fn();
      Element.prototype.scrollIntoView = scrollIntoView;
      vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue({
        top,
      } as DOMRect);
      renderForYou({
        items: [1, 2, 3, 4, 5].map((id) => suggestion(id, `Title ${id}`)),
      });
      await userEvent.click(
        await screen.findByRole("button", { name: "Show All 5" }),
      );
      await userEvent.click(screen.getByRole("button", { name: "Show Less" }));
      expect(scrollIntoView).toHaveBeenCalledTimes(scrolls);
      delete (Element.prototype as Partial<Element>).scrollIntoView;
      vi.mocked(Element.prototype.getBoundingClientRect).mockRestore();
    },
  );
});
