import { fireEvent,render, screen } from "@testing-library/react";
import { afterEach, describe, expect,it, vi } from "vitest";

import { ProfileImage } from "@/components/ui/ProfileImage";

describe("ProfileImage", () => {
  it("renders fallback letter when no src", () => {
    render(<ProfileImage username="alice" />);
    expect(screen.getByText("A")).toBeInTheDocument();
  });

  it("shows image after load", () => {
    render(<ProfileImage username="alice" src="https://example.com/a.jpg" />);
    const img = screen.getByRole("img");
    expect(img).toHaveAttribute("alt", "alice's profile picture");
    // simulate image load
    fireEvent.load(img);
    expect(img.className).toMatch(/opacity-100/);
  });

  it("shows fallback when image errors", () => {
    render(<ProfileImage username="bob" src="https://example.com/b.jpg" />);
    const img = screen.getByRole("img");
    fireEvent.error(img);
    expect(screen.getByText("B")).toBeInTheDocument();
  });

  // The load or error event can fire before React is listening for it.
  describe("when the picture settled before mounting", () => {
    const settled = (complete: boolean, naturalWidth: number) => {
      const image = HTMLImageElement.prototype;
      vi.spyOn(image, "complete", "get").mockReturnValue(complete);
      vi.spyOn(image, "naturalWidth", "get").mockReturnValue(naturalWidth);
      render(<ProfileImage username="cleo" src="https://example.com/c.jpg" />);
    };

    afterEach(() => {
      vi.restoreAllMocks();
    });

    it("shows a picture that has loaded", () => {
      settled(true, 64);
      expect(screen.queryByText("C")).not.toBeInTheDocument();
      expect(screen.getByRole("img")).toHaveClass("opacity-100");
    });

    it("shows the fallback for a picture that has failed", () => {
      settled(true, 0);
      expect(screen.getByText("C")).toBeInTheDocument();
      expect(screen.queryByRole("img")).not.toBeInTheDocument();
    });

    it("keeps the initial over a picture still loading", () => {
      settled(false, 0);
      expect(screen.getByText("C")).toBeInTheDocument();
      expect(screen.getByRole("img")).toHaveClass("opacity-0");
    });
  });
});
