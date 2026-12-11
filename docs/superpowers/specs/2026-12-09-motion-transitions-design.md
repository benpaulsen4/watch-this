# Motion and Transitions — Design

Date: 2026-12-09
Status: Approved in brainstorming; awaiting spec review

## Summary

Add motion that makes the app feel more alive without making it slower. The
centrepiece is a poster morph from a content card into its details modal. Around
it: modal and popover enter/exit, a sliding selection indicator on the status
selector and the modal tabs, softer quick-complete feedback, and content that
fades in as it loads.

Two behaviour changes come with it. A card tap opens the modal immediately,
because the 300ms double-tap wait is replaced by a long-press. The Android back
gesture closes an open modal instead of leaving the page.

## Constraints

- **No animation library.** Use browser View Transitions, react-aria's
  entering/exiting states and CSS only.
- **Small pieces.** No single motion should approach 100 lines. Anything that
  does is cut or questioned.
- **Never delay input.** Motion starts on the frame of the interaction, and
  content is usable at once, not after an entrance finishes.
- **Transform and opacity only.** No layout properties are animated on large
  surfaces.
- **Reduced motion.** Under `prefers-reduced-motion: reduce`, morphs become
  cross-fades and scale/rise movement is removed. Opacity fades stay.

## Decisions

| Decision | Choice | Why |
| --- | --- | --- |
| Morph mechanism | Same-document View Transitions API | Native, works in current Chrome, Edge, Safari and Firefox, and costs no bundle. Older browsers open instantly, as today. |
| Rejected: Framer Motion `layoutId` | Not used | About 35KB for what the browser now does natively. |
| Double-tap quick-complete | Replaced by long-press on the card | Double-tap forces a 300ms wait on every tap, which a morph would make worse, and nobody can discover it. |
| Keyboard / screen-reader quick-complete | A "Mark Next" button in the modal, TV only | Long-press is touch and pointer only. For movies, "Completed" is already one tap away in the status selector. |
| `react-aria-components` | Upgrade 1.11.0 → latest 1.x (1.23.0 at time of writing) | `SelectionIndicator` arrived in 1.13. If the upgrade breaks anything, pin to 1.13 instead. |
| `react-aria` | Added as a direct dependency at the version matching the above | For `usePress` / `useLongPress`. It is already installed as a dependency of `react-aria-components`. |
| Status selector | Rebuilt on `ToggleButtonGroup` | Gets `SelectionIndicator`, plus roles and arrow-key focus for free. Expected to come out smaller than today's 202 lines. |
| Season accordion animation | Out of scope | It would mean keeping every season's episodes rendered while collapsed. |
| List removal animation | Out of scope | The change arrives through a server refresh, so animating it is fiddly. |
| Page-to-page transitions | Out of scope | Next/React view-transition support is still experimental. |

## 1. Motion tokens

In `src/app/globals.css`, using Tailwind 4 `@theme`:

- `--ease-enter`: an ease-out curve. `--ease-exit`: an ease-in curve.
- `--duration-quick`: 150ms, for overlays, popovers and micro-interactions.
- `--duration-morph`: 250ms, for the poster morph and the modal panel.
- Exits run about 30% faster than their entrances.

One `@media (prefers-reduced-motion: reduce)` block in the same file:

- Sets `::view-transition-group(*)` to no movement, leaving a cross-fade.
- Removes scale and translate from the entrance keyframes.

## 2. Card → modal poster morph

### Helper

`src/lib/morph.ts`, about 20 lines:

```ts
morph(source: HTMLElement | null, update: () => void): void
```

- Runs `update()` directly when any of these is true:
  - `document.startViewTransition` is missing,
  - reduced motion is on,
  - `source` is null,
  - `source` is outside the viewport.
- Otherwise it:
  1. gives `source` `view-transition-name: content-poster`;
  2. calls `startViewTransition`;
  3. in the transition callback, clears the name from `source` and runs
     `flushSync(update)`.

### Open

`ContentCard` keeps a ref on its poster element. A tap calls
`morph(posterRef.current, () => setIsModalOpen(true))`.

`ContentDetailsModal`'s poster has a `.content-poster` class, which sets
`view-transition-name: content-poster`. It must be a class, not an inline style,
so the exiting rule below can override it. Only one details modal can be open at
a time, so the name is unique.

### Close

The card's close handler does the reverse:

1. The modal poster carries the name in the old state.
2. In the update, the card's poster gets the name back, and the modal closes.

The card clears its name once `transition.finished` settles.

react-aria keeps a closing modal mounted while its exit animation runs. That
would leave two elements named `content-poster`, and the browser skips the
transition. A CSS rule removes the name while the modal is exiting:

```css
[data-exiting] .content-poster { view-transition-name: none; }
```

If the card's poster is gone or off-screen, `morph` falls back to the plain exit
animation in section 3. This happens, for example, after a list refresh while the
modal was open.

### Feel

- The poster travels over `--duration-morph` with `--ease-enter`.
- The overlay and panel run their own enter animation underneath it at the same
  time.
- The card and modal posters are both 2:3, so the snapshot does not visibly
  distort as it scales.

### Not covered

Consumers that pass `onContentClick` keep their own behaviour and do not morph.

## 3. Modal and popover enter/exit

These are CSS classes driven by react-aria's `data-[entering]` and
`data-[exiting]` attributes. react-aria waits for exit animations before
unmounting. The classes apply to `Modal`, `ContentDetailsModal` and the
`Dropdown` popover.

| Element | Enter | Exit |
| --- | --- | --- |
| Overlay | Opacity 0 → 1, `--duration-quick` | Opacity 1 → 0, ~100ms |
| Modal panel | `scale(0.96)` + opacity → identity, 200ms, `--ease-enter` | Reverse, 150ms, `--ease-exit` |
| Popover | 4px offset from its placement side + opacity, `--duration-quick` | Opacity, ~100ms |

About 15–20 lines in total. No component logic changes.

## 4. Card gestures and "Mark Next"

### `ContentCard`

These are removed:

- the click counter,
- the 300ms timer,
- their cleanup effect.

These are added:

- **Tap.** `usePress`, which opens the modal through `morph`, or calls
  `onContentClick` when one is given.
- **Long-press.** `useLongPress`, with a threshold of about 500ms. It runs the
  existing quick-complete for movies (mark completed) and TV (mark next
  episode).
  - react-aria makes sure a long-press does not also fire a press.
  - The long-press gets an `accessibilityDescription` saying it quick-completes.
- **No OS menu.** `-webkit-touch-callout: none` and `select-none` on the card, and
  `onContextMenu` calls `preventDefault`. Without these, a long-press on the
  poster opens the phone's image menu.

### "Mark Next" in `ContentDetailsModal`

- Shown only when `content.contentType === "tv"`, next to the status selector.
- Calls the existing `episodesApi.markNextEpisodeWatched`.
- On success:
  - shows a short inline confirmation, e.g. "S2E3 watched", for a few seconds;
  - updates the modal's watch status through the same path the status selector
    uses;
  - refreshes the episode tracker's data the way the tracker already does.
- On failure, shows the message from `errorMessage(...)` inline.

## 5. Feedback and load-in

- **Quick-complete overlay.**
  - Enter: fades in with a keyframe.
  - Exit: an `isLeaving` state adds a fade-out class, then the overlay unmounts
    after `--duration-quick`.
  - The existing tick-drawing animation does not change.
  - The overlay's current `transition-all`, which never runs, is removed.
- **Cards in grids.**
  - Use the existing `wt-rise` keyframe.
  - Stagger with `animation-delay: calc(min(var(--i), 6) * 30ms)`. The cap stops
    long grids from trickling in.
  - Applies to card grids on the dashboard, search and list pages.
- **Posters.** `ContentCard`'s poster starts at opacity 0 and fades in on
  `onLoad`, the pattern `ProfileImage` already uses.

## 6. Selection indicators

- **Modal tabs.**
  - `ContentDetailsModal` drops the per-tab `border-b-2` selected styling.
  - A single `SelectionIndicator` underline slides between tabs.
  - Panel content fades in over about 120ms.
- **Status selector.** `StatusSegmentedSelector` is rebuilt on
  `ToggleButtonGroup` / `ToggleButton`:
  - The exported props union does not change. `multiple` maps to
    `selectionMode`, and value arrays/singles map to `selectedKeys`.
    `ContentDetailsModal` and `ListFilters` stay unchanged.
  - **Single mode** sets `disallowEmptySelection`. One indicator pill slides
    between segments.
  - **Multiple mode:** each selected segment shows its own indicator.
  - The container keeps `inline-flex flex-wrap`, so TV statuses still wrap onto
    two lines on narrow screens. The pill then moves diagonally between rows,
    which is accepted.
  - The hand-written `handleKeyDown` and role switching are removed, because
    react-aria provides them.

## 7. Back gesture closes modals

`src/hooks/useBackToClose.ts`, about 25–30 lines: `useBackToClose(isOpen, onClose)`.
`Modal` and `ContentDetailsModal` call it, so every modal gets the behaviour.

- **On open.** Push a same-URL entry with
  `history.pushState({ ...history.state, wtModal: id }, "")`.
  - Next.js supports native `pushState`.
  - The existing state must be spread into the entry, or Next treats it as
    foreign and reloads the page.
- **On `popstate` while open.** Call `onClose`. The close runs the reverse morph
  as normal.
- **On a UI close** (close button, Esc, outside click):
  - If `history.state.wtModal === id`, call `history.back()` to remove the entry.
    Set a flag so the `popstate` this triggers does not call `onClose` again.
  - If the current entry is not this modal's, do nothing. This happens when a link
    inside the modal navigated away, and going back would undo that navigation.
    The cost is one leftover entry, which takes one extra back press.
- **Stacked modals.** Each pushes its own entry, so back closes them one at a
  time.
- **Also covered:** iOS swipe-back and the browser back button behave the same
  way.

## Testing

### Unit (vitest)

- **`morph`:**
  - calls `update` directly when there is no View Transitions support, motion is
    reduced, or `source` is null or off-screen;
  - otherwise sets and clears the transition name around `update`.
- **`ContentCard`:**
  - a tap opens the modal with no timer delay;
  - a long-press quick-completes and does not open the modal;
  - the existing double-click tests are rewritten for long-press.
- **`ContentDetailsModal`:** "Mark Next" renders for TV only and calls the
  endpoint.
- **`StatusSegmentedSelector`:**
  - single and multiple modes report the same `onValueChange` values as today;
  - single mode cannot be emptied.
- **`useBackToClose`:**
  - pushes on open;
  - calls `onClose` on `popstate`;
  - a UI close calls `history.back()` exactly once;
  - does not go back when the current entry is not its own.

### E2E (Playwright)

- The existing suite passes after the `react-aria-components` upgrade.
- New check:
  1. Open a card's modal.
  2. Call `page.goBack()`.
  3. Expect the modal to be closed and the URL unchanged.

### Manual

- The morph, opening and closing, in Chrome and Firefox.
- Closing after the card has scrolled off-screen.
- Long-press and the back gesture on Android, or mobile emulation if no device is
  available.
- Status selector wrapping at phone width.
- Modals, dropdowns and tabs after the upgrade.
