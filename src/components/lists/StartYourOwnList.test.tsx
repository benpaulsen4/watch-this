import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { StartYourOwnList } from "./StartYourOwnList";

const paths = ["/1.jpg", "/2.jpg", "/3.jpg", "/4.jpg", "/5.jpg", "/6.jpg"];
const posters = (container: HTMLElement) => container.querySelectorAll("img");

describe("StartYourOwnList", () => {
  it("leads to creating an account, then to their lists", () => {
    render(<StartYourOwnList posterPaths={paths} />);
    expect(
      screen.getByRole("link", { name: "Create Your Own List" }),
    ).toHaveAttribute("href", "/auth?mode=register&redirect=%2Flists");
  });

  it.each([
    [0, 0],
    [2, 0],
    [3, 3],
    [4, 4],
    [6, 5],
  ])("with %i posters fans out %i", (available, shown) => {
    const { container } = render(
      <StartYourOwnList posterPaths={paths.slice(0, available)} />,
    );
    expect(posters(container)).toHaveLength(shown);
  });

  it("puts the first poster in the middle and hides them all from screen readers", () => {
    const { container } = render(<StartYourOwnList posterPaths={paths} />);
    expect(posters(container)[2]!.src).toContain("1.jpg");
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
  });

  it("keeps the first of four posters in front", () => {
    const { container } = render(
      <StartYourOwnList posterPaths={paths.slice(0, 4)} />,
    );
    const depths = Array.from(posters(container), (img) => ({
      first: img.src.includes("1.jpg"),
      z: Number(img.parentElement!.style.zIndex),
    }));
    const front = depths.find(({ first }) => first)!;
    for (const other of depths.filter(({ first }) => !first)) {
      expect(front.z).toBeGreaterThan(other.z);
    }
  });

  it("shows two titles that share a poster", () => {
    const error = vi.spyOn(console, "error");
    const { container } = render(
      <StartYourOwnList posterPaths={["/1.jpg", "/1.jpg", "/3.jpg"]} />,
    );

    const shared = Array.from(posters(container)).filter((img) =>
      img.src.includes("1.jpg"),
    );
    expect(shared).toHaveLength(2);
    expect(error).not.toHaveBeenCalled();
    error.mockRestore();
  });
});
