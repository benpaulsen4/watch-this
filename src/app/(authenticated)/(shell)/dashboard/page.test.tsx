import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { requireUser } from "../../requireUser";
import DashboardPage from "./page";

vi.mock("../../requireUser", () => ({ requireUser: vi.fn() }));
vi.mock("@/components/content/TrendingStrip", () => ({ default: () => null }));
vi.mock("@/components/for-you/ForYou", () => ({ ForYou: () => null }));
vi.mock("@/components/activity/ActivityFeed", () => ({
  ActivityFeed: () => null,
}));
vi.mock("@/components/series-finale/SeriesFinaleBanner", () => ({
  SeriesFinaleBanner: () => null,
}));

describe("DashboardPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    (requireUser as any).mockResolvedValue({ id: "u1", username: "alice" });
  });

  it("leaves navigation to the shell and links trending to Discover", async () => {
    render(await DashboardPage());

    expect(screen.queryByRole("banner")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "View All" })).toHaveAttribute(
      "href",
      "/search",
    );
  });
});
