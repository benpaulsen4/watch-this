import { describe, expect, it } from "vitest";

import { safeRedirect } from "./safe-redirect";

describe("safeRedirect", () => {
  it.each([
    "/lists",
    "/invite/k7Qm2xVd9RtBn4Lp",
    "/lists/abc?sortOrder=descending&open=tv-95396",
    "/help/lists#sharing",
    "/search?q=100%25",
    "/%2F%2Fevil.example",
  ])("keeps %s", (path) => {
    expect(safeRedirect(path)).toBe(path);
  });

  it("uses the first of several values", () => {
    expect(safeRedirect(["/lists", "/profile"])).toBe("/lists");
  });

  it.each([
    undefined,
    null,
    "",
    "lists",
    "https://evil.example",
    "//evil.example",
    "/\\evil.example",
    "/\t/evil.example",
    "/.//evil.example",
    "/..//evil.example",
    "javascript:alert(1)",
    "%2Flists",
  ])("falls back to the dashboard for %j", (value) => {
    expect(safeRedirect(value)).toBe("/dashboard");
  });
});
