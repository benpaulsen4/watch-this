import { describe, expect, it } from "vitest";

import { formatReleaseYear } from "./utils";

describe("formatReleaseYear", () => {
  it("gives the year of a release", () => {
    expect(formatReleaseYear("2024-03-01")).toBe("2024");
  });

  it.each(["1970-01-01T00:00:00.000Z", "not a date"])(
    "says TBA for %s",
    (releaseDate) => {
      expect(formatReleaseYear(releaseDate)).toBe("TBA");
    },
  );
});
