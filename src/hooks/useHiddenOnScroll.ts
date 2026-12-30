"use client";

import { useEffect, useState } from "react";

/** Scrolling less than this is a wobble, not a change of direction. */
const THRESHOLD = 8;
/** Always shown this close to the top. */
const TOP = 64;

/** Whether a bar should be out of the way: after scrolling down, until scrolling up. */
export function useHiddenOnScroll() {
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    const position = () => {
      const end = document.documentElement.scrollHeight - window.innerHeight;
      // iOS bounces past both ends, and the way back is not scrolling.
      return Math.min(Math.max(window.scrollY, 0), Math.max(end, 0));
    };

    let from = position();
    const onScroll = () => {
      const now = position();
      if (now > TOP && Math.abs(now - from) < THRESHOLD) return;
      setHidden(now > TOP && now > from);
      from = now;
    };

    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return hidden;
}
