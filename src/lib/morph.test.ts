import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { morph } from "./morph";

function poster(rect: Partial<DOMRect> = {}) {
  const el = document.createElement("div");
  el.getBoundingClientRect = () =>
    ({ top: 10, bottom: 100, left: 10, right: 100, ...rect }) as DOMRect;
  return el;
}

function stubViewTransitions(reduced = false) {
  const start = vi.fn((cb: () => void) => {
    cb();
    return { finished: Promise.resolve() } as ViewTransition;
  });
  Object.defineProperty(document, "startViewTransition", {
    value: start,
    configurable: true,
  });
  window.matchMedia = vi.fn(
    () => ({ matches: reduced }) as MediaQueryList,
  );
  return { start };
}

describe("morph", () => {
  beforeEach(() => {
    Object.defineProperty(window, "innerHeight", { value: 800, configurable: true });
    Object.defineProperty(window, "innerWidth", { value: 1200, configurable: true });
  });

  afterEach(() => {
    delete (document as { startViewTransition?: unknown }).startViewTransition;
  });

  it("runs the update directly without View Transitions support", () => {
    const update = vi.fn();
    morph(poster(), "open", update);
    expect(update).toHaveBeenCalledTimes(1);
  });

  it("runs the update directly when there is no poster", () => {
    const { start } = stubViewTransitions();
    const update = vi.fn();
    morph(null, "open", update);
    expect(update).toHaveBeenCalledTimes(1);
    expect(start).not.toHaveBeenCalled();
  });

  it("runs the update directly when motion is reduced", () => {
    const { start } = stubViewTransitions(true);
    const update = vi.fn();
    morph(poster(), "open", update);
    expect(update).toHaveBeenCalledTimes(1);
    expect(start).not.toHaveBeenCalled();
  });

  it("runs the update directly when the poster is off-screen", () => {
    const { start } = stubViewTransitions();
    const update = vi.fn();
    morph(poster({ top: 900, bottom: 1000 }), "close", update);
    expect(update).toHaveBeenCalledTimes(1);
    expect(start).not.toHaveBeenCalled();
  });

  it("names the card poster before an open and clears it in the update", async () => {
    stubViewTransitions();
    const el = poster();
    const namesSeen: string[] = [];
    const start = document.startViewTransition as unknown as ReturnType<typeof vi.fn>;
    start.mockImplementationOnce((cb: () => void) => {
      namesSeen.push(el.style.getPropertyValue("view-transition-name"));
      cb();
      namesSeen.push(el.style.getPropertyValue("view-transition-name"));
      return { finished: Promise.resolve() } as ViewTransition;
    });
    const update = vi.fn();

    morph(el, "open", update);

    expect(update).toHaveBeenCalledTimes(1);
    expect(namesSeen).toEqual(["content-poster", ""]);
  });

  it("names the card poster only after a close update, then clears it", async () => {
    stubViewTransitions();
    const el = poster();
    const namesSeen: string[] = [];
    const start = document.startViewTransition as unknown as ReturnType<typeof vi.fn>;
    start.mockImplementationOnce((cb: () => void) => {
      namesSeen.push(el.style.getPropertyValue("view-transition-name"));
      cb();
      namesSeen.push(el.style.getPropertyValue("view-transition-name"));
      return { finished: Promise.resolve() } as ViewTransition;
    });

    morph(el, "close", vi.fn());
    await Promise.resolve();
    await Promise.resolve();

    expect(namesSeen).toEqual(["", "content-poster"]);
    expect(el.style.getPropertyValue("view-transition-name")).toBe("");
  });

  it("clears the name without an unhandled rejection when the transition is skipped", async () => {
    stubViewTransitions();
    const el = poster();
    const start = document.startViewTransition as unknown as ReturnType<typeof vi.fn>;
    start.mockImplementationOnce((cb: () => void) => {
      cb();
      return { finished: Promise.reject(new Error("skipped")) } as ViewTransition;
    });

    morph(el, "close", vi.fn());
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(el.style.getPropertyValue("view-transition-name")).toBe("");
  });
});
