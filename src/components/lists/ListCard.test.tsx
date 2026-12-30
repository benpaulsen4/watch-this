import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import type { ListListsResponse } from "@/lib/lists/types";

import { ListCard } from "./ListCard";

// Mock next/image to a plain img for test environment
vi.mock("next/image", () => ({
  default: (props: any) => {
    // eslint-disable-next-line jsx-a11y/alt-text
    return <img {...props} />;
  },
}));

// Mock TMDB client image helper
vi.mock("@/lib/tmdb/client", () => ({
  getImageUrl: (path: string) => `http://image.test${path}`,
}));

function makeList(
  overrides: Partial<ListListsResponse> = {},
): ListListsResponse {
  return {
    id: "l1",
    name: "Weekend Picks",
    description: null,
    listType: "mixed" as any,
    isPublic: true,
    syncWatchStatus: true,
    ownerId: "u1",
    ownerUsername: "alice" as any,
    ownerProfilePictureUrl: null as any,
    createdAt: "2024-01-01T00:00:00.000Z",
    updatedAt: "2024-01-02T00:00:00.000Z",
    itemCount: 3,
    collaborators: 2,
    posterPaths: ["/a.jpg", "/b.jpg", "/c.jpg"],
    ...overrides,
  } as unknown as ListListsResponse;
}

const images = (container: HTMLElement) =>
  Array.from(container.querySelectorAll("img"));

describe("ListCard", () => {
  it("names the list and its type and size", () => {
    const { rerender } = render(<ListCard list={makeList()} />);
    expect(
      screen.getByRole("heading", { name: "Weekend Picks" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Mixed · 3 items")).toBeInTheDocument();

    rerender(<ListCard list={makeList({ listType: "tv", itemCount: 1 })} />);
    expect(screen.getByText("TV Shows · 1 item")).toBeInTheDocument();

    rerender(<ListCard list={makeList({ listType: "movies" })} />);
    expect(screen.getByText("Movies · 3 items")).toBeInTheDocument();
  });

  it("marks a list as public, synced and shared", () => {
    render(<ListCard list={makeList({ collaborators: 1 })} />);

    expect(screen.getByText("Public")).toBeInTheDocument();
    expect(screen.getByText("Sync")).toBeInTheDocument();
    expect(screen.getByText("collaborator")).toBeInTheDocument();
  });

  it("counts several collaborators in the plural", () => {
    render(<ListCard list={makeList({ collaborators: 2 })} />);

    expect(screen.getByText("collaborators")).toBeInTheDocument();
  });

  it("marks nothing on a private list of one's own", () => {
    render(
      <ListCard
        list={makeList({
          isPublic: false,
          syncWatchStatus: false,
          collaborators: 0,
        })}
      />,
    );

    expect(screen.queryByText("Public")).not.toBeInTheDocument();
    expect(screen.queryByText("Private")).not.toBeInTheDocument();
    expect(screen.queryByText("Sync")).not.toBeInTheDocument();
    expect(screen.queryByText(/collaborator/)).not.toBeInTheDocument();
  });

  it("shows four posters with nothing behind them", () => {
    const { container } = render(
      <ListCard
        list={makeList({ posterPaths: ["/a.jpg", "/b.jpg", "/c.jpg", "/d.jpg"] })}
      />,
    );

    expect(images(container)).toHaveLength(4);
    expect(screen.queryByTestId("poster-backdrop")).not.toBeInTheDocument();
  });

  it.each([1, 3])("sets %i posters over a backdrop of the same art", (count) => {
    const posterPaths = ["/a.jpg", "/b.jpg", "/c.jpg"].slice(0, count);
    render(<ListCard list={makeList({ posterPaths })} />);

    const backdrop = screen.getByTestId("poster-backdrop");
    expect(backdrop).toHaveAttribute("aria-hidden", "true");
    expect(images(backdrop)).toHaveLength(count);
    expect(images(backdrop.parentElement!)).toHaveLength(count * 2);
  });

  it("says when a list is empty", () => {
    render(<ListCard list={makeList({ posterPaths: [], itemCount: 0 })} />);
    expect(screen.getByText("Nothing here")).toBeInTheDocument();
  });

  // UI-03: opening a list was mouse-only - the card was a bare div with onClick.
  it("can be opened from the keyboard", async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    render(<ListCard list={makeList()} onClick={onClick} />);

    screen.getByRole("button", { name: "Open list Weekend Picks" }).focus();
    await user.keyboard("{Enter}");

    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("opens the list on a click", async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    render(<ListCard list={makeList()} onClick={onClick} />);

    await user.click(screen.getByRole("heading", { name: "Weekend Picks" }));

    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("describes the button with the list's facts", () => {
    render(<ListCard list={makeList()} onClick={vi.fn()} />);

    expect(
      screen.getByRole("button", { name: "Open list Weekend Picks" }),
    ).toHaveAccessibleDescription(
      /Mixed · 3 items.*Public.*Sync.*2\s*collaborators/,
    );
  });

  it("is not a button when there is nothing to open", () => {
    render(<ListCard list={makeList()} />);

    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("keeps each poster slot loading until its poster arrives", () => {
    const { container } = render(
      <ListCard
        list={makeList({ posterPaths: ["/a.jpg", "/b.jpg", "/c.jpg", "/d.jpg"] })}
      />,
    );
    const poster = images(container)[0]!;
    expect(poster.parentElement).toHaveClass("animate-pulse");

    fireEvent.load(poster);

    expect(poster.parentElement).not.toHaveClass("animate-pulse");
    expect(poster).toHaveClass("opacity-100");
  });
});
