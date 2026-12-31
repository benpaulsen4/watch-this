## Building with WatchThis

WatchThis is a **dark-only** design system built on Tailwind v4 utilities. There
is no theme provider and no CSS custom-property token layer — the design
language lives in a constrained set of Tailwind palette classes, applied
directly. Match them and your screens look native; invent your own and they
won't.

### Every screen needs the app root

Components assume the app's root element. Without it they render dark text on a
white page, and any component that mutates data throws for want of a query
client.

```jsx
const { Button, Card, CardHeader, CardTitle, ReactQueryProvider } = window.WatchThis;

<ReactQueryProvider>
  <div className="dark antialiased bg-gray-950 text-gray-100 min-h-screen">
    {/* screens go here */}
  </div>
</ReactQueryProvider>
```

`ContentCard` additionally reads auth context — wrap it in `AuthProvider`
(inside `ReactQueryProvider`) if you use it.

### The palette, precisely

Surfaces step **darkest → lightest**: `bg-gray-950` (page) → `bg-gray-900`
(header, modal) → `bg-gray-800` (card, raised) → `bg-gray-700` (input, track).
Borders are `border-gray-800` (subtle) and `border-gray-700`/`border-gray-600`
(control edges).

Text steps `text-white` (headings) → `text-gray-100` (body) → `text-gray-300`
(secondary) → `text-gray-400` (meta) → `text-gray-500` (placeholder).

**Red is the brand accent** — `bg-red-600` for primary actions, `text-red-400`
for links and inline emphasis, `ring-red-500` for focus. Semantic colours:
green = success/watching, blue = completed/info, yellow = planning/warning,
orange = paused, red = dropped/destructive. Purple + orange appear only in the
two gradient treatments (`Button variant="gradient"` and `"entertainment"`).

Available utility families are the seven brand palettes — gray, red, purple,
orange, green, blue, yellow — across the full 50–950 scale, plus the standard
spacing, flex/grid, sizing, radius, shadow and type scales. Colours **outside**
those seven (emerald, teal, indigo, …) are not compiled and will render as
nothing, so stay inside the palette above.

### Reach for a component before styling a div

Use `Card` (+ `CardHeader`/`CardTitle`/`CardDescription`/`CardContent`/`CardFooter`)
for any panel, `Button` for any action, `Badge` for any chip, `Input`/`Textarea`/
`Switch`/`Dropdown` for any form control, `Modal` for any dialog, and
`PageHeading` for a page's title and actions. `PageHeader` belongs to the Help
Center only. Domain screens compose `ContentCard` inside `PosterGrid`,
`StatusBadge`, `StatusSegmentedSelector`, `ListCard`, `ActivityEntry`,
`SearchInput` and `Markdown`. Use utilities for **layout glue
between** components, not to re-style them — variants already cover the looks
(`Button` alone has 8 variants × 7 sizes; `Badge` has 15).

### Navigation

Every signed-in page but one, the full-screen Series Finale story, has the same
shell, which is not in this bundle because it needs the router. Draw it as:

- A sticky 64px bar, `border-b border-gray-800 bg-gray-900/80 backdrop-blur-md`:
  the wordmark on the left, and on the right the user's picture, joined from `sm`
  by their username. Links in the bar have no background, so it shows through.
- From 768px, Home, Lists, Calendar and Discover centred in the bar, icon beside label.
  Below that they are a fixed 68px bar along the bottom, icon above label, with
  the same background and blur. There the top bar hides while scrolling down.
- The selected item is `bg-red-500/20 border-red-500/30 text-red-400`.

Under it, a `PageHeading` in the page's `max-w-7xl` container. Its back button is
only for pages that are not in the navigation.

### Buttons and cards

Secondary buttons are the same 40px height as primary ones. `size="sm"` is for
controls repeated inside rows. Cards of titles and lists are artwork with text
under it: no box, border or padding.

`ContentCard` takes a `strip`, a line across the foot of the poster saying why
a title is shown: red for today, green for watched, white for a new season,
dark for a suggestion. Its `tick` is a round button at the top right that marks
the next episode watched, and becomes a plain green mark once done. Give a
ticked card a `relative` parent, because the tick sits beside the card.

### Brand

Dark only — there is no light theme, and nothing should assume one.

**Logo.** `<BrandLogo height={40} />` is the wordmark lockup; width follows the
aspect ratio. Where there is no horizontal room — compact headers, nav rails,
tab bars — use `<BrandLogo mark="icon" />`, the glyph alone and the same mark
the favicon and mobile icons use. `mark="appIcon"` is the finished home-screen
artwork (glyph on its dark circle) and is only for depicting the installed app,
never as an inline logo.

Both marks carry the brand gradient and are built for dark ground — place them
on `bg-gray-950`/`bg-gray-900`, never on light, never recoloured or stretched.
Clear space of half the mark's height on all sides; minimum height 24px for the
wordmark, 16px for the icon.

`<BrandLogo mark="tmdb" />` and `mark="justwatch"` are other companies' marks,
shipped because attribution is a condition of using their data — show them
wherever film metadata or streaming availability appears, unrestyled.

**Gradients are rationed.** `Button variant="gradient"` (red → orange) is the
single strongest action on a screen; `variant="entertainment"`
(purple → red → orange) is for marketing surfaces. Never more than one per view.

**Voice** is plain and slightly wry — "Never argue about what to watch again",
"Nothing here". No exclamation marks, no marketing-speak in product UI. Empty
states say what is missing and what to do next.

**Tokens.** Every role above also exists as a custom property —
`--wt-surface-page`, `--wt-surface-card`, `--wt-text-body`, `--wt-text-muted`,
`--wt-accent`, `--wt-accent-text`, `--wt-success`, `--wt-gradient-primary`, and
the rest. They resolve to Tailwind's own theme variables. Use either the class
or the token; the tokens are there for when intent reads better than a shade.

The `BrandColors`, `BrandTypography` and `BrandFoundations` cards enumerate the
full system. They are **reference cards — never compose with them**; they
document the classes and tokens to use directly.

### Where the truth lives

Read `_ds/<folder>/styles.css` and the files it imports for the compiled
utilities and the Geist `@font-face` rules. Each component's real API is its
`<Name>.d.ts`, and `<Name>.prompt.md` carries its props and usage. Prefer those
over guessing — every variant name above is enumerated there.

### A typical screen

```jsx
const { Button, Card, CardContent, CardHeader, CardTitle, Badge, StatusBadge } = window.WatchThis;

<div className="dark antialiased bg-gray-950 text-gray-100 min-h-screen p-8">
  <div className="mx-auto max-w-5xl">
    <h1 className="text-3xl font-bold text-white">Weekend Watchlist</h1>
    <p className="mt-2 text-gray-400">Shared with Ana and Marcus · 12 titles</p>

    <div className="mt-8 grid gap-4 sm:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle>Severance</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge status="watching" />
            <Badge variant="genre">Sci-Fi</Badge>
            <Badge variant="rating">★ 8.4</Badge>
          </div>
        </CardContent>
      </Card>
    </div>

    <div className="mt-6 flex gap-3">
      <Button>Add a title</Button>
      <Button variant="outline">Share</Button>
    </div>
  </div>
</div>
```
