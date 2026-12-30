"use client";

import { type RefObject, useSyncExternalStore } from "react";

function subscribe(onChange: () => void) {
  window.addEventListener("scroll", onChange, { passive: true });
  window.addEventListener("resize", onChange);
  return () => {
    window.removeEventListener("scroll", onChange);
    window.removeEventListener("resize", onChange);
  };
}

function readMonth(root: HTMLElement | null): string | null {
  const sections = [
    ...(root?.querySelectorAll<HTMLElement>("[data-month]") ?? []),
  ];
  const line = window.innerHeight * 0.25;
  const current = isScrolledToEnd()
    ? sections.at(-1)
    : (sections.findLast((s) => s.getBoundingClientRect().top <= line) ??
      sections[0]);
  return current?.dataset.month ?? null;
}

// A short last section never reaches the line, so the end of the page counts.
function isScrolledToEnd() {
  const max = document.documentElement.scrollHeight - window.innerHeight;
  // Zoomed pages can stop a fraction of a pixel short.
  return max > 0 && window.scrollY >= max - 2;
}

/** The `data-month` of the section being read inside `ref`, or null if it has none. */
export function useMonthInView(
  ref: RefObject<HTMLElement | null>,
): string | null {
  return useSyncExternalStore(
    subscribe,
    () => readMonth(ref.current),
    () => null,
  );
}
