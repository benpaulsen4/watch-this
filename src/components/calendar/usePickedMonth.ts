import { useCallback, useEffect, useRef, useState } from "react";

import { monthOf } from "./days";

/**
 * The month of the day last picked, until the reader scrolls. A jump near the
 * end of the page can leave a later month looking like the one being read.
 */
export function usePickedMonth() {
  const [month, setMonth] = useState<string | null>(null);
  // Null until the jump has happened, so its own scrolling does not count.
  const landedAt = useRef<number | null>(null);

  useEffect(() => {
    if (!month) return;
    const onScroll = () => {
      if (landedAt.current === null) return;
      if (Math.abs(window.scrollY - landedAt.current) > 2) setMonth(null);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [month]);

  const pick = useCallback((day: string) => {
    landedAt.current = null;
    setMonth(monthOf(day));
  }, []);
  const clear = useCallback(() => setMonth(null), []);
  /** Until the next `land`, scrolling is not the reader's. */
  const pause = useCallback(() => {
    landedAt.current = null;
  }, []);
  const land = useCallback(() => {
    landedAt.current = window.scrollY;
  }, []);
  /** For scrolling the page does by itself after the jump. */
  const follow = useCallback(() => {
    if (landedAt.current !== null) landedAt.current = window.scrollY;
  }, []);

  return { month, pick, clear, pause, land, follow };
}
