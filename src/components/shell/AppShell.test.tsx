import { fireEvent, render, screen, within } from "@testing-library/react";
import { usePathname, useSearchParams } from "next/navigation";
import { useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { useAuth } from "@/components/providers/AuthProvider";

import { AppShell } from "./AppShell";
import { NavSelection } from "./NavSelection";

vi.mock("next/navigation", () => ({
  usePathname: vi.fn(),
  useSearchParams: vi.fn(),
}));
vi.mock("@/components/providers/AuthProvider", () => ({ useAuth: vi.fn() }));

const alice = {
  id: "u1",
  username: "alice",
  profilePictureUrl: null,
  timezone: "UTC",
  createdAt: "2024-01-01T00:00:00.000Z",
  shareStatsWithCollaborators: true,
};

const refreshSession = vi.fn();

function auth(state: { user?: unknown; loading?: boolean; error?: string }) {
  (useAuth as any).mockReturnValue({
    user: null,
    loading: false,
    error: null,
    refreshSession,
    ...state,
  });
}

function at(pathname: string, query = "") {
  (usePathname as any).mockReturnValue(pathname);
  (useSearchParams as any).mockReturnValue(new URLSearchParams(query));
}

/** Holds state that a remount would lose. */
function Counter() {
  const [count, setCount] = useState(0);
  return <button onClick={() => setCount(count + 1)}>Pressed {count}</button>;
}

/** Both navs render; CSS shows one. */
const navs = () => screen.getAllByRole("navigation", { name: "Main" });

describe("AppShell", () => {
  beforeEach(() => {
    refreshSession.mockReset();
    auth({ user: alice });
    at("/dashboard");
  });

  it("links every section from both navs", () => {
    render(<AppShell user={alice}>Page</AppShell>);

    expect(navs()).toHaveLength(2);
    for (const nav of navs()) {
      const link = (name: string) => within(nav).getByRole("link", { name });
      expect(link("Home")).toHaveAttribute("href", "/dashboard");
      expect(link("Lists")).toHaveAttribute("href", "/lists");
      expect(link("Calendar")).toHaveAttribute("href", "/calendar");
      expect(link("Discover")).toHaveAttribute("href", "/search");
    }
    expect(screen.getByText("Page")).toBeInTheDocument();
  });

  it("marks the current section in both navs", () => {
    at("/lists/abc");
    render(<AppShell user={alice}>Page</AppShell>);

    for (const nav of navs()) {
      expect(
        within(nav).getByRole("link", { current: "page" }),
      ).toHaveTextContent("Lists");
    }
  });

  it("marks the profile button on the profile page", () => {
    at("/profile");
    render(<AppShell user={alice}>Page</AppShell>);

    expect(screen.getByRole("link", { current: "page" })).toHaveAccessibleName(
      "Profile for alice",
    );
  });

  it("lets a page mark nothing, only while it is shown", () => {
    at("/lists/abc");
    const { rerender } = render(
      <AppShell user={alice}>
        <NavSelection selected={null} />
      </AppShell>,
    );
    expect(
      screen.queryByRole("link", { current: "page" }),
    ).not.toBeInTheDocument();

    rerender(<AppShell user={alice}>Another list</AppShell>);
    expect(
      screen.getAllByRole("link", { current: "page" })[0],
    ).toHaveAccessibleName("Lists");
  });

  it("shows a renamed user without a reload", () => {
    auth({ user: { ...alice, username: "alicia" } });
    render(<AppShell user={alice}>Page</AppShell>);

    expect(
      screen.getByRole("link", { name: "Profile for alicia" }),
    ).toHaveAttribute("href", "/profile");
  });

  it.each([
    ["is still running", { loading: true }],
    ["failed", { error: "Failed to load session" }],
  ])("keeps the navigation when the session check %s", (_name, state) => {
    auth(state);
    render(<AppShell user={alice}>Page</AppShell>);

    expect(navs()).toHaveLength(2);
    expect(
      screen.queryByRole("link", { name: "Sign In" }),
    ).not.toBeInTheDocument();
  });

  it("offers a visitor only the way in, and back to where they were", () => {
    auth({});
    at("/lists/abc", "sortOrder=descending");
    render(<AppShell user={null}>Page</AppShell>);

    expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "WatchThis" })).toHaveAttribute(
      "href",
      "/",
    );
    expect(screen.getByRole("link", { name: "Sign In" })).toHaveAttribute(
      "href",
      "/auth?redirect=%2Flists%2Fabc%3FsortOrder%3Ddescending",
    );
  });

  it("shows Sign In to a visitor even when the server rendered a user", () => {
    auth({});
    render(<AppShell user={alice}>Page</AppShell>);

    expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Sign In" })).toBeInTheDocument();
  });

  it("keeps the page mounted when the user signs out", () => {
    const shell = () => (
      <AppShell user={alice}>
        <Counter />
      </AppShell>
    );
    const { rerender } = render(shell());
    fireEvent.click(screen.getByRole("button", { name: "Pressed 0" }));

    auth({});
    rerender(shell());

    expect(
      screen.getByRole("button", { name: "Pressed 1" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Sign In" })).toBeInTheDocument();
    expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
  });

  describe("when the server knows a user the provider does not", () => {
    const shell = (user: typeof alice | null) => (
      <AppShell user={user}>Page</AppShell>
    );

    it("asks for the session once, even if the answer is still nobody", () => {
      auth({});
      const { rerender } = render(shell(alice));
      expect(refreshSession).toHaveBeenCalledTimes(1);

      auth({ loading: true });
      rerender(shell(alice));
      auth({});
      rerender(shell(alice));

      expect(refreshSession).toHaveBeenCalledTimes(1);
    });

    it("asks when that user arrives on a mounted shell", () => {
      auth({});
      const { rerender } = render(shell(null));
      expect(refreshSession).not.toHaveBeenCalled();

      rerender(shell(alice));
      expect(refreshSession).toHaveBeenCalledTimes(1);

      rerender(shell({ ...alice, id: "u2" }));
      expect(refreshSession).toHaveBeenCalledTimes(2);
    });

    it("asks again when the same user comes back after signing out", () => {
      const { rerender } = render(shell(alice));
      auth({});
      rerender(shell(null));
      expect(refreshSession).not.toHaveBeenCalled();

      rerender(shell(alice));

      expect(refreshSession).toHaveBeenCalledTimes(1);
    });

    it.each([
      ["has a user", { user: alice }],
      ["is still checking", { loading: true }],
      ["could not check", { error: "Failed to load session" }],
    ])("does not ask when the provider %s", (_name, state) => {
      auth(state);
      render(shell(alice));

      expect(refreshSession).not.toHaveBeenCalled();
    });

    it("does not ask when the user signs out", () => {
      auth({ loading: true });
      const { rerender } = render(shell(alice));
      auth({ user: alice });
      rerender(shell(alice));

      auth({});
      rerender(shell(alice));

      expect(refreshSession).not.toHaveBeenCalled();
    });
  });
});
