import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { JoinInvite } from "./JoinInvite";

const router = vi.hoisted(() => ({ replace: vi.fn(), refresh: vi.fn() }));
vi.mock("@/hooks/useProgressRouter", () => ({
  useProgressRouter: () => router,
}));

const answer = (status: number, body: unknown) =>
  vi
    .spyOn(global, "fetch")
    .mockImplementation(async () => Response.json(body, { status }));

const join = async () => {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <JoinInvite token="tok" username="june" />
    </QueryClientProvider>,
  );
  await userEvent.click(screen.getByRole("button", { name: "Join List" }));
};

describe("JoinInvite", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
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

  it("stays and explains any other failure", async () => {
    answer(500, { error: "Something broke" });
    await join();

    expect(await screen.findByRole("alert")).toHaveTextContent("Something broke");
    expect(router.refresh).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Join List" })).toBeEnabled();
  });

  it("says who is joining, and lets them leave it", () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <JoinInvite token="tok" username="june" />
      </QueryClientProvider>,
    );
    expect(screen.getByText("Signed in as june")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Not Now" })).toHaveAttribute(
      "href",
      "/dashboard",
    );
  });
});
