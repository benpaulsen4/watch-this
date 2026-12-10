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

    // Spread the existing state: Next.js reloads on entries without its router state.
    window.history.pushState({ ...window.history.state, wtModal: id }, "");
    let closedByBack = false;

    const onPopState = () => {
      if (window.history.state?.wtModal === id) return;
      closedByBack = true;
      onCloseRef.current();
    };
    window.addEventListener("popstate", onPopState);

    return () => {
      window.removeEventListener("popstate", onPopState);
      if (!closedByBack && window.history.state?.wtModal === id) {
        window.history.back();
      }
    };
  }, [isOpen, id]);
}
