import { render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { SiteAnalytics, withoutInviteToken } from "./SiteAnalytics";

const sent = vi.hoisted(() => ({ props: [] as Record<string, unknown>[] }));
vi.mock("@vercel/analytics/next", () => ({
  Analytics: (props: Record<string, unknown>) => {
    sent.props.push(props);
    return null;
  },
}));
vi.mock("@vercel/speed-insights/next", () => ({
  SpeedInsights: (props: Record<string, unknown>) => {
    sent.props.push(props);
    return null;
  },
}));

const TOKEN = "Abc-123_abcdefghijklmn";
const site = "https://watch.test";

describe("withoutInviteToken", () => {
  it.each([
    [`/invite/${TOKEN}`, "/invite/[token]"],
    [`/invite/${TOKEN}?utm=x`, "/invite/[token]?utm=x"],
    [
      `/auth?mode=register&redirect=%2Finvite%2F${TOKEN}`,
      "/auth?mode=register&redirect=%2Finvite%2F[token]",
    ],
    [`/auth?redirect=/invite/${TOKEN}`, "/auth?redirect=/invite/[token]"],
    ["/lists/abc", "/lists/abc"],
  ])("turns %s into %s", (path, expected) => {
    expect(withoutInviteToken({ type: "pageview", url: site + path })).toEqual({
      type: "pageview",
      url: site + expected,
    });
  });

  it("is given to both products", () => {
    render(<SiteAnalytics />);
    expect(sent.props.map(({ beforeSend }) => beforeSend)).toEqual([
      withoutInviteToken,
      withoutInviteToken,
    ]);
  });
});
