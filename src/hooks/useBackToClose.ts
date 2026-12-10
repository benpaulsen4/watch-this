"use client";

import { useEffect, useId, useRef } from "react";

type PopHandler = (event: PopStateEvent) => void;

const popHandlers = new Set<PopHandler>();

// Chromium runs window listeners in registration order, capture or not, so this must be added before Next's (the root layout imports this module).
if (typeof window !== "undefined") {
  window.addEventListener("popstate", (event) => {
    for (const handler of [...popHandlers]) handler(event);
  }, true);
}

/** While open, a same-URL history entry lets the back gesture close the modal instead of leaving the page. */
export function useBackToClose(isOpen: boolean, onClose: () => void) {
  const id = useId();
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  });

  useEffect(() => {
    if (!isOpen) return;

    const href = window.location.href;
    // Spread the existing state: Next.js reloads on entries without its router state.
    window.history.pushState({ ...window.history.state, wtModal: id }, "");
    let closedByBack = false;

    // Stopping the pops this hook owns keeps Next from treating them as traversals, which discard an in-flight router.refresh().
    const onPopState: PopHandler = (event) => {
      if (window.history.state?.wtModal === id) return;
      closedByBack = true;
      if (window.location.href === href) event.stopImmediatePropagation();
      onCloseRef.current();
    };
    popHandlers.add(onPopState);

    return () => {
      popHandlers.delete(onPopState);
      if (!closedByBack && window.history.state?.wtModal === id) {
        const swallow: PopHandler = (event) => {
          popHandlers.delete(swallow);
          event.stopImmediatePropagation();
        };
        popHandlers.add(swallow);
        window.history.back();
      }
    };
  }, [isOpen, id]);
}
