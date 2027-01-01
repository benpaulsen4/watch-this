import { render } from "@testing-library/react";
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

  it.each(["row", "fill"] as const)(
    "is hidden from screen readers in the %s layout",
    (phone) => {
      const { container } = render(
        <EntryPosters posterPaths={paths} phone={phone} />,
      );
      expect(container.firstElementChild).toHaveAttribute(
        "aria-hidden",
        "true",
      );
    },
  );

  it.each(["row", "fill"] as const)(
    "gives a single poster one narrower column from md, in the %s layout",
    (phone) => {
      const { container } = render(
        <EntryPosters posterPaths={paths.slice(0, 1)} phone={phone} />,
      );
      const grid = container.querySelector("img")!.closest(".grid");
      expect(grid).toHaveClass("md:grid-cols-1", "md:max-w-52");
      expect(grid).not.toHaveClass("md:grid-cols-2", "md:max-w-104");
    },
  );
});
