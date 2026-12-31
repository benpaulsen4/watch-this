"use client";

import { Analytics } from "@vercel/analytics/next";
import { SpeedInsights } from "@vercel/speed-insights/next";

// A `%` can itself be encoded, any number of times.
const SLASH = String.raw`(?:\/|%(?:25)*2F)`;
// The token ends at a `/`, `?`, `#` or `&`, encoded or not. Any other escape is
// part of it.
const TOKEN = String.raw`(?:(?!%(?:25)*(?:2F|3F|23|26))[^/?#&])+`;
const INVITE_TOKEN = new RegExp(`(${SLASH}invite${SLASH}+)${TOKEN}`, "gi");

/**
 * An invite link lets whoever holds it join a list, so its token must not reach
 * analytics. It also appears encoded, in the sign-in page's `?redirect=`.
 */
export function withoutInviteToken<T extends { url: string }>(event: T): T {
  return {
    ...event,
    url: event.url.replace(INVITE_TOKEN, "$1[token]"),
  };
}

// A client component, because a server one cannot pass a function to these.
export function SiteAnalytics() {
  return (
    <>
      <Analytics beforeSend={withoutInviteToken} />
      <SpeedInsights beforeSend={withoutInviteToken} />
    </>
  );
}
