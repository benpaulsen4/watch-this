import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { PageHeading } from "./PageHeading";

/** jsdom does no layout, so says how tall the text is against its box. */
function stubTextHeight(scrollHeight: number, clientHeight: number) {
  vi.spyOn(Element.prototype, "scrollHeight", "get").mockReturnValue(
    scrollHeight,
  );
  vi.spyOn(Element.prototype, "clientHeight", "get").mockReturnValue(
    clientHeight,
  );
}

describe("PageHeading", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("titles the page, with only what it is given", () => {
    render(<PageHeading title="Discover" />);

    expect(
      screen.getByRole("heading", { level: 1, name: "Discover" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });

  it("lets the actions drop below a title that is wide on a phone", () => {
    render(<PageHeading title="Discover" />);

    // The title block is the heading's grandparent: h1 > div.min-w-0 > block.
    const block = screen.getByRole("heading").parentElement!.parentElement!;
    expect(block).toHaveClass("flex-auto", "sm:flex-1");
  });

  it("shows the way back, the facts and the actions", () => {
    render(
      <PageHeading
        title="Friday movie night"
        back={{ href: "/lists", label: "Back to My Lists" }}
        meta={<p>24 items</p>}
        actions={<button type="button">Share</button>}
      />,
    );

    expect(
      screen.getByRole("link", { name: "Back to My Lists" }),
    ).toHaveAttribute("href", "/lists");
    expect(screen.getByText("24 items")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Share" })).toBeInTheDocument();
  });

  it("offers no more of a description that fits", () => {
    stubTextHeight(48, 48);
    render(<PageHeading title="List" description="Short." />);

    expect(screen.getByText("Short.")).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("opens and closes a description that does not", async () => {
    const user = userEvent.setup();
    stubTextHeight(200, 72);
    render(<PageHeading title="List" description="Long." />);

    await user.click(screen.getByRole("button", { name: "Show more" }));
    expect(screen.getByText("Long.")).not.toHaveClass("max-md:line-clamp-3");

    await user.click(screen.getByRole("button", { name: "Show less" }));
    expect(screen.getByText("Long.")).toHaveClass("max-md:line-clamp-3");
  });

  it("closes an opened description when the text changes", async () => {
    const user = userEvent.setup();
    stubTextHeight(200, 72);
    const { rerender } = render(<PageHeading title="List" description="Old." />);
    await user.click(screen.getByRole("button", { name: "Show more" }));

    rerender(<PageHeading title="List" description="New." />);

    expect(screen.getByText("New.")).toHaveClass("max-md:line-clamp-3");
    expect(
      screen.queryByRole("button", { name: "Show less" }),
    ).not.toBeInTheDocument();
  });
});
