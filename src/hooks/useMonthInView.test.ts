import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useMonthInView } from "./useMonthInView";

describe("useMonthInView", () => {
  let notify: (changes: Partial<IntersectionObserverEntry>[]) => void;
  const observe = vi.fn();
  const disconnect = vi.fn();

  beforeEach(() => {
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        observe = observe;
        disconnect = disconnect;
        constructor(callback: any) {
          notify = callback;
        }
      },
    );
  });
  afterEach(() => vi.unstubAllGlobals());

  it("reports the section crossing the band and re-observes new ones", () => {
    const root = document.createElement("div");
    root.innerHTML =
      '<section data-month="2027-01"></section><section data-month="2027-02"></section>';
    const [january, february] = root.children;
    const ref = { current: root };

    const { result, rerender } = renderHook(
      ({ sections }) => useMonthInView(ref, sections),
      { initialProps: { sections: 1 } },
    );
    expect(result.current).toBeNull();
    expect(observe).toHaveBeenCalledTimes(2);

    act(() =>
      notify([
        { isIntersecting: false, target: january },
        { isIntersecting: true, target: february },
      ]),
    );
    expect(result.current).toBe("2027-02");

    rerender({ sections: 2 });
    expect(disconnect).toHaveBeenCalled();
    expect(observe).toHaveBeenCalledTimes(4);
  });
});
