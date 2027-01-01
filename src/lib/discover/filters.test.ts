import { describe, expect, it } from "vitest";

import {
  countFilters,
  type DiscoverFilters,
  NO_FILTERS,
  readFilters,
  releasedOptions,
  releasedRange,
  withType,
  writeFilters,
} from "./filters";
import { genresFor } from "./genres";

const read = (query: string) => readFilters(new URLSearchParams(query));
const write = (filters: Partial<DiscoverFilters>, from = "") =>
  writeFilters(new URLSearchParams(from), {
    ...NO_FILTERS,
    ...filters,
  }).toString();

describe("filters in the address", () => {
  const everything: DiscoverFilters = {
    type: "tv",
    genres: ["mystery", "sci-fi"],
    released: "2020s",
    services: true,
    sort: "rated",
  };
  const query =
    "type=tv&genre=mystery&genre=sci-fi&released=2020s&services=1&sort=rated";

  it("writes and reads every filter", () => {
    expect(write(everything)).toBe(query);
    expect(read(query)).toEqual(everything);
  });

  it("leaves defaults out", () => {
    expect(write({}, query)).toBe("");
    expect(read("")).toEqual(NO_FILTERS);
  });

  it("keeps other parameters", () => {
    expect(write({ type: "movie" }, "q=dune&type=tv")).toBe("q=dune&type=movie");
  });

  it.each([
    "type=books&sort=title&services=yes",
    "genre=18&genre=&released=soon",
    "released=199s",
    "released=1850",
  ])("ignores what it does not know in %s", (bad) => {
    expect(read(bad)).toEqual(NO_FILTERS);
  });

  it("ignores a genre the type lacks", () => {
    expect(read("type=tv&genre=horror")).toEqual({
      ...NO_FILTERS,
      type: "tv",
    });
  });

  it("ignores a repeated genre", () => {
    expect(read("genre=drama&genre=drama").genres).toEqual(["drama"]);
  });
});

describe("genres by type", () => {
  it("lists only what the type has", () => {
    expect(genresFor("all")).toHaveLength(20);
    expect(genresFor("tv")).not.toContain("horror");
    expect(genresFor("tv")).toContain("reality");
    expect(genresFor("movie")).not.toContain("kids");
    expect(genresFor("movie")).toContain("history");
  });

  it("drops a genre the new type lacks", () => {
    const filters: DiscoverFilters = {
      ...NO_FILTERS,
      genres: ["action", "horror"],
    };
    expect(withType(filters, "tv").genres).toEqual(["action"]);
    expect(withType(filters, "movie").genres).toEqual(["action", "horror"]);
  });
});

describe("released", () => {
  it.each([
    [2027, ["2027", "2026", "2020s", "2010s", "2000s", "1990s", "1980s", "older"]],
    [2030, ["2030", "2029", "2030s", "2020s", "2010s", "2000s", "1990s", "older"]],
  ])("offers in %i", (year, options) => {
    expect(releasedOptions(year)).toEqual(options);
  });

  it.each([
    ["2026", { from: "2026-01-01", to: "2026-12-31" }],
    ["1990s", { from: "1990-01-01", to: "1999-12-31" }],
    ["older", { to: "1979-12-31" }],
  ])("covers %s", (released, range) => {
    expect(releasedRange(released, 2027)).toEqual(range);
  });
});

it("counts each genre, and not the type", () => {
  expect(
    countFilters({
      ...NO_FILTERS,
      type: "tv",
      genres: ["drama", "war"],
      released: "older",
      services: true,
    }),
  ).toBe(4);
});
