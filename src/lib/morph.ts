import { flushSync } from "react-dom";

const NAME = "content-poster";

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

/** Morphs the card poster into the details modal's `.content-poster`, or back. Falls back to a plain update. */
export function morph(
  cardPoster: HTMLElement | null,
  direction: "open" | "close",
  update: () => void,
) {
  if (!canMorph(cardPoster)) {
    update();
    return;
  }

  const setName = (name: string) =>
    cardPoster.style.setProperty("view-transition-name", name);

  // Exactly one element may carry the name in each snapshot.
  if (direction === "open") setName(NAME);
  const transition = document.startViewTransition(() => {
    flushSync(update);
    setName(direction === "open" ? "" : NAME);
  });
  const clear = () => setName("");
  transition.finished.then(clear, clear);
}
