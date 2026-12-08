# Design System Reference

> Status: v0.3.0 — implemented in `packages/ui` and consumed by both apps.

## Architecture

```
packages/ui/
├── src/styles/tokens.css   raw CSS custom properties (--hj-*) — SOURCE OF TRUTH
├── src/styles/index.css    Tailwind v4 wiring (@theme inline) + base layer
└── src/components/*.tsx    SolidJS primitives
```

Values are declared **once** as `--hj-*` custom properties; Tailwind's
`@theme inline` maps them to utility namespaces (`bg-brass-500`,
`font-display`, `shadow-raised`, …). Apps import a single stylesheet:

```css
@import '@highjack/ui/styles/index.css';
```

## One material family, two grounds

| Ground    | Used by                  | Rule                                                        |
| --------- | ------------------------ | ----------------------------------------------------------- |
| **Paper** | The website              | Warm printed stock; ink text; hairlines in ink at low alpha |
| **Ink**   | Game client, diagnostics | Lacquered dark; paper text; hairlines in paper at low alpha |

A component that has to work on both grounds uses `text-inherit`,
`border-current`, or explicit per-ground utilities. `line-subtle` is for ink,
`line-ink-subtle` is for paper.

## Token groups

| Group     | Examples                                                                   | Notes                                                                               |
| --------- | -------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| Ink       | `ink-950…500`, `surface-base/raised/overlay`                               | Warm near-black, not neutral grey.                                                  |
| Paper     | `paper-100/200/300`                                                        | The website ground and text on ink.                                                 |
| Stone     | `stone-400/500/600`                                                        | Secondary text. AA on both grounds.                                                 |
| Brass     | `brass-300…700`                                                            | The only accent: the primary action, active state, key numbers. Never a large fill. |
| Semantics | `oxblood-*`, `baize-*`, `violet-*`                                         | Risk/loss, table/success, rare player jewel. Never decoration.                      |
| Lines     | `line-subtle/strong` (ink ground), `line-ink-subtle/strong` (paper ground) | Translucent so the ground shows through.                                            |
| Type      | `--hj-font-display/body/mono`, scale `--hj-text-xs…5xl`                    | Fraunces (display serif), Instrument Sans (UI), IBM Plex Mono (numerals).           |
| Space     | 4px base, `--hj-space-1…24`                                                |                                                                                     |
| Radii     | sm 2 · md 4 · lg 8 · xl 12 · pill                                          | Drawn corners, not soft blobs.                                                      |
| Elevation | `shadow-card`, `shadow-raised`, `shadow-brass-glow`                        | Reserved for overlays and genuinely floating surfaces.                              |
| Motion    | fast 120 · normal 200 · slow 320, ease-out                                 | Reduced motion collapses everything to instant.                                     |
| Focus     | `--hj-focus-ring`                                                          | Double-ring brass; applied globally via `:focus-visible`.                           |

## Components (`@highjack/ui`)

| Component                       | Purpose                                         | Accessibility contract                                                                                                         |
| ------------------------------- | ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `Button`                        | primary / secondary / ghost / danger × sm/md/lg | Real `<button>`; one filled control per screen; disabled is inert.                                                             |
| `Badge` + `StatusDot` + `Money` | labels & status                                 | A dot and a word, never a filled pill; StatusDot requires a text label; Money renders safe integers only in tabular mono.      |
| `Card` family                   | surface container + header/title/body           | Semantic headings via `CardTitle`.                                                                                             |
| `Switch`                        | boolean toggle                                  | `role="switch"` + `aria-checked` + required label prop.                                                                        |
| `Tabs` + `TabPanel`             | tabbed panels                                   | WAI-ARIA tabs pattern: roving tabindex, Arrow/Home/End, `aria-selected`, labelled tablist. Brass underline for the active tab. |
| `Dialog`                        | modal                                           | Native `<dialog>`: focus trap, Escape, inert background; always titled.                                                        |

Utility classes: `.hj-skip-link`, `.hj-numerals`, `.hj-ink-bg`, `.hj-paper-bg`.

## Conventions

1. Never hard-code a color/size in an app when a token exists.
2. New primitives land in `packages/ui` with tests **before** any app uses
   them ad hoc.
3. Component styling uses Tailwind utilities composed from token mappings;
   the base layer holds only element defaults and semantic patterns.
4. PixiJS rendering never enters this package — the board has its own literal
   mirror of tokens in `apps/game/src/engine/board-stage.ts`. `repo sanity`
   holds that mirror to `tokens.css`, so a palette change cannot leave the
   canvas in the old colours.
5. Status is a dot and a word. Reserve filled badges and pills for nothing.
6. One filled control per screen: if two things look primary, neither is.

## Testing

Primitives carry jsdom tests (`packages/ui/test/`) asserting behavior and
accessibility contracts (roles, aria states, keyboard handling). See
[../development/TESTING.md](../development/TESTING.md).

Related reading: [ART_DIRECTION.md](./ART_DIRECTION.md),
[UI_PRINCIPLES.md](./UI_PRINCIPLES.md).
