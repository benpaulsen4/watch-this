import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { useHiddenOnScroll } from "@/hooks/useHiddenOnScroll";

import { TopBar } from "./TopBar";

vi.mock("@/hooks/useHiddenOnScroll", () => ({ useHiddenOnScroll: vi.fn() }));

describe("TopBar", () => {
  it("slides away on phones only, unless it holds keyboard focus", () => {
    (useHiddenOnScroll as any).mockReturnValue(false);
    const { rerender } = render(<TopBar homeHref="/" />);
    expect(screen.getByRole("banner").className).not.toContain("translate-y");

    (useHiddenOnScroll as any).mockReturnValue(true);
    rerender(<TopBar homeHref="/" />);
    expect(screen.getByRole("banner")).toHaveClass(
      "max-md:not-has-focus-visible:-translate-y-full",
    );
  });
});
