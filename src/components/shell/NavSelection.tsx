"use client";

import { createContext, useContext, useEffect } from "react";

import type { NavKey } from "./nav";

/** Undefined leaves the choice to the path. */
export type Selection = NavKey | null | undefined;

export const NavSelectionContext = createContext<(selected: Selection) => void>(
  () => {},
);

/** Lets a page choose its navigation item, which is otherwise worked out from the path. */
export function NavSelection({ selected }: { selected: NavKey | null }) {
  const select = useContext(NavSelectionContext);

  useEffect(() => {
    select(selected);
    return () => select(undefined);
  }, [select, selected]);

  return null;
}
