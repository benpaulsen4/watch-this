import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { ForYouGrid } from "./ForYouGrid";

const cards = (count: number) =>
  Array.from({ length: count }, (_, i) => <p key={i}>Card {i + 1}</p>);

describe("ForYouGrid", () => {
  // Two rows are 4, 6, 8 and 12 cards as the screen gets wider.
  it.each([
    [4, "hidden"],
    [5, "sm:hidden"],
    [7, "md:hidden"],
    [12, "xl:hidden"],
  ])("with %i cards, offers the rest unless %s", (count, className) => {
    render(<ForYouGrid>{cards(count)}</ForYouGrid>);
    const button = screen.getByText(`Show All ${count}`);
    expect(button.parentElement).toHaveClass(className);
  });

  it("offers the rest at every size with more than twelve", () => {
    render(<ForYouGrid>{cards(13)}</ForYouGrid>);
    expect(screen.getByText("Show All 13").parentElement!.className).not.toMatch(
      /hidden/,
    );
  });

  it("shows every card, then two rows again", async () => {
    const onCollapse = vi.fn();
    render(<ForYouGrid onCollapse={onCollapse}>{cards(5)}</ForYouGrid>);
    const grid = screen.getByText("Card 1").parentElement!;
    const collapsed = grid.className;
    expect(collapsed).toMatch(/nth-child/);

    await userEvent.click(screen.getByRole("button", { name: "Show All 5" }));
    expect(grid.className).not.toMatch(/nth-child/);
    expect(onCollapse).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole("button", { name: "Show Less" }));
    expect(grid).toHaveClass(collapsed);
    expect(onCollapse).toHaveBeenCalledTimes(1);
  });
});
