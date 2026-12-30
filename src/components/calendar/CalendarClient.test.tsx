import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { CalendarResponse, EpisodesEntry } from "@/lib/calendar/types";

import { CalendarClient } from "./CalendarClient";

vi.mock("@/components/content/ContentDetailsModal", () => ({
  ContentDetailsModal: ({
    content,
    isOpen,
    onClose,
    onShowStatusChanged,
  }: any) =>
    isOpen ? (
      <div role="dialog" aria-label={content.title}>
        <button onClick={() => onShowStatusChanged?.("completed")}>
          Save status
        </button>
        <button onClick={onClose}>Close dialog</button>
      </div>
    ) : null,
}));
vi.mock("@/hooks/useMonthInView", () => ({ useMonthInView: () => null }));

const TODAY = "2027-01-10";

const title = (tmdbId: number, contentType: "tv" | "movie", name: string) =>
  ({ tmdbId, contentType, title: name, posterPath: null }) as any;

const episode = (
  date: string,
  overrides: Partial<EpisodesEntry> = {},
): EpisodesEntry => ({
  kind: "episodes",
  tmdbId: 1,
  date,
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

const calendar = (
  overrides: Partial<CalendarResponse> = {},
): CalendarResponse => ({
  today: TODAY,
  from: "2026-07-01",
  country: "US",
  pending: 0,
  titles: [title(1, "tv", "Shōgun"), title(5, "movie", "Dune: Part Three")],
  entries: [
    episode("2026-11-10", { name: "November episode" }),
    episode("2026-12-29", { name: "The Return", watched: true }),
    episode("2027-01-12", { name: "Salt and Paper", tag: "seasonFinale" }),
    {
      kind: "movie",
      tmdbId: 5,
      date: "2027-02-01",
      tags: ["atHome"],
      watched: false,
    },
  ],
  undated: [],
  ...overrides,
});

const fetchMock = vi.fn();
const respond = (...responses: CalendarResponse[]) => {
  for (const body of responses)
    fetchMock.mockResolvedValueOnce({ ok: true, json: async () => body });
};

function renderCalendar() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const view = render(
    <QueryClientProvider client={client}>
      <CalendarClient />
    </QueryClientProvider>,
  );
  return {
    ...view,
    refetch: () =>
      act(() => client.refetchQueries({ queryKey: ["calendar"] })),
  };
}

const row = (day: string) => document.getElementById(`day-${day}`);
const fail = () =>
  fetchMock.mockResolvedValueOnce({
    ok: false,
    status: 500,
    json: async () => ({}),
  });

describe("CalendarClient", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
    Element.prototype.scrollIntoView = vi.fn();
    window.scrollBy = vi.fn() as any;
  });

  it("opens at today, with nothing earlier", async () => {
    respond(calendar());
    renderCalendar();
    expect(screen.getByRole("status")).toHaveAccessibleName("Loading calendar");

    expect(await screen.findByText("Nothing out today")).toBeVisible();
    expect(screen.getByText("S2E1 · Salt and Paper")).toBeVisible();
    expect(screen.getByText("Season Finale")).toBeVisible();
    expect(screen.getByText("At Home")).toBeVisible();
    expect(screen.queryByText(/The Return/)).not.toBeInTheDocument();
  });

  it("shows one earlier month at a time, skipping none that has something", async () => {
    respond(calendar());
    renderCalendar();
    const button = await screen.findByRole("button", { name: "Show Earlier" });

    await userEvent.click(button);
    expect(screen.getByText("S2E1 · The Return")).toBeVisible();
    expect(screen.getByText("Watched")).toBeVisible();
    expect(screen.queryByText(/November episode/)).not.toBeInTheDocument();

    await userEvent.click(button);
    expect(screen.getByText(/November episode/)).toBeVisible();
    expect(button).not.toBeInTheDocument();
  });

  it("filters by type", async () => {
    respond(calendar());
    renderCalendar();
    const [filter] = await screen.findAllByRole("radiogroup", { name: "Show" });

    await userEvent.click(within(filter!).getByRole("radio", { name: "Movies" }));
    expect(screen.queryByText(/Salt and Paper/)).not.toBeInTheDocument();
    expect(screen.getByText("Dune: Part Three")).toBeVisible();
  });

  it("jumps to the next day with something, revealing earlier months", async () => {
    respond(calendar());
    renderCalendar();
    await userEvent.click(
      await screen.findByRole("button", { name: "January, jump to a date" }),
    );
    const dialog = await screen.findByRole("dialog");
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Previous month" }),
    );
    await userEvent.click(
      within(dialog).getByRole("button", { name: /\b20\b.*nothing out/ }),
    );

    expect(await screen.findByText("S2E1 · The Return")).toBeInTheDocument();
    await waitFor(() =>
      expect(document.activeElement).toHaveAttribute("id", "day-2026-12-29"),
    );
    expect(Element.prototype.scrollIntoView).toHaveBeenCalledTimes(1);
  });

  it("opens a title's details and refreshes when they close", async () => {
    respond(calendar(), calendar({ entries: [] }));
    renderCalendar();
    await userEvent.click(
      await screen.findByRole("button", { name: /Salt and Paper/ }),
    );
    expect(screen.getByRole("dialog", { name: "Shōgun" })).toBeVisible();

    await userEvent.click(screen.getByText("Close dialog"));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
  });

  it("keeps asking while titles are being added, then stops", async () => {
    respond(calendar({ pending: 22 }), calendar({ pending: 0 }));
    renderCalendar();

    expect(
      await screen.findByText("Adding dates for 22 more titles…"),
    ).toBeVisible();
    await waitFor(() =>
      expect(screen.queryByText(/Adding dates/)).not.toBeInTheDocument(),
    );
    await new Promise((resolve) => setTimeout(resolve, 700));
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("lists titles with no date", async () => {
    respond(
      calendar({
        undated: [
          { tmdbId: 1, contentType: "tv", season: 3 },
          { tmdbId: 5, contentType: "movie", season: null },
        ],
      }),
    );
    renderCalendar();
    expect(
      await screen.findByRole("heading", { name: "No Date Yet" }),
    ).toBeVisible();
    expect(screen.getByText("Season 3 announced")).toBeVisible();
  });

  it("asks for a country only when it would change a movie's date", async () => {
    respond(calendar({ country: null }));
    renderCalendar();
    expect(
      await screen.findByRole("link", { name: "Set your country" }),
    ).toHaveAttribute("href", "/profile#streaming");

    const [filter] = screen.getAllByRole("radiogroup", { name: "Show" });
    await userEvent.click(within(filter!).getByRole("radio", { name: "Shows" }));
    expect(
      screen.queryByRole("link", { name: "Set your country" }),
    ).not.toBeInTheDocument();
  });

  it("says what to do when nothing is followed, or no movies are coming", async () => {
    respond(calendar({ titles: [], entries: [] }));
    const { unmount } = renderCalendar();
    expect(await screen.findByText("Nothing to look forward to")).toBeVisible();
    expect(
      screen.getByRole("link", { name: "Discover Content" }),
    ).toHaveAttribute("href", "/search");
    unmount();

    respond(calendar({ entries: [episode("2027-01-12")] }));
    renderCalendar();
    const [filter] = await screen.findAllByRole("radiogroup", { name: "Show" });
    await userEvent.click(within(filter!).getByRole("radio", { name: "Movies" }));
    expect(screen.getByText("No movies coming up")).toBeVisible();
  });

  it("offers another try when loading fails", async () => {
    fetchMock.mockResolvedValueOnce({ ok: false, status: 500, json: async () => ({}) });
    respond(calendar());
    renderCalendar();

    expect(
      await screen.findByText("Couldn't load your calendar"),
    ).toBeVisible();
    await userEvent.click(screen.getByRole("button", { name: "Try Again" }));
    expect(await screen.findByText("Nothing out today")).toBeVisible();
  });

  it("offers another try when titles stop being added with none shown", async () => {
    respond(calendar({ titles: [], entries: [], pending: 5 }));
    fail();
    renderCalendar();

    expect(
      await screen.findByText("Couldn't load your calendar"),
    ).toBeVisible();
    respond(calendar());
    await userEvent.click(screen.getByRole("button", { name: "Try Again" }));
    expect(await screen.findByText("Nothing out today")).toBeVisible();
  });

  it("moves focus to the first revealed day with the last Show Earlier", async () => {
    respond(calendar());
    renderCalendar();
    const button = await screen.findByRole("button", { name: "Show Earlier" });

    await userEvent.click(button);
    expect(button).toHaveFocus();
    const focus = vi.spyOn(HTMLElement.prototype, "focus");
    await userEvent.click(button);
    expect(row("2026-11-10")).toHaveFocus();
    expect(focus).toHaveBeenLastCalledWith({ preventScroll: true });
    focus.mockRestore();
  });

  it("stops saying dates are being added once a request fails", async () => {
    respond(calendar({ pending: 22 }));
    fail();
    renderCalendar();

    const status = await screen.findByText("Adding dates for 22 more titles…");
    await waitFor(() => expect(status).toBeEmptyDOMElement());
    expect(status).toBeInTheDocument();
    expect(screen.getByText("S2E1 · Salt and Paper")).toBeVisible();
  });

  it("keeps the status region mounted to announce changes", async () => {
    respond(calendar(), calendar({ pending: 1 }), calendar());
    const { refetch } = renderCalendar();
    await screen.findByText("Nothing out today");
    const status = screen.getByRole("status");
    expect(status).toBeEmptyDOMElement();

    await refetch();
    await waitFor(() =>
      expect(status).toHaveTextContent("Adding dates for 1 more title…"),
    );
    await waitFor(() => expect(status).toBeEmptyDOMElement());
  });

  it("does not say nothing is coming while titles are being added", async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () =>
        calendar({ pending: 3, entries: [episode("2026-12-29")] }),
    });
    const { unmount } = renderCalendar();
    await screen.findByRole("button", { name: "Show Earlier" });
    expect(
      screen.queryByText("Nothing to look forward to"),
    ).not.toBeInTheDocument();
    unmount();
    fetchMock.mockReset();
  });

  it("refreshes as soon as a status is saved", async () => {
    respond(calendar(), calendar());
    renderCalendar();
    await userEvent.click(
      await screen.findByRole("button", { name: /Salt and Paper/ }),
    );
    await userEvent.click(screen.getByText("Save status"));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
  });

  it("keeps a row for today when the date moves on", async () => {
    respond(calendar(), calendar({ today: "2027-01-11" }));
    const { refetch } = renderCalendar();
    await screen.findByText("Nothing out today");

    await refetch();
    await waitFor(() => expect(row("2027-01-11")).toHaveTextContent("Today"));
  });

  it("keeps the filter and revealed months through a refetch", async () => {
    respond(
      calendar(),
      calendar({ entries: [...calendar().entries, episode("2027-03-01")] }),
    );
    const { refetch } = renderCalendar();
    await userEvent.click(
      await screen.findByRole("button", { name: "Show Earlier" }),
    );
    const [filter] = screen.getAllByRole("radiogroup", { name: "Show" });
    const shows = within(filter!).getByRole("radio", { name: "Shows" });
    await userEvent.click(shows);

    await refetch();
    await waitFor(() => expect(row("2027-03-01")).toBeInTheDocument());
    expect(row("2026-12-29")).toBeInTheDocument();
    expect(shows).toBeChecked();
    expect(screen.queryByText("Dune: Part Three")).not.toBeInTheDocument();
  });

  it("keeps the calendar on screen when a refresh fails", async () => {
    respond(calendar());
    fail();
    const { refetch } = renderCalendar();
    await screen.findByText("Nothing out today");

    await refetch();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(screen.getByText("S2E1 · Salt and Paper")).toBeVisible();
    expect(
      screen.queryByText("Couldn't load your calendar"),
    ).not.toBeInTheDocument();
  });

  it("scrolls to a day picked in the month grid", async () => {
    respond(calendar());
    renderCalendar();
    await userEvent.click(
      await screen.findByRole("button", { name: /\b12\b.*1 release/ }),
    );
    expect(vi.mocked(Element.prototype.scrollIntoView).mock.contexts).toEqual([
      row("2027-01-12"),
    ]);
  });
});
