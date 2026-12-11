import { flushSync } from "react-dom";

const PARTS = [
  ["", "content-card"],
  ["[data-morph=poster]", "content-poster"],
  ["[data-morph=title]", "content-title"],
] as const;

let latest = 0;

function canMorph(el: HTMLElement | null): el is HTMLElement {
  if (!el || typeof document.startViewTransition !== "function") return false;
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    return false;
  }
  const r = el.getBoundingClientRect();
  return (
    r.bottom > 0 &&
    r.top < window.innerHeight &&
    r.right > 0 &&
    r.left < window.innerWidth
  );
}

/**
 * Morphs a card into the details modal (its `.content-card`, `.content-poster`
 * and `.content-title`), or back. Falls back to a plain update.
 */
export function morph(
  card: HTMLElement | null,
  direction: "open" | "close",
  update: () => void,
) {
  if (!canMorph(card)) {
    update();
    return;
  }

  const parts = PARTS.flatMap(([selector, name]) => {
    const el = selector ? card.querySelector<HTMLElement>(selector) : card;
    return el ? [[el, name] as const] : [];
  });
  const setNames = (on: boolean) => {
    for (const [el, name] of parts) {
      el.style.setProperty("view-transition-name", on ? name : "");
    }
  };

  const root = document.documentElement;
  const token = ++latest;
  // Exactly one element may carry each name in each snapshot.
  if (direction === "open") setNames(true);
  root.classList.add("morphing");
  const transition = document.startViewTransition(() => {
    flushSync(update);
    setNames(direction === "close");
  });
  const done = () => {
    setNames(false);
    // A newer morph skips this one but still needs the flag.
    if (token === latest) root.classList.remove("morphing");
  };
  transition.finished.then(done, done);
}
