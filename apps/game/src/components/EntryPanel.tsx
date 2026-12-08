import { createMemo, createSignal, Show } from 'solid-js';
import type { JSX } from 'solid-js';
import { DEFAULT_CONFIG, validateConfig, type GameConfig } from '@highjack/protocol';
import { Button } from '@highjack/ui';
import { gameStore } from '../state/game-store.ts';
import { RuleEditor } from './RuleEditor.tsx';

/**
 * The entry half of the table modal: name, two ways in, and the rules for a
 * new table. It is not a screen of its own; the modal swaps this panel for the
 * table tabs once a seat exists.
 */
export function EntryPanel(props: {
  name: string;
  setName: (v: string) => void;
  onEnter: (config: GameConfig) => void;
  onJoin: (matchId: string) => void;
  busy: boolean;
  /** A shared link's match id. Prefilled, but never claimed without confirmation. */
  initialMatchId?: string | undefined;
}): JSX.Element {
  const [matchId, setMatchId] = createSignal(props.initialMatchId ?? '');
  const [config, setConfig] = createSignal<GameConfig>(DEFAULT_CONFIG);
  const rulesValid = createMemo(() => validateConfig(config()).ok);
  const field =
    'w-full rounded-md border border-line-strong bg-ink-950 px-3 py-2.5 text-sm text-paper-100 outline-none transition-colors placeholder:text-stone-500 focus:border-brass-500';

  return (
    <div>
      <h1 class="m-0 font-display text-3xl font-medium text-paper-100">Open a private table</h1>
      <p class="mb-7 mt-3 max-w-md text-sm leading-relaxed text-stone-400">
        The server handles the dice, the money and the rules. You bring the people.
      </p>

      <label
        class="mb-2 block text-xs font-semibold uppercase tracking-[0.14em] text-stone-400"
        for="display-name"
      >
        Display name
      </label>
      <input
        id="display-name"
        class={field}
        maxlength={32}
        value={props.name}
        onInput={(e) => props.setName(e.currentTarget.value)}
      />

      <Button
        variant="primary"
        onClick={() => props.onEnter(config())}
        disabled={props.busy || !rulesValid()}
        class="mt-4 w-full"
      >
        {props.busy ? 'Creating match…' : 'Create a table'}
      </Button>

      <details class="mt-5 border-t border-line-subtle pt-5">
        <summary class="cursor-pointer select-none text-sm font-semibold text-paper-300 hover:text-paper-100">
          House rules
          <span class="ml-2 font-normal text-stone-500">starting chips, victory, modules</span>
        </summary>
        <div class="mt-5">
          <RuleEditor config={config()} onChange={setConfig} idPrefix="create" />
          <Show when={!rulesValid()}>
            <p class="mb-0 mt-4 text-xs text-oxblood-400">
              Fix the rules above before opening the table.
            </p>
          </Show>
        </div>
      </details>

      <div class="my-7 flex items-center gap-3 text-[0.62rem] uppercase tracking-[0.18em] text-stone-500">
        <span class="h-px flex-1 bg-line-subtle" />
        or join one
        <span class="h-px flex-1 bg-line-subtle" />
      </div>

      <label
        class="mb-2 block text-xs font-semibold uppercase tracking-[0.14em] text-stone-400"
        for="join-match"
      >
        Match id
      </label>
      <div class="flex gap-2">
        <input
          id="join-match"
          class={`${field} font-mono`}
          placeholder="m_…"
          value={matchId()}
          onInput={(e) => setMatchId(e.currentTarget.value)}
        />
        <Button
          onClick={() => props.onJoin(matchId())}
          disabled={props.busy || matchId().trim() === ''}
        >
          Join
        </Button>
      </div>

      <Show when={props.busy}>
        <p role="status" class="mt-4 text-sm text-stone-400">
          Waking the table. A sleeping server can take a few seconds to answer.
        </p>
      </Show>
      <Show when={gameStore.lastError()}>
        {(msg) => (
          <p role="alert" class="mt-4 text-sm text-oxblood-400">
            {msg()}
          </p>
        )}
      </Show>
    </div>
  );
}
