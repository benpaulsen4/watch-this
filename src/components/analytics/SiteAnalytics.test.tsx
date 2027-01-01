import { render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { SiteAnalytics, withoutTokens } from "./SiteAnalytics";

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

describe("withoutTokens", () => {
  it.each([
    [`/invite/${TOKEN}`, "/invite/[token]"],
    [`/invite/${TOKEN}?utm=x`, "/invite/[token]?utm=x"],
    [
      `/auth?mode=register&redirect=%2Finvite%2F${TOKEN}`,
      "/auth?mode=register&redirect=%2Finvite%2F[token]",
    ],
    [`/auth?redirect=/invite/${TOKEN}`, "/auth?redirect=/invite/[token]"],
    [
      `/auth?redirect=%2finvite%2f${TOKEN}`,
      "/auth?redirect=%2finvite%2f[token]",
    ],
    [
      `/auth?redirect=%252Finvite%252F${TOKEN}`,
      "/auth?redirect=%252Finvite%252F[token]",
    ],
    [`/invite//${TOKEN}`, "/invite//[token]"],
    [
      `/auth?redirect=%2Finvite%2F%2F${TOKEN}`,
      "/auth?redirect=%2Finvite%2F%2F[token]",
    ],
    ["/invite/%41bc-123_abcdefghijklmn", "/invite/[token]"],
    ["/invite/A%62c-123_abcdefghijklmn", "/invite/[token]"],
    [
      "/auth?redirect=%252Finvite%252FA%252562c-123",
      "/auth?redirect=%252Finvite%252F[token]",
    ],
    [`/invite/${TOKEN}/extra`, "/invite/[token]/extra"],
    [`/invite/${TOKEN}#top`, "/invite/[token]#top"],
    [
      `/auth?redirect=/invite/${TOKEN}&mode=register`,
      "/auth?redirect=/invite/[token]&mode=register",
    ],
    [
      `/auth?redirect=%2Finvite%2F${TOKEN}&mode=register`,
      "/auth?redirect=%2Finvite%2F[token]&mode=register",
    ],
    [
      `/auth?redirect=%2Finvite%2F${TOKEN}%2Fextra`,
      "/auth?redirect=%2Finvite%2F[token]%2Fextra",
    ],
    [
      `/auth?redirect=%2Finvite%2F${TOKEN}%3Futm%3Dx%26a%3Db`,
      "/auth?redirect=%2Finvite%2F[token]%3Futm%3Dx%26a%3Db",
    ],
    [
      `/auth?redirect=%2Finvite%2F${TOKEN}%23top`,
      "/auth?redirect=%2Finvite%2F[token]%23top",
    ],
    [
      `/auth?redirect=%2Finvite%2F${TOKEN}%26a%3Db`,
      "/auth?redirect=%2Finvite%2F[token]%26a%3Db",
    ],
    [
      `/auth?redirect=%252Finvite%252F${TOKEN}%253Futm`,
      "/auth?redirect=%252Finvite%252F[token]%253Futm",
    ],
    ["/auth/claim?token=eyJh.eyJz.c2ln", "/auth/claim?token=[token]"],
    ["/auth/claim?a=b&token=eyJh.eyJz#x", "/auth/claim?a=b&token=[token]#x"],
    ["/lists/abc", "/lists/abc"],
  ])("turns %s into %s", (path, expected) => {
    expect(withoutTokens({ type: "pageview", url: site + path })).toEqual({
      type: "pageview",
      url: site + expected,
    });
  });

  it("is given to both products", () => {
    render(<SiteAnalytics />);
    expect(sent.props.map(({ beforeSend }) => beforeSend)).toEqual([
      withoutTokens,
      withoutTokens,
    ]);
  });
});
