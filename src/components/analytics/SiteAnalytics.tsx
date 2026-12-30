"use client";

import { Analytics } from "@vercel/analytics/next";
import { SpeedInsights } from "@vercel/speed-insights/next";

/**
 * An invite link lets whoever holds it join a list, so its token must not reach
 * analytics. It also appears encoded, in the sign-in page's `?redirect=`.
 */
export function withoutInviteToken<T extends { url: string }>(event: T): T {
  return {
    ...event,
    url: event.url.replace(/((?:\/|%2F)invite(?:\/|%2F))[\w-]+/gi, "$1[token]"),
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
