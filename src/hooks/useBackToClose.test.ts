import { renderHook, waitFor } from "@testing-library/react";
import { StrictMode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { afterBackToClose, useBackToClose } from "./useBackToClose";

describe("useBackToClose", () => {
  afterEach(() => {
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

  it("stays open when Strict Mode runs its effects twice", async () => {
    window.history.replaceState({}, "");
    const before = window.history.length;
    const back = vi.spyOn(window.history, "back");
    const onClose = vi.fn();
    const { rerender } = renderHook(
      ({ open }) => useBackToClose(open, onClose),
      { initialProps: { open: true }, wrapper: StrictMode },
    );

    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(back).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
    expect(window.history.length).toBe(before + 1);

    rerender({ open: false });
    await waitFor(() => expect(window.history.state?.wtModal).toBeUndefined());
    expect(back).toHaveBeenCalledTimes(1);
  });

  it("removes its entry once when closed from the UI", async () => {
    const back = vi.spyOn(window.history, "back");
    const onClose = vi.fn();
    const { rerender } = renderHook(
      ({ open }) => useBackToClose(open, onClose),
      { initialProps: { open: true } },
    );

    rerender({ open: false });

    await waitFor(() => expect(back).toHaveBeenCalledTimes(1));
    expect(onClose).not.toHaveBeenCalled();
  });

  it.each([false, true])(
    "still removes its entry after a refresh has replaced the state (Strict Mode: %s)",
    async (reactStrictMode) => {
      const back = vi.spyOn(window.history, "back").mockImplementation(() => {});
      const { rerender } = renderHook(
        ({ open }) => useBackToClose(open, vi.fn()),
        { initialProps: { open: true }, reactStrictMode },
      );
      window.history.replaceState({ refreshed: true }, "");
      rerender({ open: false });
      await Promise.resolve();
      expect(back).toHaveBeenCalledTimes(1);
    },
  );

  it("does not go back when another entry was pushed after it", async () => {
    const back = vi.spyOn(window.history, "back");
    const { rerender } = renderHook(
      ({ open }) => useBackToClose(open, vi.fn()),
      { initialProps: { open: true } },
    );

    window.history.pushState({ navigatedAway: true }, "");
    rerender({ open: false });

    await Promise.resolve();
    expect(back).not.toHaveBeenCalled();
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

  it("removes the lower modal's entry after going back from the upper", async () => {
    const closeUpper = vi.fn(() => upper.rerender({ open: false }));
    const lower = renderHook(({ open }) => useBackToClose(open, vi.fn()), {
      initialProps: { open: true },
    });
    const upper = renderHook(({ open }) => useBackToClose(open, closeUpper), {
      initialProps: { open: true },
    });
    window.history.back();
    await waitFor(() => expect(closeUpper).toHaveBeenCalled());

    const back = vi.spyOn(window.history, "back").mockImplementation(() => {});
    lower.rerender({ open: false });
    await Promise.resolve();
    expect(back).toHaveBeenCalledTimes(1);
  });

  it("restores its entry when the close is declined", async () => {
    window.history.replaceState({}, "");
    const onClose = vi.fn();
    renderHook(() => useBackToClose(true, onClose));
    const landed: unknown[] = [];
    const record = () => landed.push(window.history.state?.wtModal);
    window.addEventListener("popstate", record);

    window.history.back();

    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    window.removeEventListener("popstate", record);
    expect(landed).toEqual([undefined]);
    await waitFor(() =>
      expect(window.history.state?.wtModal).toEqual(expect.any(String)),
    );
  });
});

describe("afterBackToClose", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    window.history.replaceState({}, "");
  });
  afterEach(() => {
    vi.useRealTimers();
    window.history.replaceState({}, "");
  });

  it("waits for the modal's history entry to go", () => {
    window.history.replaceState({ wtModal: "open" }, "");
    const callback = vi.fn();
    afterBackToClose(callback);

    vi.advanceTimersByTime(100);
    expect(callback).not.toHaveBeenCalled();
    window.history.replaceState({}, "");
    vi.advanceTimersByTime(20);
    expect(callback).toHaveBeenCalledOnce();
  });

  it("gives up on a marker left behind by a reload", () => {
    window.history.replaceState({ wtModal: "stale" }, "");
    const callback = vi.fn();
    afterBackToClose(callback);

    vi.advanceTimersByTime(450);
    expect(callback).not.toHaveBeenCalled();
    vi.advanceTimersByTime(100);
    expect(callback).toHaveBeenCalledOnce();
    vi.advanceTimersByTime(500);
    expect(callback).toHaveBeenCalledOnce();
  });
});
