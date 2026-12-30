import { render, screen } from "@testing-library/react";
import { notFound, redirect } from "next/navigation";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { getSessionUser } from "@/lib/auth/session-user";
import { getList } from "@/lib/lists/service";

import ListDetailsPage, { generateMetadata } from "./page";

vi.mock("next/navigation", () => ({ notFound: vi.fn(), redirect: vi.fn() }));
vi.mock("@/lib/auth/session-user", () => ({ getSessionUser: vi.fn() }));
vi.mock("@/lib/db", () => ({}));
vi.mock("@/lib/lists/service", () => ({ getList: vi.fn() }));
vi.mock("@/components/lists/ListHeader", () => ({
  default: () => <p>Member header</p>,
}));
vi.mock("@/components/lists/ListFilters", () => ({
  ListFilters: ({ showStatus }: { showStatus: boolean }) => (
    <p>{showStatus ? "Status filter" : "Sort only"}</p>
  ),
}));
vi.mock("@/components/lists/ListItems", () => ({
  default: ({ access }: { access: string }) => <p>Items for {access}</p>,
}));
vi.mock("@/components/lists/ListRecommendations", () => ({
  default: () => <p>Recommendations</p>,
}));

const publicList = {
  name: "Friday movie night",
  description: "One pick each.",
  listType: "mixed",
  itemCount: 24,
  ownerUsername: "harper",
};
const memberList = {
  ...publicList,
  id: "l1",
  isPublic: false,
  isArchived: false,
};

const params = Promise.resolve({ id: "l1" });
const show = async () =>
  render(
    await ListDetailsPage({ params, searchParams: Promise.resolve({}) }),
  );
const as = (user: { id: string } | null, list: unknown) => {
  vi.mocked(getSessionUser).mockResolvedValue(user as never);
  vi.mocked(getList).mockResolvedValue(list as never);
};

beforeEach(() => {
  vi.mocked(redirect).mockImplementation((url) => {
    throw new Error(`redirect ${url}`);
  });
  vi.mocked(notFound).mockImplementation(() => {
    throw new Error("not found");
  });
});

describe("ListDetailsPage", () => {
  it("shows a public list to someone signed out", async () => {
    as(null, { ...publicList, access: "anonymous" });
    await show();

    expect(getList).toHaveBeenCalledWith(null, "l1");
    expect(screen.getByText("harper")).toBeInTheDocument();
    expect(screen.getByText("Sort only")).toBeInTheDocument();
    expect(
      screen.getByText("Items for anonymous")
    ).toBeInTheDocument();
    expect(screen.queryByText("Recommendations")).not.toBeInTheDocument();
  });

  it("shows a visitor their own status filter, but no member controls", async () => {
    as({ id: "u1" }, { ...publicList, access: "visitor" });
    await show();

    expect(screen.getByText("Status filter")).toBeInTheDocument();
    expect(screen.queryByText("Member header")).not.toBeInTheDocument();
    expect(screen.queryByText("Recommendations")).not.toBeInTheDocument();
  });

  it("shows a member everything", async () => {
    as({ id: "u1" }, { ...memberList, access: "viewer" });
    await show();

    expect(screen.getByText("Member header")).toBeInTheDocument();
    expect(screen.getByText("Recommendations")).toBeInTheDocument();
  });

  it("sends someone signed out to sign in when they may not see the list", async () => {
    as(null, "notFound");
    await expect(show()).rejects.toThrow("redirect /auth?redirect=%2Flists%2Fl1");
  });

  it("tells someone signed in that it was not found", async () => {
    as({ id: "u1" }, "notFound");
    await expect(show()).rejects.toThrow("not found");
  });
});

describe("list metadata", () => {
  const noindex = { index: false, follow: false };

  it("describes a public list, but keeps it out of search", async () => {
    as(null, { ...publicList, access: "anonymous" });
    await expect(generateMetadata({ params })).resolves.toMatchObject({
      title: "Friday movie night | WatchThis",
      description: "A list by harper • 24 items",
      robots: noindex,
    });
  });

  it.each([
    ["no access", null, "notFound"],
    ["a member", { id: "u1" }, { ...memberList, access: "owner" }],
  ])("never names a private list, for %s", async (_who, user, list) => {
    as(user, list);
    await expect(generateMetadata({ params })).resolves.toEqual({
      robots: noindex,
    });
  });
});
