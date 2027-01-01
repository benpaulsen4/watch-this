import { describe, expect, it } from "vitest";

import { navKeyFor } from "./nav";

describe("navKeyFor", () => {
  it.each([
    ["/dashboard", "home"],
    ["/activity", "home"],
    ["/lists", "lists"],
    ["/lists/archived", "lists"],
    ["/lists/abc", "lists"],
    ["/calendar", "calendar"],
    ["/search", "discover"],
    ["/profile", "profile"],
    ["/series-finale/2026", "profile"],
    ["/help", null],
    ["/listsomething", null],
  ])("places %s under %s", (pathname, key) => {
    expect(navKeyFor(pathname)).toBe(key);
  });
});
