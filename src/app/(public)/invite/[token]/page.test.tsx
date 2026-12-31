import { render, screen } from "@testing-library/react";
import { redirect } from "next/navigation";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { getSessionUser } from "@/lib/auth/session-user";
import { getInvitePreview } from "@/lib/lists/invites";
import type { InvitePreview } from "@/lib/lists/types";

import InvitePage, { generateMetadata } from "./page";

vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("@/lib/auth/session-user", () => ({ getSessionUser: vi.fn() }));
vi.mock("@/lib/lists/invites", () => ({ getInvitePreview: vi.fn() }));
vi.mock("@/components/invites/JoinInvite", () => ({
  JoinInvite: ({ token, username }: { token: string; username: string }) => (
    <p>
      Join {token} as {username}
    </p>
  ),
}));

const open: InvitePreview = {
  state: "open",
  permissionLevel: "collaborator",
  listName: "Friday movie night",
  ownerUsername: "harper",
  ownerProfilePictureUrl: null,
  syncWatchStatus: true,
  itemCount: 24,
  peopleCount: 3,
  posterPaths: [],
};

const params = Promise.resolve({ token: "tok" });
const as = (user: object | null, invite: InvitePreview) => {
  vi.mocked(getSessionUser).mockResolvedValue(user as never);
  vi.mocked(getInvitePreview).mockResolvedValue(invite);
};
const show = async () => render(await InvitePage({ params }));
const june = { id: "u1", username: "june" };

beforeEach(() => {
  vi.mocked(redirect).mockImplementation((url) => {
    throw new Error(`redirect ${url}`);
  });
});

describe("InvitePage", () => {
  it("offers someone signed out both ways in, and back to the invite", async () => {
    as(null, open);
    await show();

    expect(getInvitePreview).toHaveBeenCalledWith(null, "tok");
    expect(
      screen.getByRole("heading", { name: "Friday movie night" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Create Account to Join" }),
    ).toHaveAttribute("href", "/auth?mode=register&redirect=%2Finvite%2Ftok");
    expect(
      screen.getByRole("link", { name: "I Have an Account" }),
    ).toHaveAttribute("href", "/auth?redirect=%2Finvite%2Ftok");
  });

  it("lets someone signed in join", async () => {
    as(june, open);
    await show();

    expect(getInvitePreview).toHaveBeenCalledWith("u1", "tok");
    expect(screen.getByText("Join tok as june")).toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: "Create Account to Join" }),
    ).not.toBeInTheDocument();
  });

  it("shows the list's posters", async () => {
    as(null, { ...open, posterPaths: ["/one.jpg", "/two.jpg"] });
    const { container } = await show();

    // Within main, as the top bar has a logo.
    const sources = Array.from(container.querySelectorAll("main img"), (img) =>
      // The image optimizer carries the poster's address in its query.
      decodeURIComponent(img.getAttribute("src")!),
    );
    expect(sources).toEqual([
      expect.stringContaining("/one.jpg"),
      expect.stringContaining("/two.jpg"),
    ]);
  });

  it("does not call a failed read a dead link", async () => {
    vi.mocked(getSessionUser).mockResolvedValue(null as never);
    vi.mocked(getInvitePreview).mockRejectedValue(new Error("read failed"));
    await expect(InvitePage({ params })).rejects.toThrow("read failed");
  });

  it("sends a member to the list", async () => {
    as(june, { state: "member", listId: "l1" });
    await expect(show()).rejects.toThrow("redirect /lists/l1");
  });

  it.each([
    ["signed out", null, "/"],
    ["signed in", june, "/dashboard"],
  ])("says a dead link no longer works, %s", async (_who, user, home) => {
    as(user, { state: "invalid" });
    await show();

    expect(
      screen.getByRole("heading", { name: "This invite no longer works" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Go to WatchThis" }),
    ).toHaveAttribute("href", home);
  });
});

describe("invite metadata", () => {
  const noindex = { index: false, follow: false };

  it("names the list and who sent it", async () => {
    as(null, open);
    const preview = {
      title: 'Join "Friday movie night" on WatchThis',
      description: "harper invited you.",
    };
    await expect(generateMetadata({ params })).resolves.toMatchObject({
      ...preview,
      robots: noindex,
      referrer: "strict-origin",
      openGraph: { ...preview, images: "/opengraph-image" },
      twitter: { ...preview, images: "/opengraph-image" },
    });
  });

  it("says nothing about a list whose link does not work", async () => {
    as(null, { state: "invalid" });
    await expect(generateMetadata({ params })).resolves.toEqual({
      title: "Invite | WatchThis",
      robots: noindex,
      referrer: "strict-origin",
    });
  });
});
