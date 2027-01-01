"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { useMemo, useSyncExternalStore } from "react";

import {
  type DiscoverFilters,
  readFilters,
  writeFilters,
} from "@/lib/discover/filters";

const listeners = new Set<() => void>();

function subscribe(onChange: () => void) {
  listeners.add(onChange);
  window.addEventListener("popstate", onChange);
  return () => {
    listeners.delete(onChange);
    window.removeEventListener("popstate", onChange);
  };
}

/** Replaces the address without a request. Next follows it from a null state. */
function replaceParams(change: (params: URLSearchParams) => URLSearchParams) {
  const { pathname, search } = window.location;
  const query = change(new URLSearchParams(search)).toString();
  window.history.replaceState(null, "", query ? `${pathname}?${query}` : pathname);
  listeners.forEach((notify) => notify());
}

const setFilters = (filters: DiscoverFilters) =>
  replaceParams((params) => writeFilters(params, filters));

const setSearch = (search: string) =>
  replaceParams((params) => {
    if (search.trim()) params.set("q", search.trim());
    else params.delete("q");
    return params;
  });

/**
 * Discover's filters and search, kept in the address. They are read from it
 * directly because `useSearchParams` can lag behind a second quick change. It is
 * still used for the server's render, and once the address has moved to another
 * page, which Back does before this one is gone.
 */
export function useDiscoverFilters() {
  const params = useSearchParams();
  const pathname = usePathname();
  const address = useSyncExternalStore(
    subscribe,
    () =>
      window.location.pathname === pathname
        ? window.location.search.replace(/^\?/, "")
        : params.toString(),
    () => params.toString(),
  );

  return useMemo(() => {
    const current = new URLSearchParams(address);
    return {
      filters: readFilters(current),
      search: current.get("q")?.trim() ?? "",
      setFilters,
      setSearch,
    };
  }, [address]);
}
