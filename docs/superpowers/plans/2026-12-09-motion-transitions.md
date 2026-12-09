# Motion and Transitions Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the app feel more fluid. Add a card → modal poster morph, modal/popover enter and exit, sliding selection indicators, softer quick-complete feedback, content load-in, and back-gesture-to-close for modals. Replace double-tap quick-complete with long-press plus a "Mark Next" button.

**Architecture:** No animation library. The poster morph uses the browser View Transitions API through one small helper (`src/lib/morph.ts`). Enter and exit animations are Tailwind classes keyed off react-aria's `data-entering` / `data-exiting` attributes. react-aria waits for exit animations before unmounting. Sliding indicators use react-aria's `SelectionIndicator`. Back-to-close is one hook (`src/hooks/useBackToClose.ts`) that pushes a same-URL history entry while a modal is open.

**Tech Stack:** Next.js 16 (app router), React 19.2, Tailwind 4, react-aria-components (upgraded to 1.23), react-aria (`usePress`, `useLongPress`, `mergeProps`), Vitest + Testing Library (jsdom), Playwright.

**Spec:** `docs/superpowers/specs/2026-12-09-motion-transitions-design.md`

## Global Constraints

- No animation library. Use browser View Transitions, react-aria entering/exiting states, and CSS only.
- No single motion approaches 100 lines. Anything that does is cut or questioned.
- Never delay input. Motion starts on the interaction frame, and content is usable at once.
- Animate transform and opacity only. No layout properties are animated on large surfaces.
- Under `prefers-reduced-motion: reduce`, morphs are skipped (instant), scale and rise become plain fades, and opacity fades stay.
- `--duration-quick` is 150ms and `--duration-morph` is 250ms. Exits are about 30% faster than entrances.
- The button copy is exactly **"Mark Next"**. It shows for TV content only.
- Comments: one line or none. Each must add something the code does not say, and must not describe state that goes stale. Rationale belongs in commit messages.
- Commit messages end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Gates before each commit: `pnpm typecheck`, `pnpm lint:ci`, and the relevant `pnpm vitest run <path>`. Before the final push: the full `pnpm test`.

## Deviations from the spec (decided while planning)

- **The modal poster's transition name is conditional on `isOpen`**, not removed by a `[data-exiting]` CSS rule. `ContentDetailsModal` applies the `content-poster` class only while `isOpen` is true. react-aria keeps rendering the exiting modal with `isOpen === false`, so the name is gone in the same commit as the close. That is deterministic, while the CSS rule depends on react-aria setting `data-exiting` synchronously.
- **`morph()` takes a direction**, `morph(el, "open" | "close", update)`. On close, the card poster must get the name *after* the update. Otherwise the old snapshot would have two elements named `content-poster`, and the browser would skip the transition.
- **The root view-transition cross-fade is turned off.** During a morph, only the poster is snapshotted. The rest of the page shows live, so react-aria's own modal enter/exit animation plays underneath the flying poster.
- **Under reduced motion, the morph is skipped (an instant open/close)** instead of becoming a cross-fade. The modal's own fade still plays, so the result looks the same, and `morph()` stays simpler.
- **The popover entrance is a 4px downward slide + fade**, without per-placement variants. The app's only popover is the `Dropdown` select, which opens below its trigger.
- **jsdom has no `PointerEvent`.** react-aria's `useLongPress` constructs one, so `src/test/setup.ts` gains a guarded polyfill. Verified while planning: with the guard, the full suite passes (154 files, 1847 tests). Without the `MouseEvent` guard, the `@vitest-environment node` files crash.
- **The multi-select status selector changes ARIA roles.** react-aria's `ToggleButtonGroup` renders `role="toolbar"` with `aria-pressed` buttons in multiple mode, where today it is `group` with `checkbox`es. Single mode stays `radiogroup` / `radio`. Only `StatusSegmentedSelector.test.tsx` queries those roles; `src/` and `e2e/` were checked.

## File Map

| File | Change | Responsibility |
| --- | --- | --- |
| `package.json`, `pnpm-lock.yaml` | Modify | `react-aria-components` → `^1.23.0`; add `react-aria` `^3.54.0` |
| `src/test/setup.ts` | Modify | jsdom `PointerEvent` polyfill |
| `src/app/globals.css` | Modify | Motion tokens, keyframes, reduced-motion overrides, view-transition rules, `.card-in` |
| `src/components/ui/Modal.tsx` | Modify | Enter/exit classes; `useBackToClose` |
| `src/components/ui/Dropdown.tsx` | Modify | Popover enter/exit classes |
| `src/hooks/useBackToClose.ts` (+ `.test.ts`) | Create | Back gesture closes an open modal |
| `src/lib/morph.ts` (+ `.test.ts`) | Create | View-transition poster morph helper |
| `src/components/content/ContentCard.tsx` (+ test) | Modify | Tap/long-press, morph, overlay fade, poster fade-in |
| `src/components/content/ContentDetailsModal.tsx` (+ test) | Modify | Enter/exit, back-to-close, morph target, Mark Next, tab indicator |
| `src/components/content/StatusSegmentedSelector.tsx` (+ test) | Rewrite | `ToggleButtonGroup` + `SelectionIndicator` |
| `src/components/content/TrendingStrip.tsx`, `src/components/search/SearchClient.tsx`, `src/components/lists/ListItems.tsx` | Modify | Staggered card load-in |
| `e2e/series-finale/specs/95-modal-back.e2e.ts` | Create | Back gesture closes the details modal |

---

### Task 1: Upgrade react-aria and add the test polyfill

**Files:**
- Modify: `package.json`, `pnpm-lock.yaml`
- Modify: `src/test/setup.ts`

**Interfaces:**
- Produces: `react-aria-components@^1.23.0`, which exports `SelectionIndicator`. `react-aria@^3.54.0` exports `usePress`, `useLongPress` and `mergeProps`. A global `PointerEvent` exists in jsdom tests.

- [ ] **Step 1: Upgrade and add the package**

Run:
```bash
pnpm add react-aria-components@^1.23.0 react-aria@^3.54.0
```
Expected: `package.json` lists `"react-aria-components": "^1.23.0"` and `"react-aria": "^3.54.0"`.

- [ ] **Step 2: Add the PointerEvent polyfill**

Append to `src/test/setup.ts`:

```ts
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
```

- [ ] **Step 3: Run every gate**

Run: `pnpm typecheck && pnpm lint:ci && pnpm test`
Expected: all pass.

If the upgrade breaks a test or type in a way that is not a trivial fix, stop. Run `pnpm add react-aria-components@~1.13.0 react-aria@<the version that 1.13.0 depends on>` instead, and note it in the commit message. To find that version: `pnpm view react-aria-components@1.13.0 dependencies.react-aria`.

- [ ] **Step 4: Commit**

```bash
git add package.json pnpm-lock.yaml src/test/setup.ts
git commit -m "chore: upgrade react-aria-components and add react-aria

SelectionIndicator needs react-aria-components 1.13+, and usePress /
useLongPress come from react-aria. jsdom gets a PointerEvent polyfill
because useLongPress constructs one; the MouseEvent guard keeps the
node-environment test files working.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 2: Motion tokens and modal/popover enter/exit

**Files:**
- Modify: `src/app/globals.css`
- Modify: `src/components/ui/Modal.tsx:76-82`
- Modify: `src/components/content/ContentDetailsModal.tsx:161-166`
- Modify: `src/components/ui/Dropdown.tsx:25-26`

**Interfaces:**
- Produces Tailwind utilities `animate-fade-in`, `animate-fade-out`, `animate-panel-in`, `animate-panel-out` and `animate-popover-in`.
- Produces the CSS variables `--duration-quick`, `--duration-morph`, `--ease-enter` and `--ease-exit`.
- Produces the plain CSS class `.card-in`, which reads `--i` from its element.
- Produces the CSS class `.content-poster`, which carries the view-transition name.
- Later tasks use all of these.

- [ ] **Step 1: Add tokens, keyframes and rules to `globals.css`**

Insert directly after `@import "tailwindcss";`:

```css
@theme {
  --ease-enter: cubic-bezier(0.2, 0, 0, 1);
  --ease-exit: cubic-bezier(0.4, 0, 1, 1);
  --animate-fade-in: wt-fade 150ms var(--ease-enter);
  --animate-fade-out: wt-fade-out 100ms var(--ease-exit) forwards;
  --animate-panel-in: wt-panel-in 200ms var(--ease-enter);
  --animate-panel-out: wt-panel-out 150ms var(--ease-exit) forwards;
  --animate-popover-in: wt-popover-in 150ms var(--ease-enter);
}

:root {
  --duration-quick: 150ms;
  --duration-morph: 250ms;
}
```

Append to the end of the file:

```css
@keyframes wt-fade-out {
  from {
    opacity: 1;
  }
  to {
    opacity: 0;
  }
}

@keyframes wt-panel-in {
  from {
    opacity: 0;
    transform: scale(0.96);
  }
  to {
    opacity: 1;
    transform: scale(1);
  }
}

@keyframes wt-panel-out {
  from {
    opacity: 1;
    transform: scale(1);
  }
  to {
    opacity: 0;
    transform: scale(0.96);
  }
}

@keyframes wt-popover-in {
  from {
    opacity: 0;
    transform: translateY(-4px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

/* Grid cards rise in; callers set --i to the card's index. */
.card-in {
  animation: wt-rise 250ms var(--ease-enter) backwards;
  animation-delay: calc(min(var(--i, 0), 6) * 30ms);
}

/* Card → details modal poster morph (src/lib/morph.ts). */
.content-poster {
  view-transition-name: content-poster;
}

::view-transition-group(content-poster) {
  animation-duration: var(--duration-morph);
  animation-timing-function: var(--ease-enter);
}

::view-transition-old(content-poster),
::view-transition-new(content-poster) {
  height: 100%;
  object-fit: cover;
}

/* Only the poster morphs; the rest of the page stays live so modal enter/exit plays underneath. */
::view-transition-old(root) {
  display: none;
}

::view-transition-new(root) {
  animation: none;
}

@media (prefers-reduced-motion: reduce) {
  :root {
    --animate-panel-in: wt-fade 150ms var(--ease-enter);
    --animate-panel-out: wt-fade-out 100ms var(--ease-exit) forwards;
    --animate-popover-in: wt-fade 150ms var(--ease-enter);
  }

  .card-in {
    animation-name: wt-fade;
  }
}
```

- [ ] **Step 2: Animate `Modal`**

In `src/components/ui/Modal.tsx`, change the `ModalOverlay` className to:

```tsx
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 data-entering:animate-fade-in data-exiting:animate-fade-out"
```

and the `AriaModal` className to:

```tsx
      <AriaModal
        className={cn(
          modalVariants({ variant, size, className }),
          "data-entering:animate-panel-in data-exiting:animate-panel-out",
        )}
      >
```

- [ ] **Step 3: Animate `ContentDetailsModal`**

In `src/components/content/ContentDetailsModal.tsx`, change:

```tsx
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <Modal className="bg-gray-900 rounded-xl max-w-4xl w-full max-h-[90vh] shadow-2xl relative">
```

to:

```tsx
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 data-entering:animate-fade-in data-exiting:animate-fade-out"
    >
      <Modal className="bg-gray-900 rounded-xl max-w-4xl w-full max-h-[90vh] shadow-2xl relative data-entering:animate-panel-in data-exiting:animate-panel-out">
```

- [ ] **Step 4: Animate the `Dropdown` popover**

In `src/components/ui/Dropdown.tsx`, change `popoverClasses` to:

```ts
const popoverClasses =
  "w-[var(--trigger-width)] rounded-lg border border-gray-700 bg-gray-900 text-gray-100 shadow-xl shadow-black/30 overflow-hidden data-entering:animate-popover-in data-exiting:animate-fade-out";
```

- [ ] **Step 5: Verify the CSS compiles and nothing regressed**

Run: `pnpm typecheck && pnpm lint:ci && pnpm vitest run src/components/ui src/components/content`
Expected: PASS.

Then run `pnpm build` and confirm that the emitted CSS contains `.data-entering\:animate-panel-in` and `wt-panel-in`:

```bash
pnpm build && grep -l "wt-panel-in" .next/static/css/*.css .next/static/chunks/*.css 2>/dev/null | head -1
```
Expected: at least one file path is printed.

- [ ] **Step 6: Commit**

```bash
git add src/app/globals.css src/components/ui/Modal.tsx src/components/ui/Dropdown.tsx src/components/content/ContentDetailsModal.tsx
git commit -m "feat: add motion tokens and modal/popover enter and exit animations

react-aria marks overlays with data-entering/data-exiting and waits for
the exit animation before unmounting, so these are CSS only.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3: Back gesture closes modals

**Files:**
- Create: `src/hooks/useBackToClose.ts`
- Test: `src/hooks/useBackToClose.test.ts`
- Modify: `src/components/ui/Modal.tsx`
- Modify: `src/components/content/ContentDetailsModal.tsx`

**Interfaces:**
- Produces `useBackToClose(isOpen: boolean, onClose: () => void): void`.

- [ ] **Step 1: Write the failing tests**

Create `src/hooks/useBackToClose.test.ts`:

```ts
import { renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { useBackToClose } from "./useBackToClose";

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
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `pnpm vitest run src/hooks/useBackToClose.test.ts`
Expected: FAIL. The module `./useBackToClose` is not found.

- [ ] **Step 3: Implement the hook**

Create `src/hooks/useBackToClose.ts`:

```ts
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
```

The `wtModal === id` check in `onPopState` is what makes stacked modals work. Going back from the upper modal's entry lands on the lower modal's entry, so the lower modal stays open.

- [ ] **Step 4: Run the tests to verify they pass**

Run: `pnpm vitest run src/hooks/useBackToClose.test.ts`
Expected: PASS (6 tests).

- [ ] **Step 5: Wire it into both modals**

In `src/components/ui/Modal.tsx`, add the import `import { useBackToClose } from "@/hooks/useBackToClose";` and, as the first line of the `Modal` function body:

```tsx
  useBackToClose(isOpen, onClose);
```

In `src/components/content/ContentDetailsModal.tsx`, add the same import and, directly after the `useState` declarations at the top of the component:

```tsx
  useBackToClose(isOpen, onClose);
```

- [ ] **Step 6: Run the modal tests**

Run: `pnpm vitest run src/components/ui/Modal.test.tsx src/components/content src/components/lists src/components/profile`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add src/hooks/useBackToClose.ts src/hooks/useBackToClose.test.ts src/components/ui/Modal.tsx src/components/content/ContentDetailsModal.tsx
git commit -m "feat: close modals on the back gesture

An open modal pushes a same-URL history entry, so Android back, iOS
swipe-back and the browser back button close it instead of leaving the
page. A UI close removes the entry again, unless something navigated on
top of it.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4: `morph()` helper

**Files:**
- Create: `src/lib/morph.ts`
- Test: `src/lib/morph.test.ts`

**Interfaces:**
- Produces `morph(cardPoster: HTMLElement | null, direction: "open" | "close", update: () => void): void`.
- `update` must perform a React state change. `morph` runs it inside `flushSync`.
- Relies on the `.content-poster` / `content-poster` name from Task 2.

- [ ] **Step 1: Write the failing tests**

Create `src/lib/morph.test.ts`:

```ts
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
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `pnpm vitest run src/lib/morph.test.ts`
Expected: FAIL. The module `./morph` is not found.

- [ ] **Step 3: Implement**

Create `src/lib/morph.ts`:

```ts
import { flushSync } from "react-dom";

const NAME = "content-poster";

function canMorph(el: HTMLElement | null): el is HTMLElement {
  if (!el || typeof document.startViewTransition !== "function") return false;
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    return false;
  }
  const r = el.getBoundingClientRect();
  return (
    r.bottom > 0 &&
    r.top < window.innerHeight &&
    r.right > 0 &&
    r.left < window.innerWidth
  );
}

/** Morphs the card poster into the details modal's `.content-poster`, or back. Falls back to a plain update. */
export function morph(
  cardPoster: HTMLElement | null,
  direction: "open" | "close",
  update: () => void,
) {
  if (!canMorph(cardPoster)) {
    update();
    return;
  }

  const setName = (name: string) =>
    cardPoster.style.setProperty("view-transition-name", name);

  // Exactly one element may carry the name in each snapshot.
  if (direction === "open") setName(NAME);
  const transition = document.startViewTransition(() => {
    flushSync(update);
    setName(direction === "open" ? "" : NAME);
  });
  transition.finished.finally(() => setName(""));
}
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `pnpm vitest run src/lib/morph.test.ts && pnpm typecheck`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/morph.ts src/lib/morph.test.ts
git commit -m "feat: add view-transition poster morph helper

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 5: ContentCard tap, long-press, morph and feedback

**Files:**
- Modify: `src/components/content/ContentCard.tsx`
- Modify: `src/components/content/ContentDetailsModal.tsx` (poster class)
- Test: `src/components/content/ContentCard.test.tsx`

**Interfaces:**
- Consumes: `morph` from Task 4; `usePress`, `useLongPress` and `mergeProps` from `react-aria`; `.content-poster`, `animate-fade-in` and `animate-fade-out` from Task 2.
- Produces: `ContentCard` with unchanged props. A tap opens the modal straight away, and a long-press (500ms) quick-completes.

- [ ] **Step 1: Rewrite the gesture tests (failing first)**

In `src/components/content/ContentCard.test.tsx`:

1. Change the vitest import line to `import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";`.
2. Add this helper above `describe("ContentCard"`:

```tsx
function longPress(el: HTMLElement) {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  const init = { pointerType: "touch", pointerId: 1, button: 0, width: 1, height: 1 };
  fireEvent.pointerDown(el, init);
  act(() => {
    vi.advanceTimersByTime(600);
  });
  fireEvent.pointerUp(el, init);
  fireEvent.click(el, { detail: 1 });
  vi.useRealTimers();
}
```

3. Replace the test `"clears the quick-complete dismissal timer on unmount"`. Change its `await user.dblClick(screen.getByText(/Timer Movie/i));` line to:

```tsx
    longPress(screen.getByRole("button", { name: /Timer Movie, movie/i }));
```

and remove its now-unused `const user = userEvent.setup();` line.

4. Replace the test `"double click triggers quick-complete overlay and updates status"` with:

```tsx
  it("long-press quick-completes without opening the modal", async () => {
    const movie: TMDBContent = {
      tmdbId: 33,
      contentType: "movie",
      title: "Complete Movie",
      overview: "Overview",
      posterPath: null,
      backdropPath: null,
      releaseDate: "2024-01-01",
      voteAverage: 7.0,
      voteCount: 300,
      genreIds: [],
      popularity: 0,
      adult: false,
      watchStatus: "planning",
      statusUpdatedAt: null,
    };
    renderWithQuery(<ContentCard content={movie} />);

    longPress(screen.getByRole("button", { name: /Complete Movie, movie/i }));

    expect(
      await screen.findByText(/Movie marked as watched!/i),
    ).toBeInTheDocument();
    expect(screen.getByText(/Completed/i)).toBeInTheDocument();
    expect(screen.queryByRole("tab", { name: /Overview/i })).toBeNull();
    await waitFor(
      () => expect(screen.queryByText(/Movie marked as watched!/i)).toBeNull(),
      { timeout: 3500 },
    );
  });

  it("opens the modal on tap without waiting for a second tap", async () => {
    const setTimeoutSpy = vi.spyOn(global, "setTimeout");
    const user = userEvent.setup();
    const tv: TMDBContent = {
      tmdbId: 66,
      contentType: "tv",
      title: "Instant Show",
      overview: "Overview",
      posterPath: null,
      backdropPath: null,
      releaseDate: "2023-01-01",
      voteAverage: 7.1,
      voteCount: 200,
      genreIds: [],
      popularity: 0,
      adult: null,
      watchStatus: "watching",
      statusUpdatedAt: null,
    };
    renderWithQuery(<ContentCard content={tv} />);

    await user.click(screen.getByRole("button", { name: /Instant Show, TV show/i }));

    expect(screen.getByRole("tab", { name: /Overview/i })).toBeInTheDocument();
    expect(setTimeoutSpy.mock.calls.some(([, delay]) => delay === 300)).toBe(false);
  });
```

`getByRole` (sync) in the tap test is deliberate. It fails if the modal only appears after a timer.

- [ ] **Step 2: Run the tests to verify the new ones fail**

Run: `pnpm vitest run src/components/content/ContentCard.test.tsx`
Expected: FAIL on the long-press and tap tests. The other tests pass.

- [ ] **Step 3: Rewrite the card's interaction code**

In `src/components/content/ContentCard.tsx`:

Replace the imports from `react` and add the new ones:

```tsx
import { forwardRef, useEffect, useRef, useState } from "react";
import { mergeProps, useLongPress, usePress } from "react-aria";

import { api, errorMessage } from "@/lib/api/client";
import * as contentStatusApi from "@/lib/content-status/contract";
import type { WatchStatusEnum } from "@/lib/db/schema";
import * as episodesApi from "@/lib/episodes/contract";
import { morph } from "@/lib/morph";
```

Replace the state and ref declarations block (from `const [isModalOpen` through `const clickCountRef = useRef(0);`) with:

```tsx
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [isInclusionChanging, setIsInclusionChanging] = useState(false);
    const [watchStatus, setWatchStatus] = useState(content.watchStatus);
    const [isQuickCompleting, setIsQuickCompleting] = useState(false);
    const [showTickAnimation, setShowTickAnimation] = useState(false);
    const [isOverlayLeaving, setIsOverlayLeaving] = useState(false);
    const [isPosterLoaded, setIsPosterLoaded] = useState(false);
    const [quickCompleteMessage, setQuickCompleteMessage] =
      useState<string>("");

    const posterRef = useRef<HTMLDivElement>(null);
    const messageTimeoutRef = useRef<NodeJS.Timeout | null>(null);
```

Replace `dismissOverlayAfter` with:

```tsx
    const dismissOverlayAfter = (delayMs: number) => {
      if (messageTimeoutRef.current) {
        clearTimeout(messageTimeoutRef.current);
      }
      messageTimeoutRef.current = setTimeout(() => {
        setIsOverlayLeaving(true);
        messageTimeoutRef.current = setTimeout(() => {
          setShowTickAnimation(false);
          setIsOverlayLeaving(false);
          setQuickCompleteMessage("");
        }, 150);
      }, delayMs);
    };
```

Keep the existing comment above it.

In `handleQuickComplete`, after `setShowTickAnimation(true);`, add `setIsOverlayLeaving(false);`.

Replace `handleCardClick` and the cleanup `useEffect` with:

```tsx
    const { pressProps } = usePress({
      onPress: () => {
        if (onContentClick) {
          onContentClick(content);
        } else {
          morph(posterRef.current, "open", () => setIsModalOpen(true));
        }
      },
    });

    const { longPressProps } = useLongPress({
      onLongPress: () => {
        void handleQuickComplete();
      },
      accessibilityDescription:
        content.contentType === "movie"
          ? "Long press to mark as watched"
          : "Long press to mark the next episode watched",
    });

    useEffect(() => {
      return () => {
        if (messageTimeoutRef.current) {
          clearTimeout(messageTimeoutRef.current);
        }
      };
    }, []);
```

Replace `onClose` with:

```tsx
    const onClose = () => {
      morph(posterRef.current, "close", () => setIsModalOpen(false));
      if (isInclusionChanging) {
        onListInclusionChanged?.();
      }
    };
```

On the `<Card>`, replace `className={cn("group cursor-pointer overflow-hidden", className)}`, `onClick={handleCardClick}` and `{...props}` so it reads:

```tsx
        <Card
          ref={ref}
          variant="entertainment"
          hover="lift"
          size="sm"
          className={cn(
            "group cursor-pointer overflow-hidden select-none [-webkit-touch-callout:none]",
            className,
          )}
          aria-label={`${content.title}, ${
            content.contentType === "movie" ? "movie" : "TV show"
          }`}
          {...mergeProps(props, pressProps, longPressProps, {
            onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
          })}
        >
```

`pressProps` includes `onClick`, so `Card` still treats the card as interactive (role, tabIndex, focus ring). `usePress` calls `preventDefault` on Enter/Space keydown, so `Card`'s own keyboard handler stands down.

Wrap the poster `Image` / placeholder in the morph source and fade the image in. Replace the `{posterUrl ? ( … ) : ( … )}` block with:

```tsx
            <div ref={posterRef} className="h-64 w-full rounded-lg">
              {posterUrl ? (
                <Image
                  src={posterUrl}
                  alt={content.title}
                  width={200}
                  height={300}
                  onLoad={() => setIsPosterLoaded(true)}
                  className={cn(
                    "w-full h-64 object-cover rounded-lg transition-opacity duration-200",
                    isPosterLoaded ? "opacity-100" : "opacity-0",
                  )}
                />
              ) : (
                <div className="flex h-64 w-full items-center justify-center rounded-lg bg-gray-700">
                  <Play className="h-12 w-12 text-gray-400" />
                </div>
              )}
            </div>
```

Change the quick-complete overlay's className from `"absolute inset-0 bg-green-500/80 rounded-lg flex items-center justify-center backdrop-blur-sm transition-all duration-300 ease-in-out"` to:

```tsx
              <div
                className={cn(
                  "absolute inset-0 bg-green-500/80 rounded-lg flex items-center justify-center backdrop-blur-sm",
                  isOverlayLeaving ? "animate-fade-out" : "animate-fade-in",
                )}
              >
```

- [ ] **Step 4: Make the modal poster the morph target**

In `src/components/content/ContentDetailsModal.tsx`, add `isOpen && "content-poster"` to the poster `Image` and to the placeholder `div` in the `{/* Poster */}` block:

```tsx
                {posterUrl ? (
                  <Image
                    src={posterUrl}
                    alt={content.title}
                    width={200}
                    height={300}
                    className={cn(
                      "rounded-lg shadow-lg w-32 h-48 sm:w-48 sm:h-72 object-cover",
                      isOpen && "content-poster",
                    )}
                  />
                ) : (
                  <div
                    className={cn(
                      "w-32 h-48 sm:w-48 sm:h-72 bg-gray-700 rounded-lg flex items-center justify-center",
                      isOpen && "content-poster",
                    )}
                  >
```

`isOpen` turns false in the same render that closes the modal, while react-aria keeps the exiting modal mounted. Tying the name to `isOpen` means only the card poster carries it in the closing snapshot.

- [ ] **Step 5: Run the tests**

Run: `pnpm vitest run src/components/content src/components/ui/Card.test.tsx && pnpm typecheck && pnpm lint:ci`
Expected: PASS, including `"opens the details modal from the keyboard"` and `"single click calls onContentClick when provided"`.

If the keyboard test fails because Enter opens the modal twice, or not at all, check that `Card` still receives `onKeyDown` via `mergeProps`. Do not restore the click dispatch.

- [ ] **Step 6: Remove the stale double-click comment in `Card`**

In `src/components/ui/Card.tsx`, the keyboard handler's comment explains `event.repeat` and the click dispatch in terms of ContentCard's double-click detection, which no longer exists. Replace the two comments inside `onKeyDown` with:

```tsx
                // Native buttons do not re-activate on key repeat.
                if (event.repeat) return;
                // A real click keeps consumers' onClick contract; preventDefault stops Space scrolling.
```

Run: `pnpm vitest run src/components/ui/Card.test.tsx`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add src/components/content/ContentCard.tsx src/components/content/ContentCard.test.tsx src/components/content/ContentDetailsModal.tsx src/components/ui/Card.tsx
git commit -m "feat: open content cards instantly with a poster morph; long-press to quick-complete

Double-tap detection held every tap for 300ms. Tap now opens the details
modal on the same frame, morphing the poster into place, and long-press
runs quick-complete. The quick-complete overlay and posters fade in and
out instead of popping.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 6: "Mark Next" in the details modal

**Files:**
- Modify: `src/components/content/ContentDetailsModal.tsx`
- Test: `src/components/content/ContentDetailsModal.test.tsx`

**Interfaces:**
- Consumes: `episodesApi.markNextEpisodeWatched` (`POST /api/status/episodes/next`, body `{ tmdbId }`). It returns `MarkNextEpisodeResult` (`{ newStatus, episodeDetails: { seasonNumber, episodeNumber, name, airDate } }`), and its errors include `noNextEpisode`.
- Consumes: the `Button` from `src/components/ui/Button.tsx` (`variant="outline"`, `size="sm"`, `loading`, `onClick`).

- [ ] **Step 1: Write the failing tests**

In `src/components/content/ContentDetailsModal.test.tsx`, add a branch to the `fetchMock` in `beforeEach`, before the `// Default empty` line:

```tsx
      if (url.startsWith("/api/status/episodes/next") && init?.method === "POST") {
        return {
          ok: true,
          status: 201,
          json: async () => ({
            newStatus: "watching",
            episode: {},
            episodeDetails: {
              seasonNumber: 2,
              episodeNumber: 3,
              name: "Third",
              airDate: "2023-02-01",
            },
          }),
        } as Response;
      }
```

Replace the trailing `// Note: Close button…` comment with:

```tsx
  it("marks the next episode watched from the modal for TV", async () => {
    const user = userEvent.setup();
    const tv: TMDBContent = {
      tmdbId: 4,
      contentType: "tv",
      title: "Next Show",
      overview: "Overview",
      posterPath: null,
      backdropPath: null,
      releaseDate: "2023-01-01",
      voteAverage: 8.1,
      voteCount: 100,
      genreIds: [],
      popularity: 0,
      adult: null,
      watchStatus: "planning",
      statusUpdatedAt: null,
    };
    const onChanged = vi.fn();
    renderWithQuery(
      <ContentDetailsModal
        content={tv}
        isOpen={true}
        onClose={() => {}}
        onShowStatusChanged={onChanged}
      />,
    );

    await user.click(await screen.findByRole("button", { name: "Mark Next" }));

    expect(await screen.findByText("S2E3 watched")).toBeInTheDocument();
    expect(onChanged).toHaveBeenCalledWith("watching");
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/status/episodes/next",
      expect.objectContaining({ method: "POST" }),
    );
  });

  it("does not offer Mark Next for movies", async () => {
    const movie: TMDBContent = {
      tmdbId: 5,
      contentType: "movie",
      title: "A Movie",
      overview: "Overview",
      posterPath: null,
      backdropPath: null,
      releaseDate: "2023-01-01",
      voteAverage: 8.1,
      voteCount: 100,
      genreIds: [],
      popularity: 0,
      adult: false,
      watchStatus: "planning",
      statusUpdatedAt: null,
    };
    renderWithQuery(
      <ContentDetailsModal content={movie} isOpen={true} onClose={() => {}} />,
    );

    await screen.findByRole("tab", { name: /Overview/i });
    expect(screen.queryByRole("button", { name: "Mark Next" })).toBeNull();
  });
```

Check how `api()` in `src/lib/api/client.ts` reads the response: whether it needs `status`, `headers` or `text()` on the mocked `Response`. Match the mock to it, copying the shape the existing `/api/status/content` mock in this file uses.

- [ ] **Step 2: Run the tests to verify they fail**

Run: `pnpm vitest run src/components/content/ContentDetailsModal.test.tsx`
Expected: FAIL. There is no button named "Mark Next".

- [ ] **Step 3: Implement**

In `src/components/content/ContentDetailsModal.tsx`:

Update the imports:

```tsx
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";

import { api, errorMessage } from "@/lib/api/client";
import * as episodesApi from "@/lib/episodes/contract";
import { Button } from "../ui/Button";
```

Keep the existing imports and add only the missing names. Keep imports sorted so that `pnpm lint` (simple-import-sort) is satisfied.

After `updateStatusMutation`, add:

```tsx
  const queryClient = useQueryClient();
  const [markNextMessage, setMarkNextMessage] = useState("");

  const markNextMutation = useMutation({
    mutationFn: () =>
      api(episodesApi.markNextEpisodeWatched, {
        body: { tmdbId: content.tmdbId },
      }),
    onSuccess: (result) => {
      if (result.newStatus) {
        setWatchStatus(result.newStatus);
        onShowStatusChanged?.(result.newStatus);
      }
      const { seasonNumber, episodeNumber } = result.episodeDetails;
      setMarkNextMessage(`S${seasonNumber}E${episodeNumber} watched`);
      queryClient.invalidateQueries({ queryKey: ["episodes", content.tmdbId] });
    },
    onError: (error) =>
      setMarkNextMessage(errorMessage(error, "Failed to mark next episode")),
  });

  useEffect(() => {
    if (!markNextMessage) return;
    const timeout = setTimeout(() => setMarkNextMessage(""), 3000);
    return () => clearTimeout(timeout);
  }, [markNextMessage]);
```

Replace the `{/* Watch Status */}` block with:

```tsx
                {/* Watch Status */}
                <div className="mb-3 flex flex-wrap items-center gap-3">
                  <StatusSegmentedSelector
                    value={watchStatus}
                    contentType={content.contentType}
                    onValueChange={(newStatus) =>
                      updateStatusMutation.mutate(newStatus)
                    }
                  />
                  {content.contentType === "tv" && (
                    <Button
                      variant="outline"
                      size="sm"
                      loading={markNextMutation.isPending}
                      onClick={() => markNextMutation.mutate()}
                    >
                      Mark Next
                    </Button>
                  )}
                  {markNextMessage && (
                    <span role="status" className="text-sm text-gray-300">
                      {markNextMessage}
                    </span>
                  )}
                </div>
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `pnpm vitest run src/components/content && pnpm typecheck && pnpm lint:ci`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/components/content/ContentDetailsModal.tsx src/components/content/ContentDetailsModal.test.tsx
git commit -m "feat: add Mark Next to the details modal for TV

The keyboard and screen-reader route to quick-complete now that it is a
long-press on the card.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 7: Sliding tab indicator

**Files:**
- Modify: `src/components/content/ContentDetailsModal.tsx` (the `TabList` / `TabPanel` block)

**Interfaces:**
- Consumes: `SelectionIndicator` from `react-aria-components` (Task 1) and `animate-fade-in` (Task 2).

- [ ] **Step 1: Replace the five duplicated tab class functions**

Add `SelectionIndicator` to the `react-aria-components` import. Above the `return (`, add:

```tsx
  const tabClass =
    "relative px-4 py-2 text-sm font-medium text-gray-300 transition-colors flex-shrink-0 hover:text-gray-100 data-[selected]:text-red-400";
  const tabIndicator = (
    <SelectionIndicator className="absolute inset-x-0 bottom-0 h-0.5 bg-red-500 transition-[translate,width] duration-200 ease-[var(--ease-enter)] motion-reduce:transition-none" />
  );
```

For each of the five `<Tab>`s, replace the `className={({ isSelected }) => cn(…)}` function with `className={tabClass}`, and put `{tabIndicator}` after the label. For example:

```tsx
                    <Tab id="overview" className={tabClass}>
                      Overview
                      {tabIndicator}
                    </Tab>
```

Keep the `content.contentType === "tv"` and `!!watchStatus` conditions around the Episodes and Schedule tabs as they are.

- [ ] **Step 2: Fade panels in on switch**

Add `animate-fade-in` to the className of every `TabPanel`. Each one currently has `className="focus:outline-none"`. Change it to:

```tsx
className="focus:outline-none animate-fade-in"
```

- [ ] **Step 3: Run the tests**

Run: `pnpm vitest run src/components/content && pnpm typecheck && pnpm lint:ci`
Expected: PASS. The tab tests query by role and name, which are unchanged.

- [ ] **Step 4: Commit**

```bash
git add src/components/content/ContentDetailsModal.tsx
git commit -m "feat: slide the details modal's tab underline between tabs

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 8: Rebuild StatusSegmentedSelector on ToggleButtonGroup

**Files:**
- Rewrite: `src/components/content/StatusSegmentedSelector.tsx`
- Test: `src/components/content/StatusSegmentedSelector.test.tsx`

**Interfaces:**
- Produces: the same exported `StatusSelection`, `StatusSegmentedSelectorProps` and `StatusSegmentedSelector` (named and default exports), with unchanged props.
- ARIA in single mode: `radiogroup` / `radio`, as today. In multiple mode: `toolbar`, with buttons carrying `aria-pressed` (verified during planning against the installed `react-aria-components`).

- [ ] **Step 1: Update the multi-select tests to the new roles (failing first)**

In `src/components/content/StatusSegmentedSelector.test.tsx`, replace the body of `"supports multiple selection mode"` from `// Check role is group instead of radiogroup` to the end with:

```tsx
    expect(screen.getByRole("toolbar")).toBeInTheDocument();

    const watching = screen.getByRole("button", { name: /^watching/i });
    expect(watching).toHaveAttribute("aria-pressed", "false");

    await user.click(watching);
    expect(onChange).toHaveBeenCalledWith(["planning", "watching"]);

    const planning = screen.getByRole("button", { name: /^planning/i });
    expect(planning).toHaveAttribute("aria-pressed", "true");
    await user.click(planning);
    expect(onChange).toHaveBeenCalledWith([]);
```

In `"handles 'None' selection in multiple mode"`, change `screen.getByRole("checkbox", { name: /none/i })` to `screen.getByRole("button", { name: /none/i })`.

Add a single-mode test:

```tsx
  it("cannot be emptied in single mode", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(
      <StatusSegmentedSelector
        value="planning"
        contentType="movie"
        onValueChange={onChange}
      />
    );
    await user.click(screen.getByRole("radio", { name: /^planning/i }));
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByRole("radio", { name: /^planning/i })).toHaveAttribute(
      "aria-checked",
      "true",
    );
  });
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `pnpm vitest run src/components/content/StatusSegmentedSelector.test.tsx`
Expected: FAIL on the `toolbar` / `button` queries.

- [ ] **Step 3: Rewrite the component**

Replace `src/components/content/StatusSegmentedSelector.tsx` with:

```tsx
"use client";

import {
  type Key,
  SelectionIndicator,
  ToggleButton,
  ToggleButtonGroup,
} from "react-aria-components";

import { ContentTypeEnum, WatchStatusEnum } from "@/lib/db/schema";
import { cn } from "@/lib/utils";

import { getAvailableStatuses, getStatusConfig } from "./StatusBadge";

export type StatusSelection = WatchStatusEnum | "none";

interface StatusSegmentedSelectorBaseProps {
  contentType?: ContentTypeEnum;
  disabled?: boolean;
  className?: string;
  size?: "default" | "sm" | "lg";
  includeNone?: boolean;
}

/**
 * `multiple` decides both what `value` holds and what `onValueChange` receives,
 * so the two modes are separate shapes. Callers then get an exactly-typed
 * callback instead of having to cast whatever comes back.
 */
export type StatusSegmentedSelectorProps =
  | (StatusSegmentedSelectorBaseProps & {
      multiple?: false;
      value: WatchStatusEnum | null;
      onValueChange: (status: WatchStatusEnum) => void;
    })
  | (StatusSegmentedSelectorBaseProps & {
      multiple: true;
      value: StatusSelection[] | null;
      onValueChange: (statuses: StatusSelection[]) => void;
    });

const statusColors = {
  planning: "bg-yellow-400",
  watching: "bg-green-400",
  paused: "bg-orange-400",
  completed: "bg-blue-400",
  dropped: "bg-red-400",
  none: "bg-gray-400",
} as const;

const sizeClasses = {
  sm: { container: "p-1", button: "px-2 py-1 text-xs min-h-[24px]" },
  default: { container: "p-1", button: "px-3 py-1.5 text-sm min-h-[32px]" },
  lg: { container: "p-1.5", button: "px-4 py-2 text-base min-h-[40px]" },
};

export function StatusSegmentedSelector(props: StatusSegmentedSelectorProps) {
  const {
    value,
    contentType,
    disabled = false,
    className,
    size = "default",
    multiple = false,
    includeNone = false,
  } = props;

  let availableStatuses: StatusSelection[] = contentType
    ? getAvailableStatuses(contentType)
    : ["planning", "watching", "paused", "completed", "dropped"];
  if (includeNone) {
    availableStatuses = ["none", ...availableStatuses];
  }

  const selectedKeys: StatusSelection[] = Array.isArray(value)
    ? value
    : value
      ? [value]
      : [];

  // Narrowing on `props.multiple` keeps the value/callback pairing the union enforces.
  const handleSelectionChange = (keys: Set<Key>) => {
    const selected = [...keys] as StatusSelection[];
    if (props.multiple) {
      props.onValueChange(selected);
    } else if (selected[0] && selected[0] !== "none") {
      props.onValueChange(selected[0]);
    }
  };

  return (
    <ToggleButtonGroup
      selectionMode={multiple ? "multiple" : "single"}
      disallowEmptySelection={!multiple}
      selectedKeys={selectedKeys}
      onSelectionChange={handleSelectionChange}
      isDisabled={disabled}
      aria-label={`Select watch status${contentType ? ` for ${contentType}` : ""}`}
      className={cn(
        "inline-flex flex-wrap bg-gray-800 border border-gray-600 rounded-lg",
        "justify-center sm:justify-start",
        "data-[disabled]:opacity-50 data-[disabled]:cursor-not-allowed",
        sizeClasses[size].container,
        className,
      )}
    >
      {availableStatuses.map((status) => {
        const config =
          status === "none"
            ? { label: "None", description: "No status" }
            : getStatusConfig(status);

        return (
          <ToggleButton
            key={status}
            id={status}
            aria-label={`${config?.label || status} status${
              config?.description ? `: ${config.description}` : ""
            }`}
            className={cn(
              "group relative flex items-center justify-center gap-1.5 rounded-md font-medium",
              "text-gray-300 transition-colors hover:text-white data-[selected]:text-white",
              "outline-none data-[focus-visible]:ring-2 data-[focus-visible]:ring-red-500 data-[focus-visible]:ring-offset-2 data-[focus-visible]:ring-offset-gray-800",
              "data-[disabled]:cursor-not-allowed",
              sizeClasses[size].button,
            )}
          >
            <SelectionIndicator className="absolute inset-0 rounded-md bg-red-600 shadow-sm transition-[translate,width,height] duration-200 ease-[var(--ease-enter)] motion-reduce:transition-none data-[entering]:animate-fade-in data-[exiting]:animate-fade-out" />
            <span
              aria-hidden="true"
              className={cn(
                "relative w-2 h-2 rounded-full flex-shrink-0 group-data-[selected]:bg-white",
                statusColors[status],
              )}
            />
            <span className="relative truncate">{config?.label}</span>
          </ToggleButton>
        );
      })}
    </ToggleButtonGroup>
  );
}

export default StatusSegmentedSelector;
```

Notes:
- The two inner `span`s are `relative` so they paint above the absolutely positioned indicator.
- `getStatusConfig(status)` is passed a `WatchStatusEnum` here, because `status !== "none"` in that branch. If TypeScript does not narrow it, use `getStatusConfig(status as WatchStatusEnum)`, as the old code did.
- If `group-data-[selected]:bg-white` loses to `statusColors[status]` in the cascade, swap the order so the selected class comes last in `cn(...)`. `tailwind-merge` keeps the later one.

- [ ] **Step 4: Run the tests to verify they pass**

Run: `pnpm vitest run src/components/content src/components/lists && pnpm typecheck && pnpm lint:ci`
Expected: PASS, including `"supports keyboard activation with Enter and Space"`, `"does not change when disabled"` and the `ContentDetailsModal` status test, which clicks `radio` "completed".

- [ ] **Step 5: Check the line count**

Run: `wc -l src/components/content/StatusSegmentedSelector.tsx`
Expected: fewer than the previous 202.

- [ ] **Step 6: Commit**

```bash
git add src/components/content/StatusSegmentedSelector.tsx src/components/content/StatusSegmentedSelector.test.tsx
git commit -m "refactor: rebuild the status selector on react-aria ToggleButtonGroup

Gets a sliding selection pill in single mode, and react-aria's roles and
arrow-key focus in place of the hand-written keyboard handling. Multiple
mode now reports as a toolbar of pressed/unpressed buttons rather than
checkboxes.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 9: Staggered card load-in

**Files:**
- Modify: `src/components/content/TrendingStrip.tsx:34-37`
- Modify: `src/components/search/SearchClient.tsx:258-263`
- Modify: `src/components/lists/ListItems.tsx` (the `ListItemWrapper` map)

**Interfaces:**
- Consumes: the `.card-in` class from Task 2. `ContentCard` passes `className` and `style` through to `Card`.

- [ ] **Step 1: Apply the class and index in all three grids**

`TrendingStrip.tsx`:

```tsx
      {trendingContent.map((item, index) => (
        <ContentCard
          key={`${item.contentType}-${item.tmdbId}`}
          content={item}
          className="card-in"
          style={{ "--i": index } as React.CSSProperties}
        />
      ))}
```

`SearchClient.tsx`:

```tsx
                {displayContent.map((item, index) => (
                  <ContentCard
                    key={`${item.contentType}-${item.tmdbId}`}
                    content={item}
                    className="card-in"
                    style={{ "--i": index } as React.CSSProperties}
                  />
                ))}
```

`ListItems.tsx`: add `index` as the map callback's second parameter, and pass the same two props to `ListItemWrapper`:

```tsx
            className="card-in"
            style={{ "--i": index } as React.CSSProperties}
```

If a file has no `React` namespace in scope for `React.CSSProperties`, add `import type { CSSProperties } from "react";` and use `CSSProperties`.

On search's "load more", appended cards get indices past 6. The `min(var(--i), 6)` cap in `.card-in` keeps their delay at 180ms.

- [ ] **Step 2: Run the tests**

Run: `pnpm vitest run src/components/content src/components/search src/components/lists && pnpm typecheck && pnpm lint:ci`
Expected: PASS.

- [ ] **Step 3: Commit**

```bash
git add src/components/content/TrendingStrip.tsx src/components/search/SearchClient.tsx src/components/lists/ListItems.tsx
git commit -m "feat: stagger content cards in as grids load

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 10: E2E back-gesture check, full verification, manual pass

**Files:**
- Create: `e2e/series-finale/specs/95-modal-back.e2e.ts`

**Interfaces:**
- Consumes: `storageStatePath` from `e2e/series-finale/support/auth.ts`, and `test` / `expect` from `e2e/series-finale/support/test.ts`. The `e2e_ava` user is seeded by the harness.
- The spec is read-only. It runs in the read-only projects (desktop and phones).

- [ ] **Step 1: Write the spec**

Create `e2e/series-finale/specs/95-modal-back.e2e.ts`:

```ts
import { storageStatePath } from "../support/auth";
import { expect, test } from "../support/test";

// Read-only: the back gesture closes the content details modal and stays on the page.

test.use({ storageState: storageStatePath("e2e_ava") });

test("going back closes the details modal without leaving the page", async ({
  page,
}) => {
  await page.goto("/dashboard");
  const card = page.getByRole("button", { name: /, (movie|TV show)$/ }).first();
  await card.click();
  await expect(page.getByRole("tab", { name: "Overview" })).toBeVisible();

  await page.goBack();

  await expect(page.getByRole("tab", { name: "Overview" })).toBeHidden();
  await expect(page).toHaveURL(/\/dashboard$/);
});
```

- [ ] **Step 2: Run it against the e2e harness**

Run (the `watchthis-e2e-pg` database and harness may be used and reset):
```bash
pnpm e2e:db:up && pnpm e2e:migrate && pnpm e2e:build && pnpm e2e:seed
pnpm e2e:test
```
Expected: the full e2e suite passes, including `95-modal-back` on every read-only project.

If trending has no cards because the TMDB key is missing in the e2e env, report that rather than skipping the spec.

- [ ] **Step 3: Run the full unit gate**

Run: `pnpm typecheck && pnpm lint:ci && pnpm test`
Expected: PASS, with coverage thresholds met.

- [ ] **Step 4: Manual checks (use the `run` skill or `pnpm dev`)**

Check each of these and report it. Do not assume any of them:
- **Card → modal morph, open and close:** in Chrome and Firefox, the poster flies into the modal and back.
- **Close after scrolling the card off-screen:** opens as normal; closes with a plain fade.
- **Tap:** no delay before the modal starts opening.
- **Long-press:** on mobile emulation (Chrome devtools, touch), quick-complete runs and no OS image menu appears.
- **Back gesture:** browser back closes the modal and the URL stays put. Then open a modal and close it with ✕: back again leaves the page in one press, with no extra entry.
- **Status selector:** the pill slides at phone width, where TV statuses wrap onto two lines. The list filter's multi-select shows a separate pill on each selected item.
- **After the upgrade:** dropdowns, the list settings modal and the collaboration modal still open and close correctly, with animation.
- **Reduced motion** (devtools → Rendering → emulate `prefers-reduced-motion: reduce`): no morph, no scale or rise, fades only.

- [ ] **Step 5: Commit and push**

```bash
git add e2e/series-finale/specs/95-modal-back.e2e.ts
git commit -m "test: e2e check that back closes the details modal

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
git push -u origin content-card-morph-transitions
```

Do not open a PR. Report the manual check results to the user first.
