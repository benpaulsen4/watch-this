import { cleanup, renderHook, waitFor } from "@testing-library/react";
import type { Mock } from "vitest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useBackToClose } from "./useBackToClose";

describe("useBackToClose", () => {
  // Unmounting goes back asynchronously; let that pop land before the next test pushes.
  afterEach(async () => {
    cleanup();
    await new Promise((resolve) => setTimeout(resolve, 20));
    vi.restoreAllMocks();
  });

  it("pushes a history entry when opened, keeping existing state", () => {
    window.history.replaceState({ existing: true }, "");
    const before = window.history.length;

    renderHook(() => useBackToClose(true, vi.fn()));

    expect(window.history.length).toBe(before + 1);
    expect(window.history.state).toMatchObject({ existing: true });
    expect(window.history.state.wtModal).toEqual(expect.any(String));
  });

  it("does nothing while closed", () => {
    const before = window.history.length;
    renderHook(() => useBackToClose(false, vi.fn()));
    expect(window.history.length).toBe(before);
  });

  it("calls onClose when the user goes back", async () => {
    const onClose = vi.fn();
    renderHook(() => useBackToClose(true, onClose));

    window.history.back();

    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  });

  it("removes its entry once when closed from the UI", () => {
    const back = vi.spyOn(window.history, "back");
    const onClose = vi.fn();
    const { rerender } = renderHook(
      ({ open }) => useBackToClose(open, onClose),
      { initialProps: { open: true } },
    );

    rerender({ open: false });

    expect(back).toHaveBeenCalledTimes(1);
    expect(onClose).not.toHaveBeenCalled();
  });

  it("does not go back when another entry was pushed after it", () => {
    const back = vi.spyOn(window.history, "back");
    const { rerender } = renderHook(
      ({ open }) => useBackToClose(open, vi.fn()),
      { initialProps: { open: true } },
    );

    window.history.pushState({ navigatedAway: true }, "");
    rerender({ open: false });

    expect(back).not.toHaveBeenCalled();
  });

  describe("hiding its own pops from later listeners", () => {
    let routerPop: Mock<(event: PopStateEvent) => void>;

    // Stands in for Next's app router; capture makes jsdom order it by registration, as Chromium does on window.
    beforeEach(() => {
      routerPop = vi.fn<(event: PopStateEvent) => void>();
      window.addEventListener("popstate", routerPop, true);
    });

    afterEach(() => {
      window.removeEventListener("popstate", routerPop, true);
    });

    it("hides the back() it makes on a UI close", async () => {
      const { rerender } = renderHook(
        ({ open }) => useBackToClose(open, vi.fn()),
        { initialProps: { open: true } },
      );
      const modalState = window.history.state;

      rerender({ open: false });

      await waitFor(() => expect(window.history.state).not.toEqual(modalState));
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(routerPop).not.toHaveBeenCalled();
    });

    it("hides the back gesture that closes the modal", async () => {
      const onClose = vi.fn();
      renderHook(() => useBackToClose(true, onClose));

      window.history.back();

      await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
      expect(routerPop).not.toHaveBeenCalled();
    });

    it("closes but passes on a traversal past its page to another URL", async () => {
      window.history.pushState({}, "", "/earlier");
      window.history.pushState({}, "", "/page");
      const onClose = vi.fn();
      renderHook(() => useBackToClose(true, onClose));

      window.history.go(-2);

      await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
      expect(routerPop).toHaveBeenCalledTimes(1);
    });

    it("passes on pops it does not own", async () => {
      const { unmount } = renderHook(() => useBackToClose(true, vi.fn()));
      window.history.pushState({ navigatedAway: true }, "");
      unmount();

      window.history.back();

      await waitFor(() => expect(routerPop).toHaveBeenCalledTimes(1));
    });
  });

  it("closes only the top modal when two are stacked", async () => {
    const closeLower = vi.fn();
    const closeUpper = vi.fn();
    renderHook(() => useBackToClose(true, closeLower));
    renderHook(() => useBackToClose(true, closeUpper));

    window.history.back();

    await waitFor(() => expect(closeUpper).toHaveBeenCalledTimes(1));
    expect(closeLower).not.toHaveBeenCalled();
  });
});
