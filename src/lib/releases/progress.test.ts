import { describe, expect, it, vi } from "vitest";

import { isCaughtUp } from "./progress";

vi.mock("../db", () => ({}));

const TODAY = "2027-01-10";
const episode = (airDate: string | null, watched = false) => ({
  airDate,
  watched,
});

describe("isCaughtUp", () => {
  it.each([
    ["every aired episode is ticked and another is due", [episode("2027-01-03", true), episode("2027-01-17")], true],
    ["an aired episode is not ticked", [episode("2027-01-03"), episode("2027-01-17")], false],
    ["one airs today", [episode("2027-01-10"), episode("2027-01-17")], false],
    ["nothing more is dated", [episode("2027-01-03", true), episode(null)], false],
    ["the show has yet to start", [episode("2027-01-17")], true],
    ["nothing is stored", [], false],
  ])("when %s", (_, episodes, caughtUp) => {
    expect(isCaughtUp(episodes, TODAY)).toBe(caughtUp);
  });
});
