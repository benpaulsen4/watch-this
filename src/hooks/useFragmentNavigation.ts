"use client";

import { useReducer, useSyncExternalStore } from "react";

interface UseFragmentNavigationOptions<T extends string> {
  defaultTab: T;
  validTabs: T[];
}

interface UseFragmentNavigationReturn<T extends string> {
  activeTab: T;
  setActiveTab: (tab: T) => void;
}

function subscribeToPopstate(onChange: () => void) {
  window.addEventListener("popstate", onChange);
  return () => window.removeEventListener("popstate", onChange);
}

/** The open tab, kept in the URL's fragment. */
export function useFragmentNavigation<T extends string>({
  defaultTab,
  validTabs,
}: UseFragmentNavigationOptions<T>): UseFragmentNavigationReturn<T> {
  const [, rerender] = useReducer((count: number) => count + 1, 0);

  const activeTab = useSyncExternalStore(
    subscribeToPopstate,
    () => {
      const fragment = window.location.hash.slice(1);
      return validTabs.find((tab) => tab === fragment) ?? defaultTab;
    },
    // The server never sees the fragment, so hydration starts on the default.
    () => defaultTab,
  );

  const setActiveTab = (tab: T) => {
    const { pathname, search } = window.location;
    const fragment = tab === defaultTab ? "" : `#${tab}`;
    window.history.replaceState(null, "", `${pathname}${search}${fragment}`);
    // replaceState fires no popstate.
    rerender();
  };

  return { activeTab, setActiveTab };
}
