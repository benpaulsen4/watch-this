import { render, screen } from "@testing-library/react";
import { describe, expect,it } from "vitest";

import { ContentCardSkeleton } from "./ContentCardSkeleton";

describe("ContentCardSkeleton", () => {
  it("renders loading card with accessible label", () => {
    render(<ContentCardSkeleton />);
    const card = screen.getByLabelText("Loading content");
    expect(card).toBeInTheDocument();
    expect(card.querySelector(".aspect-2\\/3 svg")).toBeTruthy();
  });
});
