import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import type { MovieEntry } from "@/lib/calendar/types";

import { MonthGrid } from "./MonthGrid";

const movie: MovieEntry = {
  kind: "movie",
  tmdbId: 5,
  date: "2027-01-08",
  tags: [],
  watched: false,
};

function setup(props: Partial<React.ComponentProps<typeof MonthGrid>> = {}) {
  const onPick = vi.fn();
  const element = (
    <MonthGrid
      entries={[movie]}
      today="2027-01-10"
      firstMonth="2026-12"
      lastMonth="2027-02"
      month="2027-01"
      onPick={onPick}
      {...props}
    />
  );
  return { onPick, element, ...render(element) };
}

const day = (name: RegExp) => screen.getByRole("button", { name });

describe("MonthGrid", () => {
  it("names each day with what is out on it", async () => {
    const { onPick } = setup();
    expect(day(/January 9\b.*nothing out|\b9 January.*nothing out/)).toBeVisible();
    expect(day(/10.*nothing out/)).toHaveAttribute("aria-current", "date");

    await userEvent.click(day(/8.*, 1 release$/));
    expect(onPick).toHaveBeenCalledWith("2027-01-08");
  });

  it("stops at the first and last months", async () => {
    setup();
    const previous = screen.getByRole("button", { name: "Previous month" });
    const next = screen.getByRole("button", { name: "Next month" });

    await userEvent.click(previous);
    expect(screen.getByRole("grid")).toHaveAccessibleName(/December 2026/);
    expect(previous).toBeDisabled();
    await userEvent.click(next);
    await userEvent.click(next);
    expect(next).toBeDisabled();
  });

  it("has one tab stop, moved by the arrow keys across months", async () => {
    const { container } = setup();
    expect(container.querySelectorAll('[data-day][tabindex="0"]')).toHaveLength(1);

    day(/10.*nothing out/).focus();
    await userEvent.keyboard("{ArrowRight}");
    expect(document.activeElement).toHaveAttribute("data-day", "2027-01-11");
    await userEvent.keyboard("{ArrowUp}{ArrowUp}");
    expect(document.activeElement).toHaveAttribute("data-day", "2026-12-28");
    await userEvent.keyboard("{ArrowDown}{ArrowDown}{ArrowDown}{ArrowDown}");
    expect(document.activeElement).toHaveAttribute("data-day", "2027-01-25");
  });

  it("does not arrow past the range", async () => {
    setup({ firstMonth: "2027-01", today: "2027-01-01" });
    day(/\b1\b.*nothing out/).focus();
    await userEvent.keyboard("{ArrowLeft}");
    expect(document.activeElement).toHaveAttribute("data-day", "2027-01-01");
  });

  it("follows the month being read", () => {
    const { rerender, onPick } = setup();
    rerender(
      <MonthGrid
        entries={[movie]}
        today="2027-01-10"
        firstMonth="2026-12"
        lastMonth="2027-02"
        month="2027-02"
        onPick={onPick}
      />,
    );
    expect(screen.getByRole("grid")).toHaveAccessibleName(/February 2027/);
  });
});
