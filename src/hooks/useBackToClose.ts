"use client";

import { useEffect, useId, useRef } from "react";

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

    // Capture listeners run before Next's, which would discard an in-flight router.refresh() as a traversal.
    const onPopState = (event: PopStateEvent) => {
      if (window.history.state?.wtModal === id) return;
      closedByBack = true;
      if (window.location.href === href) event.stopImmediatePropagation();
      onCloseRef.current();
    };
    window.addEventListener("popstate", onPopState, true);

    return () => {
      window.removeEventListener("popstate", onPopState, true);
      if (!closedByBack && window.history.state?.wtModal === id) {
        window.addEventListener(
          "popstate",
          (event) => event.stopImmediatePropagation(),
          { capture: true, once: true },
        );
        window.history.back();
      }
    };
  }, [isOpen, id]);
}
