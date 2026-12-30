import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { EntryPosters } from "./EntryPosters";

const paths = ["/1.jpg", "/2.jpg", "/3.jpg", "/4.jpg", "/5.jpg"];

describe("EntryPosters", () => {
  it.each([
    [0, 0],
    [1, 1],
    [2, 2],
    [3, 2],
    [4, 4],
    [5, 4],
  ])("with %i posters shows %i", (available, shown) => {
    const { container } = render(
      <EntryPosters posterPaths={paths.slice(0, available)} phone="fill" />,
    );
    expect(container.querySelectorAll("img")).toHaveLength(shown);
  });

  it("is hidden from screen readers", () => {
    render(<EntryPosters posterPaths={paths} phone="row" />);
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
  });
});
