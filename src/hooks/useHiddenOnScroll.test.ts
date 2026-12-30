import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useHiddenOnScroll } from "./useHiddenOnScroll";

function scrollTo(y: number) {
  act(() => {
    vi.stubGlobal("scrollY", y);
    window.dispatchEvent(new Event("scroll"));
  });
}

describe("useHiddenOnScroll", () => {
  beforeEach(() => {
    vi.stubGlobal("scrollY", 0);
    vi.stubGlobal("innerHeight", 800);
    vi.spyOn(document.documentElement, "scrollHeight", "get").mockReturnValue(
      2800,
    );
  });

  afterEach(() => vi.unstubAllGlobals());

  it("hides on the way down and shows as soon as scrolling turns back up", () => {
    const { result } = renderHook(() => useHiddenOnScroll());
    expect(result.current).toBe(false);

    scrollTo(300);
    expect(result.current).toBe(true);
    scrollTo(600);
    expect(result.current).toBe(true);
    scrollTo(590);
    expect(result.current).toBe(false);
  });

  it("adds up slow scrolling but ignores a wobble", () => {
    const { result } = renderHook(() => useHiddenOnScroll());
    scrollTo(300);

    scrollTo(297);
    expect(result.current).toBe(true);
    scrollTo(294);
    scrollTo(291);
    expect(result.current).toBe(false);
  });

  it("always shows at the top", () => {
    const { result } = renderHook(() => useHiddenOnScroll());
    scrollTo(300);
    scrollTo(0);
    expect(result.current).toBe(false);
    scrollTo(40);
    expect(result.current).toBe(false);
  });

  it("stays hidden when iOS bounces back from the end of the page", () => {
    const { result } = renderHook(() => useHiddenOnScroll());
    scrollTo(1990);
    scrollTo(2060);
    scrollTo(2000);
    expect(result.current).toBe(true);
  });
});
