import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { morph } from "./morph";

function card(rect: Partial<DOMRect> = {}) {
  const el = document.createElement("div");
  el.innerHTML = '<div data-morph="poster"></div><h3 data-morph="title"></h3>';
  el.getBoundingClientRect = () =>
    ({ top: 10, bottom: 100, left: 10, right: 100, ...rect }) as DOMRect;
  return el;
}

function names(el: HTMLElement) {
  return [el, ...el.querySelectorAll<HTMLElement>("[data-morph]")]
    .map((part) => part.style.getPropertyValue("view-transition-name"))
    .join(",");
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
    morph(card(), "open", update);
    expect(update).toHaveBeenCalledTimes(1);
  });

  it("runs the update directly when there is no card", () => {
    const { start } = stubViewTransitions();
    const update = vi.fn();
    morph(null, "open", update);
    expect(update).toHaveBeenCalledTimes(1);
    expect(start).not.toHaveBeenCalled();
  });

  it("runs the update directly when motion is reduced", () => {
    const { start } = stubViewTransitions(true);
    const update = vi.fn();
    morph(card(), "open", update);
    expect(update).toHaveBeenCalledTimes(1);
    expect(start).not.toHaveBeenCalled();
  });

  it("runs the update directly when the card is off-screen", () => {
    const { start } = stubViewTransitions();
    const update = vi.fn();
    morph(card({ top: 900, bottom: 1000 }), "close", update);
    expect(update).toHaveBeenCalledTimes(1);
    expect(start).not.toHaveBeenCalled();
  });

  it("names the card, poster and title before an open and clears them in the update", async () => {
    stubViewTransitions();
    const el = card();
    const namesSeen: string[] = [];
    const start = document.startViewTransition as unknown as ReturnType<typeof vi.fn>;
    start.mockImplementationOnce((cb: () => void) => {
      namesSeen.push(names(el));
      cb();
      namesSeen.push(names(el));
      return { finished: Promise.resolve() } as ViewTransition;
    });
    const update = vi.fn();

    morph(el, "open", update);

    expect(update).toHaveBeenCalledTimes(1);
    expect(namesSeen).toEqual([
      "content-card,content-poster,content-title",
      ",,",
    ]);
  });

  it("names the parts only after a close update, then clears them and the morphing flag", async () => {
    stubViewTransitions();
    const el = card();
    const namesSeen: string[] = [];
    const flagSeen: boolean[] = [];
    const start = document.startViewTransition as unknown as ReturnType<typeof vi.fn>;
    start.mockImplementationOnce((cb: () => void) => {
      namesSeen.push(names(el));
      flagSeen.push(document.documentElement.classList.contains("morphing"));
      cb();
      namesSeen.push(names(el));
      return { finished: Promise.resolve() } as ViewTransition;
    });

    morph(el, "close", vi.fn());
    await Promise.resolve();
    await Promise.resolve();

    expect(namesSeen).toEqual([",,", "content-card,content-poster,content-title"]);
    expect(flagSeen).toEqual([true]);
    expect(names(el)).toBe(",,");
    expect(document.documentElement.classList.contains("morphing")).toBe(false);
  });

  it("clears the names without an unhandled rejection when the transition is skipped", async () => {
    stubViewTransitions();
    const el = card();
    const start = document.startViewTransition as unknown as ReturnType<typeof vi.fn>;
    start.mockImplementationOnce((cb: () => void) => {
      cb();
      return { finished: Promise.reject(new Error("skipped")) } as ViewTransition;
    });

    morph(el, "close", vi.fn());
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(names(el)).toBe(",,");
  });

  it("keeps the morphing flag while a newer morph is still running", async () => {
    stubViewTransitions();
    const start = document.startViewTransition as unknown as ReturnType<typeof vi.fn>;
    let finishSecond!: () => void;
    start.mockImplementationOnce((cb: () => void) => {
      cb();
      return { finished: Promise.resolve() } as ViewTransition;
    });
    start.mockImplementationOnce((cb: () => void) => {
      cb();
      return {
        finished: new Promise<void>((resolve) => (finishSecond = resolve)),
      } as ViewTransition;
    });

    morph(card(), "open", vi.fn());
    morph(card(), "close", vi.fn());
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(document.documentElement.classList.contains("morphing")).toBe(true);
    finishSecond();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(document.documentElement.classList.contains("morphing")).toBe(false);
  });
});
