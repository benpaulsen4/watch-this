import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { PosterGrid } from "./PosterGrid";

describe("PosterGrid", () => {
  it("lays out its children", () => {
    render(
      <PosterGrid>
        <p>Card</p>
      </PosterGrid>,
    );

    expect(screen.getByText("Card").parentElement).toHaveClass("grid");
  });

  it("adds the class it is given to the grid", () => {
    const { container } = render(<PosterGrid className="mt-4" />);

    expect(container.firstElementChild).toHaveClass("grid", "mt-4");
  });

  it("draws loading cards in the same grid", () => {
    const { container, rerender } = render(<PosterGrid skeletonCount={3} />);
    expect(screen.getAllByLabelText("Loading content")).toHaveLength(3);
    const loading = container.firstElementChild!.className;

    rerender(
      <PosterGrid>
        <p>Card</p>
      </PosterGrid>,
    );

    expect(container.firstElementChild!.className).toBe(loading);
  });
});
