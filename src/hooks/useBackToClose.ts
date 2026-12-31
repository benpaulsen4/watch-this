"use client";

import { useEffect, useId, useRef } from "react";

/** While open, a same-URL history entry lets the back gesture close the modal instead of leaving the page. */
export function useBackToClose(isOpen: boolean, onClose: () => void) {
  const id = useId();
  const onCloseRef = useRef(onClose);
  const leaving = useRef(false);

  useEffect(() => {
    onCloseRef.current = onClose;
  });

  useEffect(() => {
    if (!isOpen) return;

    const href = window.location.href;
    // Spread the existing state: Next.js reloads on entries without its router state.
    const push = () =>
      window.history.pushState({ ...window.history.state, wtModal: id }, "");
    // Strict Mode runs this twice on mount: keep the entry from the first run.
    if (leaving.current) leaving.current = false;
    else push();
    let closedByBack = false;
    let cleanedUp = false;

    const onPopState = () => {
      if (window.history.state?.wtModal === id) return;
      closedByBack = true;
      onCloseRef.current();
      // A close the modal declines (e.g. mid-save) gets its entry back.
      setTimeout(() => {
        if (!cleanedUp && window.location.href === href) {
          closedByBack = false;
          push();
        }
      });
    };
    window.addEventListener("popstate", onPopState);

    return () => {
      cleanedUp = true;
      window.removeEventListener("popstate", onPopState);
      if (closedByBack || window.history.state?.wtModal !== id) return;
      // Going back at once would close the modal Strict Mode is about to reopen.
      leaving.current = true;
      queueMicrotask(() => {
        if (!leaving.current) return;
        leaving.current = false;
        if (window.history.state?.wtModal === id) window.history.back();
      });
    };
  }, [isOpen, id]);
}

/**
 * Runs `callback` once a closing modal's history entry is gone. The browser
 * restores the scroll position on the way out, undoing any scroll made sooner.
 */
export function afterBackToClose(callback: () => void) {
  // A reload with a modal open leaves a marker that never goes.
  const giveUpAt = performance.now() + 500;
  const wait = () =>
    requestAnimationFrame(() => {
      if (window.history.state?.wtModal && performance.now() < giveUpAt) wait();
      else callback();
    });
  wait();
}
