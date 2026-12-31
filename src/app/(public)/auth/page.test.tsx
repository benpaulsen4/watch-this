import { render, screen } from "@testing-library/react";
import { redirect } from "next/navigation";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { EntryPosters } from "@/components/entry/EntryPosters";
import { getSessionUser } from "@/lib/auth/session-user";
import { getInvitePreview } from "@/lib/lists/invites";
import { tmdbClient } from "@/lib/tmdb/client";

import AuthPage, { generateMetadata } from "./page";

vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("@/lib/auth/session-user", () => ({ getSessionUser: vi.fn() }));
vi.mock("@/lib/lists/invites", () => ({ getInvitePreview: vi.fn() }));
vi.mock("@/lib/tmdb/client", () => ({
  getImageUrl: (path: string) => `https://image.test${path}`,
  tmdbClient: { getTrending: vi.fn() },
}));
vi.mock("@/components/auth/AuthForm", () => ({
  AuthForm: () => <p>Sign-in form</p>,
}));

const TOKEN = "Abc-123_abcdefghijklmn";
const invite = {
  state: "open",
  listName: "Friday movie night",
  ownerUsername: "harper",
  posterPaths: ["/1.jpg", "/2.jpg", "/3.jpg", "/4.jpg"],
};

const page = (value?: string) =>
  AuthPage({ searchParams: Promise.resolve({ redirect: value }) });

async function pageProps(value?: string) {
  const element = await page(value);
  return element.props as {
    posters: React.ReactElement;
    className: string;
  };
}

/** The trending posters stream in, which a synchronous render cannot follow. */
async function trendingPosters() {
  const { posters } = await pageProps();
  const { children } = posters.props as { children: React.ReactElement };
  const load = children.type as () => Promise<React.ReactElement>;
  const shown = await load();
  expect(shown.type).toBe(EntryPosters);
  return (shown.props as { posterPaths: string[] }).posterPaths;
}

beforeEach(() => {
  vi.mocked(getSessionUser).mockResolvedValue(null);
  vi.mocked(tmdbClient.getTrending).mockResolvedValue({ results: [] } as never);
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

describe("AuthPage when already signed in", () => {
  it.each([
    ["/invite/abc", "/invite/abc"],
    ["https://evil.example", "/dashboard"],
  ])("with redirect=%s goes to %s", async (value, expected) => {
    vi.mocked(getSessionUser).mockResolvedValue({ id: "u1" } as never);
    await page(value);
    expect(redirect).toHaveBeenCalledWith(expected);
  });
});

describe("AuthPage on the way to an invite", () => {
  it("names the list", async () => {
    vi.mocked(getInvitePreview).mockResolvedValue(invite as never);
    render(await page(`/invite/${TOKEN}`));

    expect(getInvitePreview).toHaveBeenCalledWith(null, TOKEN);
    expect(screen.getByText("Joining harper's list")).toBeInTheDocument();
    expect(screen.getByText("Friday movie night")).toBeInTheDocument();
    expect(screen.getByText("Sign-in form")).toBeInTheDocument();
  });

  it("shows the list's posters instead of trending ones", async () => {
    vi.mocked(getInvitePreview).mockResolvedValue(invite as never);
    const { posters } = await pageProps(`/invite/${TOKEN}`);

    expect(posters.type).toBe(EntryPosters);
    expect(posters.props).toEqual({
      posterPaths: invite.posterPaths,
      phone: "hidden",
    });
    expect(tmdbClient.getTrending).not.toHaveBeenCalled();
  });

  it.each([
    ["no longer works", async () => ({ state: "invalid" })],
    [
      "cannot be read",
      async () => {
        throw new Error("database down");
      },
    ],
  ])("still offers sign-in when it %s", async (_why, preview) => {
    vi.mocked(getInvitePreview).mockImplementation(preview as never);
    render(await page(`/invite/${TOKEN}`));

    expect(screen.getByText("Sign-in form")).toBeInTheDocument();
    expect(screen.queryByText(/Joining/)).not.toBeInTheDocument();
  });

  it("keeps the token out of the logs when the read fails", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const cause = new Error("connection refused");
    vi.mocked(getInvitePreview).mockRejectedValue(
      new Error(`Failed query: select 1\nparams: ${TOKEN}`, { cause }),
    );
    await page(`/invite/${TOKEN}`);

    expect(log).toHaveBeenCalledWith(expect.any(String), cause);
  });

  it.each(["/lists/abc", "/invite/abc/more", "https://evil.example/invite/abc"])(
    "looks up nothing for %s",
    async (value) => {
      await page(value);
      expect(getInvitePreview).not.toHaveBeenCalled();
    },
  );
});

// Posters take the free space on phones. Without them the form has to centre
// itself, which covers TMDB failing after the page is sent.
describe("AuthPage form on phones", () => {
  it("is centred when there is no invite", async () => {
    const { className } = await pageProps();
    expect(className.split(" ")).toContain("max-md:my-auto");
  });

  it("stays at the top under an invite", async () => {
    vi.mocked(getInvitePreview).mockResolvedValue(invite as never);
    const { className } = await pageProps(`/invite/${TOKEN}`);
    expect(className.split(" ")).not.toContain("max-md:my-auto");
  });
});

describe("AuthPage posters", () => {
  it("come from what is trending, skipping titles without one", async () => {
    vi.mocked(tmdbClient.getTrending).mockResolvedValue({
      results: [{ poster_path: "/a.jpg" }, { poster_path: null }],
    } as never);
    await expect(trendingPosters()).resolves.toEqual(["/a.jpg"]);
  });

  it("are left out when TMDB fails", async () => {
    vi.mocked(tmdbClient.getTrending).mockRejectedValue(new Error("down"));
    await expect(trendingPosters()).resolves.toEqual([]);
  });
});

describe("AuthPage title", () => {
  it.each([
    ["register", "Create Account | WatchThis"],
    [undefined, "Sign In | WatchThis"],
  ])("with mode %s is %s", async (mode, title) => {
    await expect(
      generateMetadata({ searchParams: Promise.resolve({ mode }) }),
    ).resolves.toEqual({ title });
  });
});
