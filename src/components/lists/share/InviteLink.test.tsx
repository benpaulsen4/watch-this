import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { ListInvite } from "@/lib/lists/types";

import { InviteLink } from "./InviteLink";

const invite: ListInvite = {
  id: "i1",
  url: "https://watch.test/invite/tok",
  permissionLevel: "collaborator",
  maxUses: 1,
  uses: 0,
  expiresAt: "2027-01-06T12:00:00.000Z",
};

const show = (changes: Partial<ListInvite> = {}) => {
  const onRevoked = vi.fn();
  render(
    <QueryClientProvider client={new QueryClient()}>
      <InviteLink
        listId="l1"
        listName="Friday movie night"
        invite={{ ...invite, ...changes }}
        onRevoked={onRevoked}
      />
    </QueryClientProvider>,
  );
  return onRevoked;
};
const revoke = () =>
  userEvent.click(screen.getByRole("button", { name: "Revoke Link" }));
const answer = (status: number, body: unknown) =>
  vi
    .spyOn(global, "fetch")
    .mockImplementation(async () => Response.json(body, { status }));

describe("InviteLink", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    Reflect.deleteProperty(navigator, "share");
  });

  it.each([
    [{ maxUses: 1, uses: 0 }, "Not used yet", /^Single use · Expires/],
    [{ maxUses: 1, uses: 1 }, "1 of 1 joined", /^Single use · Expires/],
    [{ maxUses: 5, uses: 2 }, "2 of 5 joined", /^Up to 5 people · Expires/],
  ])("with %o says %s", (changes, joined, terms) => {
    show(changes);
    expect(screen.getByRole("status")).toHaveTextContent(joined);
    expect(screen.getByText(terms)).toHaveTextContent("6");
    expect(screen.getByRole("textbox", { name: "Invite link" })).toHaveValue(
      invite.url,
    );
  });

  it("offers other apps only where the browser can", async () => {
    show();
    expect(screen.queryByText("Share with Another App")).toBeNull();
  });

  it("hands the link to another app, and shrugs off a cancel", async () => {
    const share = vi.fn().mockRejectedValue(new DOMException("", "AbortError"));
    Object.defineProperty(navigator, "share", {
      value: share,
      configurable: true,
    });
    show();
    await userEvent.click(
      screen.getByRole("button", { name: "Share with Another App" }),
    );
    expect(share).toHaveBeenCalledWith({
      title: 'Join "Friday movie night" on WatchThis',
      url: invite.url,
    });
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it.each([
    ["is revoked", 200, { message: "Invite link revoked" }],
    ["was already gone", 404, { error: "Gone", code: "notFound" }],
  ])("leaves once the link %s", async (_how, status, body) => {
    const fetchMock = answer(status, body);
    const onRevoked = show();
    await revoke();
    await waitFor(() => expect(onRevoked).toHaveBeenCalled());
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/lists/l1/invites/i1",
      expect.objectContaining({ method: "DELETE" }),
    );
  });

  it("stays and explains when revoking fails", async () => {
    answer(500, { error: "Something broke" });
    const onRevoked = show();
    await revoke();
    expect(await screen.findByRole("alert")).toHaveTextContent("Something broke");
    expect(onRevoked).not.toHaveBeenCalled();
  });
});
