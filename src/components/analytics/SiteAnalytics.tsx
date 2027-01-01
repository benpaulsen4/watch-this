"use client";

import { Analytics } from "@vercel/analytics/next";
import { SpeedInsights } from "@vercel/speed-insights/next";

// A `%` can itself be encoded, any number of times.
const SLASH = String.raw`(?:\/|%(?:25)*2F)`;
// The token ends at a `/`, `?`, `#` or `&`, encoded or not. Any other escape is
// part of it.
const TOKEN = String.raw`(?:(?!%(?:25)*(?:2F|3F|23|26))[^/?#&])+`;
const INVITE_TOKEN = new RegExp(`(${SLASH}invite${SLASH}+)${TOKEN}`, "gi");

// The link that adds a passkey to an account from another device.
const CLAIM_TOKEN = /([?&]token=)[^&#]+/gi;

/**
 * Whoever holds an invite token can join a list, and whoever holds a claim token
 * can add a passkey, so neither may reach analytics. An invite's also appears
 * encoded, in the sign-in page's `?redirect=`.
 */
export function withoutTokens<T extends { url: string }>(event: T): T {
  return {
    ...event,
    url: event.url
      .replace(INVITE_TOKEN, "$1[token]")
      .replace(CLAIM_TOKEN, "$1[token]"),
  };
}

// A client component, because a server one cannot pass a function to these.
export function SiteAnalytics() {
  return (
    <>
      <Analytics beforeSend={withoutTokens} />
      <SpeedInsights beforeSend={withoutTokens} />
    </>
  );
}
