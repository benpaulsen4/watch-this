import { render, screen } from "@testing-library/react";
import { cookies } from "next/headers";
import { beforeEach,describe, expect, it, vi } from "vitest";

import { getCurrentUser } from "@/lib/auth/webauthn";
import { getListItems } from "@/lib/lists/service";

import ListItems from "./ListItems";

// Mock dependencies
vi.mock("next/headers", () => ({
  cookies: vi.fn(),
}));

vi.mock("@/lib/auth/webauthn", () => ({
  getCurrentUser: vi.fn(),
}));

vi.mock("@/lib/lists/service", () => ({
  getListItems: vi.fn(),
}));

vi.mock("./ListItemWrapper", () => ({
  ListItemWrapper: ({ content, readOnly, openFromUrl }: any) => (
    <div
      data-testid="list-item"
      data-read-only={readOnly}
      data-open-from-url={openFromUrl}
    >
      {content.title}
    </div>
  ),
}));

describe("ListItems", () => {
  const mockUser = { id: "user-1" };

  beforeEach(() => {
    vi.clearAllMocks();
    (cookies as any).mockReturnValue({
      get: () => ({ value: "session-token" }),
    });
    (getCurrentUser as any).mockResolvedValue(mockUser);
  });

  const items = [
    {
      listItemId: "list-item-1",
      createdAt: "2023-01-01",
      tmdbId: 100,
      contentType: "movie",
      title: "Movie 1",
      posterPath: "/1.jpg",
    },
    {
      listItemId: "list-item-2",
      createdAt: "2023-01-02",
      tmdbId: 101,
      contentType: "tv",
      title: "Show 1",
      posterPath: null,
    },
  ];

  it("gives a signed-out visitor read-only cards and the closing panel", async () => {
    (getCurrentUser as any).mockResolvedValue(null);
    (getListItems as any).mockResolvedValue({ items });

    render(await ListItems({ listId: "list-1", access: "anonymous" }));

    expect(getListItems).toHaveBeenCalledWith(
      null,
      "list-1",
      undefined,
      undefined,
    );
    for (const card of screen.getAllByTestId("list-item")) {
      expect(card).toHaveAttribute("data-read-only", "true");
    }
    expect(
      screen.getByRole("link", { name: "Create Your Own List" }),
    ).toBeInTheDocument();
  });

  it("gives a signed-in visitor normal cards and no panel", async () => {
    (getListItems as any).mockResolvedValue({ items });

    render(await ListItems({ listId: "list-1", access: "visitor" }));

    expect(screen.getAllByTestId("list-item")[0]).toHaveAttribute(
      "data-read-only",
      "false",
    );
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });

  it("lets every card open from the address", async () => {
    (getListItems as any).mockResolvedValue({ items });

    render(await ListItems({ listId: "list-1", access: "viewer" }));

    for (const card of screen.getAllByTestId("list-item")) {
      expect(card).toHaveAttribute("data-open-from-url", "true");
    }
  });

  it("sends no internal item ids to the browser", async () => {
    (getListItems as any).mockResolvedValue({ items });

    // Keys are part of what a server component sends, so check the elements.
    const sent = JSON.stringify(
      await ListItems({ listId: "list-1", access: "anonymous" }),
    );

    expect(sent).toContain("movie:100");
    expect(sent).not.toContain("list-item-");
  });

  it.each(["viewer", "visitor", "anonymous"] as const)(
    "offers %s nothing to add to an empty list",
    async (access) => {
      (getListItems as any).mockResolvedValue({ items: [] });

      render(await ListItems({ listId: "list-1", access }));

      expect(screen.getByText("Nothing here")).toBeInTheDocument();
      expect(screen.queryByText("Add Content")).not.toBeInTheDocument();
    },
  );

  it("renders error message if getListItems returns notFound", async () => {
    (getListItems as any).mockResolvedValue("notFound");

    // Call component function directly or render result
    const result = await ListItems({ listId: "list-1", access: "owner" });
    render(result);

    expect(screen.getByText("Error loading items")).toBeInTheDocument();
  });

  it("renders empty state when no items", async () => {
    (getListItems as any).mockResolvedValue({ items: [] });

    const result = await ListItems({ listId: "list-1", access: "owner" });
    render(result);

    expect(screen.getByText("No content found")).toBeInTheDocument();
    expect(screen.getByText("Add Content")).toBeInTheDocument();
  });

  it("offers a collaborator Add Content on an empty list", async () => {
    (getListItems as any).mockResolvedValue({ items: [] });

    render(await ListItems({ listId: "list-1", access: "collaborator" }));

    expect(screen.getByRole("link", { name: "Add Content" })).toHaveAttribute(
      "href",
      "/search",
    );
  });

  it("passes filters to getListItems", async () => {
    (getListItems as any).mockResolvedValue({ items: [] });

    await ListItems({
      listId: "list-1", access: "owner",
      watchStatus: ["planning"],
      sortOrder: "descending",
    });

    expect(getListItems).toHaveBeenCalledWith(
      "user-1",
      "list-1",
      ["planning"],
      "descending"
    );
  });
});
