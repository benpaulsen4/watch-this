import "@testing-library/jest-dom";

import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";

// Cleanup after each test case
afterEach(() => {
  cleanup();
});

// jsdom lacks PointerEvent, which react-aria's useLongPress constructs.
if (
  typeof globalThis.MouseEvent !== "undefined" &&
  typeof globalThis.PointerEvent === "undefined"
) {
  class PointerEventPolyfill extends MouseEvent {
    pointerId: number;
    pointerType: string;
    constructor(type: string, init: PointerEventInit = {}) {
      super(type, init);
      this.pointerId = init.pointerId ?? 1;
      this.pointerType = init.pointerType ?? "mouse";
    }
  }
  globalThis.PointerEvent = PointerEventPolyfill as typeof PointerEvent;
}

// jsdom lacks Element.getAnimations, which react-aria's SelectionIndicator calls.
if (
  typeof Element !== "undefined" &&
  typeof Element.prototype.getAnimations === "undefined"
) {
  Element.prototype.getAnimations = () => [];
}
