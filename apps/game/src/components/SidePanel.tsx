import { Show } from 'solid-js';
import type { JSX } from 'solid-js';
import { Money } from '@highjack/ui';
import { currentPlayer, myHoldings } from '../state/game-store.ts';
import type { GameView } from '../state/game-store.ts';
import { playerStatusLabel } from './labels.ts';

/**
 * The side panel: the match at a glance.
 *
 * Hidden on narrow viewports, where the strip in the dock carries the same
 * facts. Both read the same view, so neither is a second source of truth.
 */
export function SidePanel(props: { state: GameView }): JSX.Element {
  const state = () => props.state;
  const me = () => state().players.find((p) => p.id === state().playerId) ?? null;
  const turnPlayer = () => currentPlayer(state());
  const holdings = () => myHoldings(state());
  return (
    <aside
      aria-label="Match information"
      class="absolute inset-y-0 left-0 z-10 hidden w-72 flex-col gap-6 overflow-y-auto border-r border-line-subtle bg-ink-950/95 p-6 md:flex"
    >
      <section>
        <h2 class="m-0 text-xs font-normal text-stone-500">Now playing</h2>
        <p class="mb-0 mt-1 font-display text-2xl text-paper-100">
          {turnPlayer()?.name ?? 'No one'}
        </p>
        <p class="mb-0 mt-1 text-sm text-stone-400">
          Round {state().turn.round} · {turnPhaseLabel(state().turn.phase)}
        </p>
        <Show when={state().turn.doublesStreak > 0}>
          <p class="mb-0 mt-2 text-sm text-brass-400">
            {state().turn.doublesStreak === 1
              ? 'A double'
              : `${state().turn.doublesStreak} doubles in a row`}
          </p>
        </Show>
      </section>

      <section>
        <h2 class="m-0 border-t border-line-subtle pt-5 text-[0.6875rem] font-semibold uppercase tracking-[0.16em] text-stone-500">
          Your seat
        </h2>
        <Show when={me()} fallback={<p class="mb-0 mt-3 text-sm text-stone-500">Not seated</p>}>
          {(p) => (
            <dl class="m-0 mt-3 space-y-2 text-sm">
              <Row label="Seat" value={String(p().seat + 1)} />
              <Row label="Chips" value={<Money amount={p().money} />} />
              <Row label="State" value={playerStatusLabel(p().status)} />
            </dl>
          )}
        </Show>
        <Show when={holdings().length > 0}>
          <h3 class="mb-0 mt-5 text-[0.6875rem] font-semibold uppercase tracking-[0.16em] text-stone-500">
            Holdings
          </h3>
          <ul class="mb-0 mt-2 list-none space-y-1.5 p-0 text-sm text-stone-400">
            {holdings().map((space) => (
              <li class="flex items-baseline justify-between gap-2">
                <span class="truncate">{space.name}</span>
                <span class="font-mono text-xs text-stone-500">
                  {space.level > 0 ? `L${space.level}` : ''}
                </span>
              </li>
            ))}
          </ul>
        </Show>
      </section>

      <section>
        <h2 class="m-0 border-t border-line-subtle pt-5 text-[0.6875rem] font-semibold uppercase tracking-[0.16em] text-stone-500">
          Players
        </h2>
        <ul class="mb-0 mt-3 list-none space-y-2 p-0 text-sm">
          {state().players.map((p) => {
            const isTurn = p.seat === state().turn.currentSeat && p.status === 'active';
            return (
              <li class="flex items-center justify-between gap-2">
                <span class="flex min-w-0 items-center gap-2">
                  <span
                    class="h-1.5 w-1.5 shrink-0 rounded-full"
                    classList={{ 'bg-brass-500': isTurn, 'bg-ink-500': !isTurn }}
                    aria-hidden="true"
                  />
                  <span
                    class="truncate"
                    classList={{ 'text-paper-100': isTurn, 'text-stone-400': !isTurn }}
                  >
                    {p.name}
                    {p.isHost ? ' · host' : ''}
                    {isTurn ? <span class="sr-only"> (their turn)</span> : null}
                  </span>
                </span>
                <span class="hj-numerals shrink-0 text-stone-400">
                  {p.money.toLocaleString('en-US')}
                </span>
              </li>
            );
          })}
        </ul>
      </section>

      <Show when={state().lastRoll}>
        {(roll) => (
          <section>
            <h2 class="m-0 border-t border-line-subtle pt-5 text-[0.6875rem] font-semibold uppercase tracking-[0.16em] text-stone-500">
              Last roll
            </h2>
            <p class="mb-0 mt-2 font-display text-3xl text-paper-100">
              {roll().die1} + {roll().die2} = {roll().die1 + roll().die2}
            </p>
          </section>
        )}
      </Show>
    </aside>
  );
}

function Row(props: { label: string; value: JSX.Element }): JSX.Element {
  return (
    <div class="flex items-center justify-between gap-2">
      <dt class="text-stone-500">{props.label}</dt>
      <dd class="m-0 text-paper-300">{props.value}</dd>
    </div>
  );
}

function turnPhaseLabel(phase: string): string {
  switch (phase) {
    case 'await_roll':
      return 'roll when ready';
    case 'await_buy_decision':
      return 'buy or pass';
    case 'turn_over':
      return 'turn finished';
    default:
      // An unknown future phase must not leave a dangling "Round N · ".
      return 'in play';
  }
}
