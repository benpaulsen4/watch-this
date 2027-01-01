import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { api } from "@/lib/api/client";
import * as tmdbApi from "@/lib/tmdb/contract";

import { SearchClient } from "./SearchClient";

const preferences = vi.hoisted(() => ({
  current: null as null | {
    country: string | null;
    providers: { id: number; name: string; region: string }[];
  },
}));

vi.mock("@/lib/api/client", async (original) => ({
  ...(await original<object>()),
  api: vi.fn(),
}));
// As Next does, keeps this page's parameters once the address has moved on.
let nextParams = "";
vi.mock("next/navigation", () => ({
  usePathname: () => "/search",
  useSearchParams: () => {
    if (window.location.pathname === "/search") {
      nextParams = window.location.search;
    }
    return new URLSearchParams(nextParams);
  },
}));
vi.mock("../providers/AuthProvider", () => ({
  useStreamingPreferences: () => ({ streamingPreferences: preferences.current }),
}));
vi.mock("../content/ContentCard", () => ({
  ContentCard: ({ content }: any) => <article>{content.title}</article>,
}));

const title = (tmdbId: number, name = `Title ${tmdbId}`, contentType = "movie") => ({
  tmdbId,
  contentType,
  title: name,
});
const pageOf = (results: unknown[], page = 1, totalPages = 1) => ({
  page,
  results,
  totalPages,
  totalResults: results.length,
});

let answer: (contract: unknown, query: any) => unknown;

function open(address = "/search") {
  window.history.replaceState(null, "", address);
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  render(
    <QueryClientProvider client={client}>
      <SearchClient thisYear={2027}>
        <article>Trending title</article>
      </SearchClient>
    </QueryClientProvider>,
  );
  return userEvent.setup();
}

const lastQuery = () => (vi.mocked(api).mock.lastCall![1] as any).query;
const goTo = (address: string) =>
  act(() => {
    window.history.replaceState(null, "", address);
    window.dispatchEvent(new PopStateEvent("popstate"));
  });
const status = () => screen.getByRole("status");
const resultsSection = () => document.querySelector("section")!;
// The phone layout is in the page too, and CSS shows one.
const desktop = () =>
  within(document.querySelector<HTMLElement>(".hidden.md\\:block")!);

describe("SearchClient", () => {
  beforeEach(() => {
    preferences.current = {
      country: "AU",
      providers: [
        { id: 8, name: "Netflix", region: "AU" },
        { id: 9, name: "Prime", region: "US" },
      ],
    };
    answer = () => pageOf([title(1)]);
    vi.mocked(api).mockImplementation((async (contract: unknown, input: any) =>
      answer(contract, input.query)) as any);
  });

  it("asks for what the address says", async () => {
    open("/search?type=tv&genre=drama&released=1990s&services=1&sort=rated");
    await screen.findByText("Title 1");
    expect(lastQuery()).toEqual({
      type: "tv",
      genre: ["drama"],
      released: "1990s",
      services: "1",
      sort: "rated",
      page: 1,
    });
  });

  it("follows Back", async () => {
    open("/search?type=tv");
    await waitFor(() => expect(lastQuery().type).toBe("tv"));
    act(() => {
      window.history.replaceState(null, "", "/search");
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
    await waitFor(() => expect(lastQuery().type).toBeUndefined());
  });

  it("stays as it was while Back leaves the page", async () => {
    open("/search?genre=western");
    await screen.findByText("Title 1");
    const requests = vi.mocked(api).mock.calls.length;

    goTo("/lists");

    expect(screen.queryByText("Trending title")).not.toBeInTheDocument();
    expect(api).toHaveBeenCalledTimes(requests);
  });

  it("follows a link to the page from elsewhere", async () => {
    window.history.replaceState(null, "", "/search?type=tv");
    open("/search?type=movie");
    await waitFor(() => expect(lastQuery().type).toBe("movie"));
  });

  it("empties the search box when the address loses the search", async () => {
    open("/search?q=star");
    const box = screen.getByRole("textbox", {
      name: "Search movies and TV shows",
    });
    expect(box).toHaveValue("star");
    act(() => {
      window.history.replaceState(null, "", "/search");
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
    await waitFor(() => expect(box).toHaveValue(""));
  });

  it("does not count services on a phone when none are saved", async () => {
    preferences.current = { country: "AU", providers: [] };
    open("/search?services=1");
    await screen.findByText("Title 1");
    expect(
      screen.getByRole("button", { name: "Filters" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Remove My Services" }),
    ).not.toBeInTheDocument();
  });

  it("sends the user to choose services when there are none", async () => {
    preferences.current = { country: "AU", providers: [] };
    open("/search?services=1");
    await screen.findByText("Title 1");

    expect(desktop().getByRole("switch")).toBeDisabled();
    expect(desktop().getByRole("switch")).not.toBeChecked();
    expect(
      desktop().getByRole("link", { name: "Choose Your Services" }),
    ).toHaveAttribute("href", "/profile#streaming");
    expect(lastQuery().services).toBeUndefined();
  });

  it("names only the services saved for the user's country", async () => {
    const user = open();
    await user.click(screen.getByRole("button", { name: "Filters" }));
    expect(
      within(screen.getByRole("dialog")).getByText("Netflix"),
    ).toBeInTheDocument();
  });

  it("shows trending only when nothing is changed", async () => {
    const user = open();
    expect(screen.getByText("Trending title")).toBeInTheDocument();
    await user.click(desktop().getByRole("radio", { name: "Movies" }));
    expect(screen.queryByText("Trending title")).not.toBeInTheDocument();
  });

  it("loads more, without repeating a title", async () => {
    answer = (_, { page }) =>
      page === 1
        ? pageOf([title(1), title(1, "Show 1", "tv")], 1, 2)
        : pageOf([title(1), title(2)], 2, 2);
    const user = open();
    await user.click(await screen.findByRole("button", { name: "Load More" }));

    expect(await screen.findByText("Title 2")).toBeInTheDocument();
    expect(screen.getAllByText("Title 1")).toHaveLength(1);
    expect(screen.getByText("Show 1")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Load More" }),
    ).not.toBeInTheDocument();
  });

  it("keeps the titles when Load More fails", async () => {
    answer = (_, { page }) => {
      if (page > 1) throw new Error("503");
      return pageOf([title(1)], 1, 2);
    };
    const user = open();
    await user.click(await screen.findByRole("button", { name: "Load More" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Couldn't load more",
    );
    expect(screen.getByText("Title 1")).toBeInTheDocument();
  });

  it("says when nothing matches, and clears the filters", async () => {
    answer = (_, { genre }) => pageOf(genre ? [] : [title(1)]);
    const user = open("/search?genre=western");
    expect(
      await screen.findByText("Nothing matches those filters"),
    ).toBeInTheDocument();

    await user.click(screen.getAllByText("Clear All").at(-1)!);
    expect(await screen.findByText("Title 1")).toBeInTheDocument();
  });

  it("does not keep an old empty answer while new filters load", async () => {
    let release!: (value: unknown) => void;
    const held = new Promise((resolve) => (release = resolve));
    answer = (_, { genre }) => (genre ? pageOf([]) : held);
    const user = open("/search?genre=western");
    await screen.findByText("Nothing matches those filters");

    await user.click(screen.getAllByText("Clear All").at(-1)!);
    expect(
      screen.queryByText("Nothing matches those filters"),
    ).not.toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent(/^$/);

    await act(async () => release(pageOf([title(1)])));
    expect(await screen.findByText("Title 1")).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent(/^1 title shown: Popular$/);
  });

  it("counts the titles shown", async () => {
    answer = () => pageOf([title(1), title(2)]);
    open();
    await screen.findByText("Title 2");
    expect(screen.getByRole("status")).toHaveTextContent(/^2 titles shown: Popular$/);
  });

  it("names what the results are for", async () => {
    const user = open("/search?genre=mystery&services=1&sort=rated&type=movie");
    await screen.findByText("Title 1");
    expect(status()).toHaveTextContent(
      /^1 title shown: Movies, Mystery, My Services, Top Rated$/,
    );

    goTo("/search?released=older");
    await waitFor(() =>
      expect(status()).toHaveTextContent(/^1 title shown: Older, Popular$/),
    );
    await user.click(desktop().getByRole("radio", { name: "Shows" }));
    await waitFor(() =>
      expect(status()).toHaveTextContent(
        /^1 title shown: Shows, Older, Popular$/,
      ),
    );
  });

  it("names the search and type the results are for", async () => {
    open("/search?q=star&genre=drama");
    await waitFor(() =>
      expect(status()).toHaveTextContent(/^1 title shown: “star”, All$/),
    );
  });

  it("dims the titles while a new type loads, but not a new search", async () => {
    answer = (_, { q, type }) =>
      q === "star" && type === "all"
        ? pageOf([title(5, "Star Movie")])
        : new Promise(() => {});
    const user = open("/search?q=star");
    await screen.findByText("Star Movie");

    await user.click(screen.getByRole("radio", { name: "Movies" }));
    expect(screen.getByText("Star Movie").closest(".opacity-50")).not.toBeNull();
    expect(status()).toHaveTextContent(/^$/);

    goTo("/search?q=dune&type=movie");
    expect(screen.queryByText("Star Movie")).not.toBeInTheDocument();
  });

  it("keeps focus at the results after the empty state's Clear All", async () => {
    answer = (_, { genre }) => pageOf(genre ? [] : [title(1)]);
    const user = open("/search?genre=western");
    await screen.findByText("Nothing matches those filters");

    await user.click(screen.getAllByText("Clear All").at(-1)!);
    expect(resultsSection()).toHaveFocus();
  });

  it("keeps focus at the results after Try Again, and announces the failure", async () => {
    answer = () => {
      throw new Error("503");
    };
    const user = open();
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Couldn't load titles",
    );

    answer = () => pageOf([title(1)]);
    await user.click(screen.getByRole("button", { name: "Try Again" }));
    expect(resultsSection()).toHaveFocus();
  });

  it("offers to try again when the titles cannot be loaded", async () => {
    answer = () => {
      throw new Error("503");
    };
    const user = open();
    await screen.findByText("Couldn't load titles");

    answer = () => pageOf([title(1)]);
    await user.click(screen.getByRole("button", { name: "Try Again" }));
    expect(await screen.findByText("Title 1")).toBeInTheDocument();
  });

  it("searches with only the type, and brings the filters back after", async () => {
    answer = (contract) =>
      contract === tmdbApi.searchContent
        ? pageOf([title(5, "Star Movie")])
        : pageOf([title(1)], 1, 2);
    const user = open("/search?genre=drama&type=tv");
    const box = screen.getByRole("textbox", {
      name: "Search movies and TV shows",
    });
    await user.type(box, "star");

    expect(await screen.findByText("Star Movie")).toBeInTheDocument();
    expect(lastQuery()).toEqual({ q: "star", type: "tv" });
    expect(screen.queryByText("Genre: ")).not.toBeInTheDocument();
    expect(screen.queryByText("Load More")).not.toBeInTheDocument();
    expect(window.location.search).toBe("?genre=drama&type=tv&q=star");

    await user.clear(box);
    expect(await screen.findByText("Title 1")).toBeInTheDocument();
    expect(window.location.search).toBe("?genre=drama&type=tv");
  });

  it("says when a search finds nothing", async () => {
    answer = () => pageOf([]);
    open("/search?q=nothing");
    expect(
      await screen.findByText("No results found for “nothing”"),
    ).toBeInTheDocument();
  });
});
