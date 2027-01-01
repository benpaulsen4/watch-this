/**
 * Throws unless `url` is a local database whose name ends in `_test`. The
 * tests empty their tables, so nothing else may be reachable from here.
 */
export function assertTestDatabaseUrl(url: string | undefined): string {
  if (!url) {
    throw new Error("Set TEST_DATABASE_URL. See docs/testing/overview.md.");
  }
  const { hostname, pathname } = new URL(url);
  const isLocal = ["localhost", "127.0.0.1"].includes(hostname);
  if (!isLocal || !pathname.endsWith("_test")) {
    throw new Error(`Refusing to run: ${hostname}${pathname} is not a test database`);
  }
  return url;
}
