import { describe, expect, it } from "vitest";

import { assertTestDatabaseUrl } from "./test-database";

describe("assertTestDatabaseUrl", () => {
  it("accepts a local test database", () => {
    const url = "postgresql://t:t@localhost:5440/watchthis_test";
    expect(assertTestDatabaseUrl(url)).toBe(url);
  });

  it.each([
    [undefined],
    ["postgresql://t:t@db.example.com/watchthis_test"],
    ["postgresql://t:t@localhost:5432/watchthis"],
  ])("refuses %s", (url) => {
    expect(() => assertTestDatabaseUrl(url)).toThrow();
  });
});
