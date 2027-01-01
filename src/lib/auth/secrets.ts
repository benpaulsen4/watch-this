import { timingSafeEqual } from "node:crypto";

/**
 * Compares secrets in constant time. On a length mismatch it still runs a
 * comparison, so timing says nothing about where the two differ.
 */
export function secretsMatch(provided: string, expected: string): boolean {
  const providedBuf = Buffer.from(provided, "utf8");
  const expectedBuf = Buffer.from(expected, "utf8");
  if (providedBuf.length !== expectedBuf.length) {
    timingSafeEqual(expectedBuf, expectedBuf);
    return false;
  }
  return timingSafeEqual(providedBuf, expectedBuf);
}
