import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { CalendarResponse, EpisodesEntry } from "@/lib/calendar/types";

import { CalendarClient } from "./CalendarClient";

vi.mock("@/components/content/ContentDetailsModal", () => ({
  ContentDetailsModal: ({ isOpen, onClose }: any) =>
    isOpen ? <button onClick={onClose}>Close dialog</button> : null,
}));

const episode = (date: string): EpisodesEntry => ({
  kind: "episodes",
  tmdbId: 1,
  date,
  season: 2,
  first: 1,
  last: 1,
  count: 1,
  name: date,
  wholeSeason: false,
  tag: null,
  watched: false,
});

const calendar = (...dates: string[]): CalendarResponse => ({
  today: "2027-01-10",
  from: "2026-07-01",
  country: "US",
  pending: 0,
  titles: [
    { tmdbId: 1, contentType: "tv", title: "Shōgun", posterPath: null } as any,
  ],
  entries: dates.map(episode),
  undated: [],
});

const fetchMock = vi.fn();
const scrollBy = vi.fn();
const scrollIntoView = vi.fn();
const respond = (body: CalendarResponse) =>
  fetchMock.mockResolvedValueOnce({ ok: true, json: async () => body });

async function renderCalendar(body: CalendarResponse) {
  respond(body);
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  render(
    <QueryClientProvider client={client}>
      <CalendarClient />
    </QueryClientProvider>,
  );
  await screen.findByText("Nothing out today");
  return {
    refetch: async (next: CalendarResponse) => {
      respond(next);
      await act(() => client.refetchQueries({ queryKey: ["calendar"] }));
    },
  };
}

const openTitle = (date: string) =>
  userEvent.click(screen.getByRole("button", { name: new RegExp(date) }));

/** Holds back animation frames, so a test can act before the next one. */
function holdFrames() {
  const frames: FrameRequestCallback[] = [];
  vi.stubGlobal("requestAnimationFrame", (frame: FrameRequestCallback) =>
    frames.push(frame),
  );
  return () => act(async () => frames.splice(0).forEach((frame) => frame(0)));
}

/** Makes scrollBy move the page. */
const scrollForReal = () =>
  scrollBy.mockImplementation((_x: number, y: number) =>
    vi.stubGlobal("scrollY", window.scrollY + y),
  );

beforeEach(() => {
  scrollBy.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  vi.stubGlobal("scrollY", 0);
  window.scrollBy = scrollBy;
  Element.prototype.scrollIntoView = scrollIntoView;
});
afterEach(() => {
  Reflect.deleteProperty(document.documentElement, "scrollHeight");
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("CalendarClient holding its place", () => {
  // Day rows are 100px tall and start 100px down the page.
  beforeEach(() => {
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(
      function (this: Element) {
        const rows = [...document.querySelectorAll('li[id^="day-"]')];
        const index = rows.indexOf(this);
        const top = 100 + index * 100 - window.scrollY;
        return { top, bottom: top + 100 } as DOMRect;
      },
    );
  });

  const later = ["2027-01-12", "2027-01-15", "2027-02-01"];
  const showEarlier = () =>
    userEvent.click(screen.getByRole("button", { name: "Show Earlier" }));

  it("keeps the rows still when Show Earlier is used at the top", async () => {
    await renderCalendar(calendar("2026-12-29", ...later));
    await showEarlier();
    expect(scrollBy.mock.calls).toEqual([[0, 100]]);
  });

  it("keeps the row being read still when a refetch adds rows above it", async () => {
    const { refetch } = await renderCalendar(calendar(...later));
    vi.stubGlobal("scrollY", 150);
    await refetch(calendar("2027-01-11", ...later));
    await screen.findByText("S2E1 · 2027-01-11");
    expect(scrollBy.mock.calls).toEqual([[0, 100]]);
  });

  it("leaves a reader at the very top there on a refetch", async () => {
    const { refetch } = await renderCalendar(calendar(...later));
    await refetch(calendar("2027-01-11", ...later));
    await screen.findByText("S2E1 · 2027-01-11");
    expect(scrollBy).not.toHaveBeenCalled();
  });

  it("does not scroll when the filter changes", async () => {
    await renderCalendar(calendar(...later));
    vi.stubGlobal("scrollY", 150);
    const [filter] = screen.getAllByRole("radiogroup", { name: "Show" });
    await userEvent.click(within(filter!).getByRole("radio", { name: "Shows" }));
    expect(scrollBy).not.toHaveBeenCalled();
  });

  it("holds by a later row when the first one on screen goes", async () => {
    const { refetch } = await renderCalendar(calendar(...later));
    vi.stubGlobal("scrollY", 150);
    await refetch(calendar("2027-01-15", "2027-02-01"));
    await waitFor(() =>
      expect(screen.queryByText("S2E1 · 2027-01-12")).not.toBeInTheDocument(),
    );
    expect(scrollBy.mock.calls).toEqual([[0, -100]]);
  });

  it("holds by a row below the fold when the only one on screen goes", async () => {
    vi.stubGlobal("innerHeight", 150);
    const { refetch } = await renderCalendar(calendar(...later));
    vi.stubGlobal("scrollY", 150);
    await refetch(calendar("2027-01-15", "2027-02-01"));
    await waitFor(() =>
      expect(screen.queryByText("S2E1 · 2027-01-12")).not.toBeInTheDocument(),
    );
    expect(scrollBy.mock.calls).toEqual([[0, -100]]);
  });

  it("puts the page back after closing a title restores the scroll", async () => {
    const { refetch } = await renderCalendar(calendar(...later));
    scrollForReal();
    vi.stubGlobal("scrollY", 150);
    await openTitle("2027-01-15");
    await refetch(calendar("2027-01-11", ...later));
    await screen.findByText("S2E1 · 2027-01-11");
    scrollBy.mockClear();
    const nextFrame = holdFrames();
    const requests = fetchMock.mock.calls.length;

    fireEvent.click(screen.getByText("Close dialog"));
    // What going back in history does.
    vi.stubGlobal("scrollY", 150);
    expect(fetchMock).toHaveBeenCalledTimes(requests);
    // The same rows, so it does not matter when this lands.
    respond(calendar("2027-01-11", ...later));
    await nextFrame();

    expect(scrollBy.mock.calls).toEqual([[0, 100]]);
    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledTimes(requests + 1),
    );
  });

  it("does not scroll on closing a title when nothing moved", async () => {
    await renderCalendar(calendar(...later));
    vi.stubGlobal("scrollY", 150);
    await openTitle("2027-01-15");
    const nextFrame = holdFrames();

    fireEvent.click(screen.getByText("Close dialog"));
    respond(calendar(...later));
    await nextFrame();
    expect(scrollBy).not.toHaveBeenCalled();
  });

  it("lets a jump to a day win over holding the place", async () => {
    await renderCalendar(calendar("2026-12-29", ...later));
    await userEvent.click(
      screen.getByRole("button", { name: "Previous month" }),
    );
    await userEvent.click(
      screen.getByRole("button", { name: /\b20\b.*nothing out/ }),
    );
    expect(scrollIntoView).toHaveBeenCalledTimes(1);
    for (const order of scrollBy.mock.invocationCallOrder)
      expect(order).toBeLessThan(scrollIntoView.mock.invocationCallOrder[0]!);
  });
});

describe("CalendarClient after picking a day near the end of the page", () => {
  const END = 300;

  beforeEach(() => {
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(
      function (this: Element) {
        const month = this.getAttribute("data-month");
        const rows = [...document.querySelectorAll('li[id^="day-"]')];
        const offset = month
          ? month === "2027-02"
            ? 300
            : 100
          : 100 + rows.indexOf(this) * 100;
        const top = offset - window.scrollY;
        return { top, bottom: top + 100 } as DOMRect;
      },
    );
    Object.defineProperty(document.documentElement, "scrollHeight", {
      configurable: true,
      value: window.innerHeight + END,
    });
    scrollIntoView.mockImplementation(() => vi.stubGlobal("scrollY", END));
  });

  const scrollTo = (top: number) =>
    act(() => {
      vi.stubGlobal("scrollY", top);
      window.dispatchEvent(new Event("scroll"));
    });
  const jumpButton = () =>
    screen.getByRole("button", { name: /jump to a date/i });
  const data = calendar("2027-01-12", "2027-02-01");
  const january12 = /\b12\b.*1 release/;

  it("stays on the picked month until the reader scrolls", async () => {
    await renderCalendar(data);
    const day = screen.getByRole("button", { name: january12 });
    await userEvent.click(day);

    for (const top of [END, END - 2]) {
      scrollTo(top);
      expect(screen.getByRole("grid")).toHaveAccessibleName(/January/);
      expect(jumpButton()).toHaveTextContent("January");
      expect(day).toHaveFocus();
    }

    scrollTo(END - 10);
    expect(screen.getByRole("grid")).toHaveAccessibleName(/February/);
    expect(jumpButton()).toHaveTextContent("February");
  });

  it("does not count its own holding of the page as scrolling", async () => {
    const { refetch } = await renderCalendar(data);
    await userEvent.click(screen.getByRole("button", { name: january12 }));
    scrollBy.mockImplementationOnce((_x: number, y: number) =>
      vi.stubGlobal("scrollY", window.scrollY + y),
    );

    await refetch(calendar("2027-01-11", "2027-01-12", "2027-02-01"));
    await screen.findByText("S2E1 · 2027-01-11");
    expect(window.scrollY).toBe(END + 100);
    scrollTo(END + 100);
    expect(jumpButton()).toHaveTextContent("January");
  });

  it("keeps the picked month through closing a title", async () => {
    const { refetch } = await renderCalendar(data);
    scrollForReal();
    await userEvent.click(screen.getByRole("button", { name: january12 }));
    await openTitle("2027-01-12");
    await refetch(calendar("2027-01-11", "2027-01-12", "2027-02-01"));
    await screen.findByText("S2E1 · 2027-01-11");
    const nextFrame = holdFrames();

    fireEvent.click(screen.getByText("Close dialog"));
    scrollTo(END);
    respond(data);
    await nextFrame();
    scrollTo(window.scrollY);
    expect(jumpButton()).toHaveTextContent("January");
  });

  it("drops the picked month when the filter changes", async () => {
    await renderCalendar(data);
    await userEvent.click(screen.getByRole("button", { name: january12 }));
    scrollTo(END);
    const [filter] = screen.getAllByRole("radiogroup", { name: "Show" });
    await userEvent.click(within(filter!).getByRole("radio", { name: "Shows" }));
    expect(jumpButton()).toHaveTextContent("February");
  });

  it("does the same for a day picked in the dialog", async () => {
    await renderCalendar(data);
    await userEvent.click(jumpButton());
    const dialog = await screen.findByRole("dialog");
    await userEvent.click(
      within(dialog).getByRole("button", { name: january12 }),
    );
    await waitFor(() => expect(scrollIntoView).toHaveBeenCalled());

    scrollTo(END);
    expect(jumpButton()).toHaveTextContent("January");
    scrollTo(END - 10);
    expect(jumpButton()).toHaveTextContent("February");
  });
});
