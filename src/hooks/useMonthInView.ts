"use client";

import { type RefObject, useEffect, useState } from "react";

/** The `data-month` of the section being read inside `ref`, or null before any is. */
export function useMonthInView(
  ref: RefObject<HTMLElement | null>,
  /** Changes whenever the sections do. */
  sections: unknown,
): string | null {
  const [month, setMonth] = useState<string | null>(null);

  useEffect(() => {
    const observer = new IntersectionObserver(
      (changes) => {
        for (const { isIntersecting, target } of changes) {
          if (isIntersecting)
            setMonth((target as HTMLElement).dataset.month ?? null);
        }
      },
      // A thin band near the top, which one section crosses at a time.
      { rootMargin: "-20% 0px -79% 0px" },
    );
    ref.current
      ?.querySelectorAll("[data-month]")
      .forEach((section) => observer.observe(section));
    return () => observer.disconnect();
  }, [ref, sections]);

  return month;
}
