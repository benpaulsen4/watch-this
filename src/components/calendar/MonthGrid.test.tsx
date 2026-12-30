import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import React from "react";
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

  it("scrolls to a day reached by arrow key, not to one it moves to itself", async () => {
    const { element, rerender } = setup();
    day(/10.*nothing out/).focus();
    const focus = vi.spyOn(HTMLElement.prototype, "focus");

    await userEvent.keyboard("{ArrowDown}");
    expect(focus).toHaveBeenLastCalledWith({ preventScroll: false });

    // Following the agenda, then clamped to the last month.
    rerender(React.cloneElement(element, { month: "2027-02" }));
    expect(focus).toHaveBeenLastCalledWith({ preventScroll: true });
    focus.mockClear();
    rerender(
      React.cloneElement(element, { month: "2027-02", lastMonth: "2027-01" }),
    );
    expect(focus).toHaveBeenLastCalledWith({ preventScroll: true });
    focus.mockRestore();
  });

  it("shows the month a pick lands in", async () => {
    const { onPick } = setup();
    onPick.mockReturnValue("2027-02-01");
    await userEvent.click(day(/8.*, 1 release$/));
    expect(screen.getByRole("grid")).toHaveAccessibleName(/February 2027/);
    expect(day(/\b1\b.*nothing out|February 1,/)).toHaveFocus();
  });

  it("stops at the first and last months, keeping focus", async () => {
    setup();
    const previous = screen.getByRole("button", { name: "Previous month" });
    const next = screen.getByRole("button", { name: "Next month" });

    await userEvent.click(previous);
    expect(screen.getByRole("grid")).toHaveAccessibleName(/December 2026/);
    expect(previous).toHaveAttribute("aria-disabled", "true");
    expect(previous).toHaveFocus();
    await userEvent.click(next);
    await userEvent.click(next);
    expect(next).toHaveAttribute("aria-disabled", "true");
    expect(next).toHaveFocus();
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

  it("ignores a press on a button that is at its end", async () => {
    setup({ firstMonth: "2027-01" });
    await userEvent.click(day(/\b20\b.*nothing out/));
    await userEvent.click(
      screen.getByRole("button", { name: "Previous month" }),
    );
    expect(day(/\b20\b.*nothing out/)).toHaveAttribute("tabindex", "0");
  });

  it("moves into a range that shrinks past the month shown", async () => {
    const { rerender, element } = setup();
    await userEvent.click(screen.getByRole("button", { name: "Next month" }));
    rerender(React.cloneElement(element, { lastMonth: "2027-01" }));

    expect(screen.getByRole("grid")).toHaveAccessibleName(/January 2027/);
    day(/10.*nothing out/).focus();
    await userEvent.keyboard("{ArrowRight}");
    expect(document.activeElement).toHaveAttribute("data-day", "2027-01-11");
  });

  it("does not follow a month outside the range", () => {
    const { rerender, element } = setup();
    rerender(React.cloneElement(element, { month: "2027-05" }));
    expect(screen.getByRole("grid")).toHaveAccessibleName(/February 2027/);
  });

  it("keeps focus on a day when it follows the month being read", () => {
    const { rerender, element } = setup();
    day(/10.*nothing out/).focus();
    rerender(React.cloneElement(element, { month: "2027-02" }));
    expect(document.activeElement).toHaveAttribute("data-day", "2027-02-01");
  });

  it("does not take focus back once it has left", () => {
    const { rerender, element } = setup();
    day(/10.*nothing out/).focus();
    day(/10.*nothing out/).blur();
    rerender(React.cloneElement(element, { month: "2027-02" }));
    expect(document.body).toHaveFocus();
  });

  it.each(["altKey", "ctrlKey", "metaKey"])(
    "leaves arrow keys held with %s to the browser",
    (modifier) => {
      setup();
      const start = day(/10.*nothing out/);
      start.focus();
      const unhandled = fireEvent.keyDown(start, {
        key: "ArrowRight",
        [modifier]: true,
      });
      expect(unhandled).toBe(true);
      expect(start).toHaveFocus();
    },
  );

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
