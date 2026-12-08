import { createMemo, For, Show } from 'solid-js';
import type { JSX } from 'solid-js';
import { validateConfig, type GameConfig } from '@highjack/protocol';

interface Props {
  config: GameConfig;
  onChange: (config: GameConfig) => void;
  idPrefix: string;
}

const label = 'text-[0.6875rem] font-semibold uppercase tracking-[0.16em] text-stone-500';
const field =
  'w-full rounded-md border border-line-strong bg-ink-950 px-3 py-2 text-sm text-paper-100 outline-none transition-colors focus:border-brass-500';

const STARTING_MONEY = [500, 1000, 1500, 2000, 2500];

/**
 * The one rules editor, used before a table is created and by the host inside
 * the lobby. It edits only values the engine models; the board itself is not
 * editable here.
 */
export function RuleEditor(props: Props): JSX.Element {
  const issues = createMemo(() => {
    const result = validateConfig(props.config);
    return result.ok ? [] : result.issues;
  });

  const set = (next: GameConfig): void => props.onChange(next);

  const modules: {
    key: string;
    label: string;
    body: string;
    enabled: (c: GameConfig) => boolean;
    apply: (c: GameConfig, on: boolean) => GameConfig;
  }[] = [
    {
      key: 'trading',
      label: 'Trading & negotiation',
      body: 'Swap property and chips between players.',
      enabled: (c) => c.trading.enabled,
      apply: (c, on) => ({ ...c, trading: { enabled: on } }),
    },
    {
      key: 'auctions',
      label: 'Auctions',
      body: 'Bid for contested property.',
      enabled: (c) => c.auctions.enabled,
      apply: (c, on) => ({ ...c, auctions: { enabled: on } }),
    },
    {
      key: 'gambling',
      label: 'Gambling tables',
      body: 'Wager chips on poker, blackjack and casino games.',
      enabled: (c) => c.gambling.enabled,
      apply: (c, on) =>
        on
          ? { ...c, gambling: { ...c.gambling, enabled: true } }
          : { ...c, gambling: { enabled: false, poker: false, blackjack: false, casino: false } },
    },
    {
      key: 'carnival',
      label: 'Carnival games',
      body: 'Fairground side tables.',
      enabled: (c) => c.carnival.enabled,
      apply: (c, on) => ({ ...c, carnival: { enabled: on } }),
    },
    {
      key: 'sports',
      label: 'Sporting games',
      body: 'Playable events with a stake.',
      enabled: (c) => c.sports.enabled,
      apply: (c, on) => ({ ...c, sports: { enabled: on } }),
    },
    {
      key: 'cards',
      label: 'Treasure cards',
      body: 'Draw a card and take what it deals.',
      enabled: (c) => c.cards.enabled,
      apply: (c, on) => ({ ...c, cards: { enabled: on } }),
    },
    {
      key: 'random-events',
      label: 'Random events',
      body: 'A global event on a fixed interval.',
      enabled: (c) => c.randomEvents.enabled,
      apply: (c, on) => ({ ...c, randomEvents: { ...c.randomEvents, enabled: on } }),
    },
  ];

  return (
    <div class="space-y-7">
      <fieldset class="m-0 border-0 p-0">
        <legend class={`${label} mb-3`}>The table</legend>
        <div class="grid gap-4 sm:grid-cols-3">
          <div>
            <label
              class="mb-1.5 block text-sm text-paper-300"
              for={`${props.idPrefix}-max-players`}
            >
              Max players
            </label>
            <input
              id={`${props.idPrefix}-max-players`}
              class={field}
              type="number"
              min="2"
              max="8"
              value={props.config.playerCount.max}
              onChange={(e) => {
                const n = Number(e.currentTarget.value);
                const max = Number.isFinite(n) ? Math.min(8, Math.max(2, Math.trunc(n))) : 8;
                set({ ...props.config, playerCount: { ...props.config.playerCount, max } });
              }}
            />
          </div>
          <div>
            <label
              class="mb-1.5 block text-sm text-paper-300"
              for={`${props.idPrefix}-starting-money`}
            >
              Starting chips
            </label>
            <select
              id={`${props.idPrefix}-starting-money`}
              class={field}
              value={props.config.startingMoney}
              onChange={(e) =>
                set({ ...props.config, startingMoney: Number(e.currentTarget.value) })
              }
            >
              <For each={STARTING_MONEY}>
                {(amount) => <option value={amount}>{amount.toLocaleString('en-US')}</option>}
              </For>
            </select>
          </div>
          <div>
            <label class="mb-1.5 block text-sm text-paper-300" for={`${props.idPrefix}-victory`}>
              Victory
            </label>
            <select
              id={`${props.idPrefix}-victory`}
              class={field}
              value={props.config.victory.type}
              onChange={(e) =>
                set({
                  ...props.config,
                  victory: {
                    ...props.config.victory,
                    type: e.currentTarget.value as GameConfig['victory']['type'],
                  },
                })
              }
            >
              <option value="last_standing">Last standing</option>
              <option value="target_wealth">Target wealth</option>
              <option value="round_limit">Round limit</option>
            </select>
          </div>
          <Show when={props.config.victory.type === 'target_wealth'}>
            <div>
              <label class="mb-1.5 block text-sm text-paper-300" for={`${props.idPrefix}-target`}>
                Target chips
              </label>
              <input
                id={`${props.idPrefix}-target`}
                class={field}
                type="number"
                min="1"
                value={props.config.victory.targetWealth}
                onChange={(e) => {
                  const n = Number(e.currentTarget.value);
                  if (Number.isFinite(n) && n > 0) {
                    set({
                      ...props.config,
                      victory: { ...props.config.victory, targetWealth: Math.trunc(n) },
                    });
                  }
                }}
              />
            </div>
          </Show>
          <Show when={props.config.victory.type === 'round_limit'}>
            <div>
              <label class="mb-1.5 block text-sm text-paper-300" for={`${props.idPrefix}-rounds`}>
                Round limit
              </label>
              <input
                id={`${props.idPrefix}-rounds`}
                class={field}
                type="number"
                min="1"
                value={props.config.victory.roundLimit}
                onChange={(e) => {
                  const n = Number(e.currentTarget.value);
                  if (Number.isFinite(n) && n > 0) {
                    set({
                      ...props.config,
                      victory: { ...props.config.victory, roundLimit: Math.trunc(n) },
                    });
                  }
                }}
              />
            </div>
          </Show>
        </div>
      </fieldset>

      <fieldset class="m-0 border-0 p-0">
        <legend class={`${label} mb-3`}>Modules</legend>
        <div class="grid gap-x-8 gap-y-4 sm:grid-cols-2">
          <For each={modules}>
            {(module) => (
              <div>
                <div class="flex items-start gap-3">
                  <input
                    id={`${props.idPrefix}-${module.key}`}
                    type="checkbox"
                    checked={module.enabled(props.config)}
                    onChange={(e) => set(module.apply(props.config, e.currentTarget.checked))}
                    class="mt-1 h-4 w-4 shrink-0 accent-brass-500"
                  />
                  <label for={`${props.idPrefix}-${module.key}`} class="cursor-pointer">
                    <span class="block text-sm text-paper-100">{module.label}</span>
                    <span class="block text-xs leading-relaxed text-stone-500">{module.body}</span>
                  </label>
                </div>
                <Show when={module.key === 'gambling' && props.config.gambling.enabled}>
                  <div class="mt-2 ml-7 flex flex-wrap gap-x-4 gap-y-1.5">
                    {(
                      [
                        ['poker', 'Poker'],
                        ['blackjack', 'Blackjack'],
                        ['casino', 'Casino'],
                      ] as const
                    ).map(([key, name]) => (
                      <label class="flex items-center gap-1.5 text-xs text-stone-400">
                        <input
                          type="checkbox"
                          checked={props.config.gambling[key]}
                          onChange={(e) =>
                            set({
                              ...props.config,
                              gambling: {
                                ...props.config.gambling,
                                [key]: e.currentTarget.checked,
                              },
                            })
                          }
                          class="h-3.5 w-3.5 accent-brass-500"
                        />
                        {name}
                      </label>
                    ))}
                  </div>
                </Show>
                <Show when={module.key === 'random-events' && props.config.randomEvents.enabled}>
                  <div class="mt-2 ml-7 flex items-center gap-2">
                    <label class="text-xs text-stone-400" for={`${props.idPrefix}-event-interval`}>
                      Every
                    </label>
                    <input
                      id={`${props.idPrefix}-event-interval`}
                      class={`${field} max-w-24 py-1 text-xs`}
                      type="number"
                      min="1"
                      value={props.config.randomEvents.intervalTicks}
                      onChange={(e) => {
                        const n = Number(e.currentTarget.value);
                        if (Number.isFinite(n) && n > 0) {
                          set({
                            ...props.config,
                            randomEvents: {
                              ...props.config.randomEvents,
                              intervalTicks: Math.trunc(n),
                            },
                          });
                        }
                      }}
                    />
                    <span class="text-xs text-stone-400">turns</span>
                  </div>
                </Show>
              </div>
            )}
          </For>
        </div>
      </fieldset>

      <fieldset class="m-0 border-0 p-0">
        <legend class={`${label} mb-3`}>Property rules</legend>
        <div class="grid gap-4 sm:grid-cols-2">
          <div>
            <label class="mb-1.5 block text-sm text-paper-300" for={`${props.idPrefix}-go-bonus`}>
              Passing Start bonus
            </label>
            <input
              id={`${props.idPrefix}-go-bonus`}
              class={field}
              type="number"
              min="0"
              value={props.config.propertyRules.passingGoBonus}
              onChange={(e) => {
                const n = Number(e.currentTarget.value);
                if (Number.isFinite(n) && n >= 0) {
                  set({
                    ...props.config,
                    propertyRules: { ...props.config.propertyRules, passingGoBonus: Math.trunc(n) },
                  });
                }
              }}
            />
          </div>
          <label class="flex items-start gap-3 pt-6">
            <input
              type="checkbox"
              checked={props.config.propertyRules.doublesExtraRoll}
              onChange={(e) =>
                set({
                  ...props.config,
                  propertyRules: {
                    ...props.config.propertyRules,
                    doublesExtraRoll: e.currentTarget.checked,
                  },
                })
              }
              class="mt-1 h-4 w-4 accent-brass-500"
            />
            <span>
              <span class="block text-sm text-paper-100">Doubles grant an extra roll</span>
              <span class="block text-xs text-stone-500">
                Capped by the streak limit the engine enforces.
              </span>
            </span>
          </label>
        </div>
      </fieldset>

      <Show when={issues().length > 0}>
        <div role="alert" class="border-l-2 border-oxblood-500 pl-4">
          <p class="m-0 text-sm font-semibold text-oxblood-400">This ruleset cannot be played</p>
          <ul class="mt-1 mb-0 list-disc pl-4 text-xs leading-relaxed text-stone-400">
            <For each={issues().slice(0, 4)}>
              {(issue) => (
                <li>
                  <span class="font-mono text-stone-500">{issue.path}</span> {issue.message}
                </li>
              )}
            </For>
          </ul>
        </div>
      </Show>
    </div>
  );
}
