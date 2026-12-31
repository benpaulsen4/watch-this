import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { JoinInvite } from "./JoinInvite";

const router = vi.hoisted(() => ({ replace: vi.fn(), refresh: vi.fn() }));
vi.mock("@/hooks/useProgressRouter", () => ({
  useProgressRouter: () => router,
}));

const june = { id: "u1", username: "june" };
const reload = vi.fn();
const auth = vi.hoisted(() => ({ current: {} as Record<string, unknown> }));
vi.mock("@/components/providers/AuthProvider", () => ({
  useAuth: () => auth.current,
}));

const answer = (status: number, body: unknown) =>
  vi
    .spyOn(global, "fetch")
    .mockImplementation(async () => Response.json(body, { status }));

const show = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <JoinInvite token="tok" user={june} />
    </QueryClientProvider>,
  );

const join = async () => {
  show();
  await userEvent.click(screen.getByRole("button", { name: "Join List" }));
};

describe("JoinInvite", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    auth.current = {
      user: june,
      loading: false,
      error: null,
    };
    vi.stubGlobal("location", { ...window.location, reload });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("joins, then opens the list in place of the invite", async () => {
    const fetchMock = answer(200, { listId: "l1" });
    await join();

    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/lists/l1"));
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/invites/tok/accept",
      expect.objectContaining({ method: "POST" }),
    );
  });

  it("reloads the page when the link has stopped working", async () => {
    answer(404, { error: "This invite no longer works", code: "invalid" });
    await join();
    await waitFor(() => expect(router.refresh).toHaveBeenCalled());
  });

  it("reloads the page when the session has ended", async () => {
    answer(401, { error: "Authentication required", code: "unauthenticated" });
    await join();
    await waitFor(() => expect(router.refresh).toHaveBeenCalled());
  });

  // Going back can show the page as it was saved for whoever was signed in.
  it.each([
    ["nobody", null],
    ["someone else", { id: "u2", username: "sam" }],
    ["someone else who took the name", { id: "u2", username: "june" }],
  ])("reloads instead of joining when it is now %s", (_who, user) => {
    auth.current.user = user;
    show();

    expect(reload).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("button", { name: "Join List" })).toBeNull();
    expect(screen.queryByText("Signed in as june")).not.toBeInTheDocument();
  });

  it.each([
    ["is still being checked", { user: null, loading: true }],
    ["could not be checked", { user: null, error: "Failed to load session" }],
    ["was renamed", { user: { id: "u1", username: "juno" } }],
  ])("still lets them join when the account %s", (_why, state) => {
    Object.assign(auth.current, state);
    show();

    expect(reload).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Join List" })).toBeEnabled();
  });

  it("stays and explains any other failure", async () => {
    answer(500, { error: "Something broke" });
    await join();

    expect(await screen.findByRole("alert")).toHaveTextContent("Something broke");
    expect(router.refresh).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Join List" })).toBeEnabled();
  });

  it("says who is joining, and lets them leave it", () => {
    show();
    expect(screen.getByText("Signed in as june")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Not Now" })).toHaveAttribute(
      "href",
      "/dashboard",
    );
  });
});
