const DEFAULT_TARGET = "/dashboard";
// Never requested. It only gives relative paths something to resolve against.
const BASE = "http://local.invalid";

/**
 * The `?redirect=` target to send someone to after signing in, limited to paths
 * on this site. Pass the value as read from the query, already decoded once.
 */
export function safeRedirect(value: unknown): string {
  const raw = Array.isArray(value) ? value[0] : value;
  if (typeof raw !== "string" || !raw.startsWith("/")) return DEFAULT_TARGET;

  let url: URL;
  try {
    url = new URL(raw, BASE);
  } catch {
    return DEFAULT_TARGET;
  }
  if (url.origin !== BASE) return DEFAULT_TARGET;

  // "/.//host" resolves on this origin but to the path "//host", which a
  // browser would follow to another site.
  const target = url.pathname + url.search + url.hash;
  return target.startsWith("//") ? DEFAULT_TARGET : target;
}
