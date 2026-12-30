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
vi.mock("@/components/shell/NavSelection", () => ({
  NavSelection: ({ selected }: { selected: string | null }) => (
    <p>Selected: {String(selected)}</p>
  ),
}));
vi.mock("@/components/lists/ListRecommendations", () => ({
  default: () => <p>Recommendations</p>,
}));

const LIST_ID = "6f1c2a7e-3b4d-4e5f-8a9b-0c1d2e3f4a5b";
const publicList = {
  name: "Friday movie night",
  description: "One pick each.",
  listType: "mixed",
  itemCount: 24,
  ownerUsername: "harper",
};
const memberList = {
  ...publicList,
  id: LIST_ID,
  isPublic: false,
  isArchived: false,
};

const params = Promise.resolve({ id: LIST_ID });
const show = async (id = LIST_ID) =>
  render(
    await ListDetailsPage({
      params: Promise.resolve({ id }),
      searchParams: Promise.resolve({}),
    }),
  );
const as = (user: { id: string } | null, list: unknown) => {
  vi.mocked(getSessionUser).mockResolvedValue(user as never);
  vi.mocked(getList).mockResolvedValue(list as never);
};

beforeEach(() => {
  vi.clearAllMocks();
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

    expect(getList).toHaveBeenCalledWith(null, LIST_ID);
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
    expect(screen.getByText("Selected: null")).toBeInTheDocument();
    expect(screen.queryByText("Member header")).not.toBeInTheDocument();
    expect(screen.queryByText("Recommendations")).not.toBeInTheDocument();
  });

  it("shows a member everything", async () => {
    as({ id: "u1" }, { ...memberList, access: "viewer" });
    await show();

    expect(screen.getByText("Member header")).toBeInTheDocument();
    expect(screen.getByText("Recommendations")).toBeInTheDocument();
    expect(screen.queryByText(/^Selected/)).not.toBeInTheDocument();
  });

  it("sends someone signed out to sign in when they may not see the list", async () => {
    as(null, "notFound");
    await expect(show()).rejects.toThrow(
      `redirect /auth?redirect=%2Flists%2F${LIST_ID}`,
    );
  });

  it("tells someone signed in that it was not found", async () => {
    as({ id: "u1" }, "notFound");
    await expect(show()).rejects.toThrow("not found");
  });

  it("treats a malformed id as a missing list, without a query", async () => {
    as(null, { ...publicList, access: "anonymous" });
    await expect(show("nope")).rejects.toThrow(
      "redirect /auth?redirect=%2Flists%2Fnope",
    );
    as({ id: "u1" }, { ...memberList, access: "owner" });
    await expect(show("nope")).rejects.toThrow("not found");
    await expect(
      generateMetadata({ params: Promise.resolve({ id: "nope" }) }),
    ).resolves.toEqual({ robots: { index: false, follow: false } });

    expect(getList).not.toHaveBeenCalled();
  });

  it("does not send anyone to sign in when the list cannot be read", async () => {
    as(null, null);
    vi.mocked(getList).mockRejectedValue(new Error("connection lost"));
    await expect(show()).rejects.toThrow("connection lost");
  });
});

describe("list metadata", () => {
  const noindex = { index: false, follow: false };

  it("describes a public list, but keeps it out of search", async () => {
    as(null, { ...publicList, access: "anonymous" });
    const preview = {
      title: "Friday movie night | WatchThis",
      description: "A list by harper • 24 items",
    };
    await expect(generateMetadata({ params })).resolves.toMatchObject({
      ...preview,
      robots: noindex,
      openGraph: { ...preview, images: "/opengraph-image" },
      twitter: { ...preview, images: "/opengraph-image" },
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
