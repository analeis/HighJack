import { createMemo, createSignal, Show } from 'solid-js';
import type { JSX } from 'solid-js';
import { DEFAULT_CONFIG, validateConfig, type GameConfig } from '@highjack/protocol';
import { Button } from '@highjack/ui';
import { gameStore } from '../state/game-store.ts';
import { SERVER_URL } from '../server-url.ts';
import { RuleEditor } from './RuleEditor.tsx';

/**
 * The entry screen: a name, two ways in, and the rules for a new table.
 *
 * Creating and joining are separate paths. The display name is shared because
 * the server needs it either way, and the rules editor applies only to a table
 * this player creates.
 */
export function Lobby(props: {
  name: string;
  setName: (v: string) => void;
  onEnter: (config: GameConfig) => void;
  onJoin: (matchId: string) => void;
  busy: boolean;
  /** A shared link's match id. Prefilled, but never claimed without confirmation. */
  initialMatchId?: string;
}): JSX.Element {
  const [matchId, setMatchId] = createSignal(props.initialMatchId ?? '');
  const [config, setConfig] = createSignal<GameConfig>(DEFAULT_CONFIG);
  const rulesValid = createMemo(() => validateConfig(config()).ok);
  const field =
    'w-full rounded-md border border-line-strong bg-ink-950 px-3 py-2.5 text-sm text-paper-100 outline-none transition-colors placeholder:text-stone-500 focus:border-brass-500';

  return (
    <main class="flex flex-1 justify-center overflow-y-auto p-5 sm:p-8">
      <div class="my-auto grid w-full max-w-5xl overflow-hidden rounded-lg border border-line-subtle bg-ink-900/70 shadow-raised md:grid-cols-[0.8fr_1.2fr]">
        {/* A quiet table motif, not a fake board. Hidden from assistive tech. */}
        <aside
          aria-hidden="true"
          class="relative hidden flex-col justify-between border-r border-line-subtle bg-baize-700 p-8 md:flex"
        >
          <div class="grid grid-cols-5 gap-1 opacity-70">
            {Array.from({ length: 25 }, (_, i) => (
              <div
                class={`aspect-square rounded-[2px] border border-paper-100/15 ${
                  i === 6 || i === 8 || i === 16
                    ? 'bg-brass-500/40'
                    : i === 12
                      ? 'bg-paper-100/20'
                      : 'bg-ink-950/30'
                }`}
              />
            ))}
          </div>
          <div>
            <p class="m-0 font-mono text-[0.62rem] uppercase tracking-[0.22em] text-paper-300/60">
              HighJack · private tables
            </p>
            <p class="m-0 mt-4 font-display text-3xl leading-tight text-paper-100">
              A table for people you know.
            </p>
            <p class="m-0 mt-3 text-sm leading-relaxed text-paper-300/75">
              No account, no matchmaking. One link, one table, one authoritative server.
            </p>
          </div>
        </aside>

        <div class="bg-ink-950/50 p-7 sm:p-9">
          <p class="m-0 font-mono text-[0.62rem] uppercase tracking-[0.22em] text-brass-500 md:hidden">
            HighJack · private tables
          </p>
          <h1 class="mb-0 mt-3 font-display text-3xl font-medium text-paper-100 md:mt-0">
            Open a private table
          </h1>
          <p class="mb-7 mt-3 text-sm leading-relaxed text-stone-400">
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
                <p class="mt-4 mb-0 text-xs text-oxblood-400">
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

          <p class="mb-0 mt-7 border-t border-line-subtle pt-5 text-xs text-stone-500">
            Server: <code class="font-mono text-stone-400">{SERVER_URL}</code>
          </p>
        </div>
      </div>
    </main>
  );
}
