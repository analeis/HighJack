import { createSignal, For, Show } from 'solid-js';
import type { JSX } from 'solid-js';

interface PreviewSpace {
  name: string;
  price: number;
  rent: number;
  band: string;
}

/**
 * The hero board.
 *
 * A stylised table, not a simulation: the ring is decorative and only the
 * property tiles are controls. Selecting one (hover, focus or click) shows its
 * name, price and rent in the middle. Nothing here claims a mechanic that does
 * not exist; every figure is illustrative and the board is not a game view.
 */
const PROPERTIES: PreviewSpace[] = [
  { name: 'Copper Row', price: 120, rent: 12, band: 'bg-brass-500' },
  { name: 'Lantern Walk', price: 180, rent: 18, band: 'bg-baize-500' },
  { name: 'The Mint', price: 240, rent: 24, band: 'bg-violet-500' },
  { name: 'Oxblood Alley', price: 300, rent: 30, band: 'bg-oxblood-500' },
  { name: 'Ivory Court', price: 320, rent: 32, band: 'bg-paper-300' },
  { name: 'Brass Square', price: 360, rent: 36, band: 'bg-brass-500' },
  { name: 'The Vault', price: 400, rent: 40, band: 'bg-baize-500' },
  { name: 'HighJack Hall', price: 500, rent: 50, band: 'bg-oxblood-500' },
];

const SIDE = 9;
const PROPERTY_CELLS = [2, 5, 11, 14, 19, 22, 27, 30];
const PROPERTY_INDEX_BY_CELL = new Map(PROPERTY_CELLS.map((cell, index) => [cell, index]));
const CORNER_LABELS = new Map([
  [0, 'GO'],
  [8, 'JAIL'],
  [17, 'BONUS'],
  [24, 'JACK'],
]);

function perimeter(size: number): { row: number; col: number }[] {
  const cells: { row: number; col: number }[] = [];
  for (let col = size - 1; col >= 0; col--) cells.push({ row: size - 1, col });
  for (let row = size - 2; row >= 0; row--) cells.push({ row, col: 0 });
  for (let col = 1; col < size; col++) cells.push({ row: 0, col });
  for (let row = 1; row < size - 1; row++) cells.push({ row, col: size - 1 });
  return cells;
}

const CELLS = perimeter(SIDE);

export function BoardPreview(): JSX.Element {
  const [selected, setSelected] = createSignal<PreviewSpace>(PROPERTIES[0]!);

  return (
    <div
      class="relative w-full max-w-[34rem] rounded-lg border border-line-subtle bg-ink-950 p-2 shadow-raised"
      role="group"
      aria-label="Board preview: choose a property to see its price and rent"
    >
      <div class="grid aspect-square w-full grid-cols-9 grid-rows-9 gap-px">
        <For each={CELLS}>
          {(cell, i) => {
            const current = PROPERTY_INDEX_BY_CELL.get(i());
            const space = current === undefined ? undefined : PROPERTIES[current];
            const cornerLabel = CORNER_LABELS.get(i());
            return (
              <div
                style={{
                  'grid-row': `${cell.row + 1}`,
                  'grid-column': `${cell.col + 1}`,
                }}
                class="relative"
              >
                <Show
                  when={space}
                  fallback={
                    <div
                      aria-hidden="true"
                      class={`flex h-full w-full items-center justify-center border border-line-subtle bg-ink-900 ${
                        cornerLabel ? 'bg-ink-800' : ''
                      }`}
                    >
                      <Show when={cornerLabel}>
                        <span class="text-[0.45rem] font-semibold uppercase tracking-[0.1em] text-stone-400">
                          {cornerLabel}
                        </span>
                      </Show>
                    </div>
                  }
                >
                  {(choice) => (
                    <button
                      type="button"
                      aria-label={`${choice().name}: ${choice().price} chips, rent ${choice().rent}`}
                      aria-pressed={selected() === choice()}
                      onMouseEnter={() => setSelected(choice())}
                      onFocus={() => setSelected(choice())}
                      onClick={() => setSelected(choice())}
                      class="group flex h-full w-full cursor-pointer flex-col items-stretch border border-line-subtle bg-ink-900 p-0 transition-colors duration-fast hover:border-brass-600 aria-pressed:border-brass-500"
                    >
                      <span class={`h-1.5 w-full ${choice().band}`} aria-hidden="true" />
                      <span class="flex flex-1 items-center justify-center">
                        <span class="h-1 w-1 rounded-full bg-stone-500 group-hover:bg-brass-400" />
                      </span>
                    </button>
                  )}
                </Show>
              </div>
            );
          }}
        </For>

        {/* The table in the middle: the selected property, always in text. */}
        <div
          style={{ 'grid-row': '2 / span 7', 'grid-column': '2 / span 7' }}
          class="flex flex-col justify-between border border-brass-700/50 bg-baize-700 p-4 sm:p-6"
        >
          <div class="flex items-baseline justify-between gap-3">
            <span class="text-[0.55rem] font-semibold uppercase tracking-[0.22em] text-paper-300">
              On the table
            </span>
            <span class="font-mono text-[0.55rem] uppercase tracking-[0.18em] text-paper-300/85">
              HighJack
            </span>
          </div>

          <div aria-live="polite">
            <p class="m-0 font-display text-xl leading-tight text-paper-100 sm:text-3xl">
              {selected().name}
            </p>
            <dl class="m-0 mt-3 flex gap-6 text-paper-300">
              <div>
                <dt class="m-0 text-[0.55rem] uppercase tracking-[0.16em]">Price</dt>
                <dd class="m-0 hj-numerals text-sm text-paper-100 sm:text-base">
                  {selected().price}
                </dd>
              </div>
              <div>
                <dt class="m-0 text-[0.55rem] uppercase tracking-[0.16em]">Rent</dt>
                <dd class="m-0 hj-numerals text-sm text-paper-100 sm:text-base">
                  {selected().rent}
                </dd>
              </div>
            </dl>
          </div>

          <div class="flex items-center justify-between gap-3">
            <div class="flex gap-1.5" aria-hidden="true">
              <Die value={3} />
              <Die value={4} />
            </div>
            <span class="text-[0.55rem] uppercase tracking-[0.16em] text-paper-300/85">
              Choose a tile
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

/** A real die face: pips, not a numeral in a box. */
function Die(props: { value: number }): JSX.Element {
  const layouts: Record<number, readonly number[]> = {
    1: [4],
    2: [0, 8],
    3: [0, 4, 8],
    4: [0, 2, 6, 8],
    5: [0, 2, 4, 6, 8],
    6: [0, 2, 3, 5, 6, 8],
  };
  const pips = (): readonly number[] => layouts[props.value] ?? [];
  return (
    <span
      aria-hidden="true"
      class="grid h-5 w-5 grid-cols-3 grid-rows-3 gap-px rounded-sm bg-paper-100 p-1"
    >
      {Array.from({ length: 9 }, (_, i) => (
        <span class={`rounded-full ${pips().includes(i) ? 'bg-ink-950' : ''}`} />
      ))}
    </span>
  );
}
