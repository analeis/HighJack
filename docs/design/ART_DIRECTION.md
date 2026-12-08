# Art Direction

> Status: v0.3.1 — the direction below is implemented at token and logo
> level; illustration-scale artwork is future work.

## Identity thesis

**HIGH + JACK** — one word, two energies:

- **HIGH**: upward motion, rising stacks, jackpot direction, the lift of a
  card leaving the deck.
- **JACK**: the pot, the prize, and the mischievous act of taking it.

The mark expresses both in a single gesture: a card lifting off a chip,
carrying an upward-arrow cutout. Nothing else needs to be said.

## Mood targets

| We are                   | We are not               |
| ------------------------ | ------------------------ |
| Restrained, near-neutral | Neon Vegas casino floor  |
| One considered accent    | Corporate SaaS dashboard |
| Quietly confident        | Cartoonish clip-art      |
| High-contrast, readable  | Visually noisy           |

## Color language

One material family, two grounds. The website is printed stock; the game is
the table; the diagnostics console is an instrument panel.

- **Ink** (`--hj-color-ink-*`): the warm near-black lacquer of the game and
  admin surfaces. Not a neutral grey.
- **Paper** (`--hj-color-paper-*`): the website ground, and the text on ink.
- **Stone** (`--hj-color-stone-*`): secondary text on either ground.
- **One brass** (`--hj-color-brass-*`): the only accent. The primary action,
  the active item and key numbers. It never fills a large surface; if
  everything is brass, nothing is.
- **Oxblood** (`--hj-color-oxblood-*`): risk, loss, refusal.
- **Baize** (`--hj-color-baize-*`): the table itself, and success.
- **Violet** (`--hj-color-violet-*`): rare, for player identity only.

Semantic colours never decorate. Every text pairing clears WCAG AA on its
ground; brass on paper uses the darker steps.

## Typography

- **Fraunces** (display): a high-contrast serif at weight 500–600 with tight
  leading. The club prospectus, not a startup landing page.
- **Instrument Sans** (body/UI): a quiet grotesque that stays readable at
  small sizes; labels are sentence case, not shouted.
- **IBM Plex Mono** (numerals): tabular money counters and machine text only.

## Shape & material

- Drawn corners (2–8px), not soft blobs. Sections are separated by whitespace
  and a hairline, not by walls of cards; a card appears only when the content
  is genuinely card-shaped.
- Elevation belongs to overlays. Everything else layers tonally.
- Atmosphere is a single pure-CSS radial wash (`hj-paper-bg` on the website,
  `hj-ink-bg` in the game), never a texture image.

## Icon language

24×24 grid, 2px strokes, open forms, rounded joins. One accent color per
icon maximum (see `assets/source/icons/`). Icons support labels; they never
replace them where meaning matters.

## Motion philosophy

- Motion communicates **cause and consequence**, never decoration: chips
  slide because money moved; a card flips because an event fired.
- Durations: 120ms feedback, 200ms transitions, 360ms reveals; spring ease
  reserved for reward moments.
- `prefers-reduced-motion` collapses animation to instant states — the game
  remains fully playable without it.

## Board / card / token philosophy

- **Board**: a ring of spaces like a table path — tactile, top-down-ish,
  generous spacing over density.
- **Cards**: cream stock, gold trim moments, one clear glyph per card.
  Text on cards is large; nobody squints at a party.
- **Tokens/pieces**: simple silhouettes distinguishable in peripheral
  vision; color-blind safe via shape+pattern, never hue alone.

## Logo usage

- Mark works at 16px (favicon) through billboard scale; minimum clear space
  equals the chip radius.
- Wordmark is typeset in Bricolage Grotesque bold ("High" cream, "Jack"
  gold) rather than baked into vectors — it stays crisp everywhere and the
  font ships with the product.
