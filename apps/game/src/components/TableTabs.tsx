import { createEffect, createMemo, createSignal, For, on, onMount, Show } from 'solid-js';
import type { JSX } from 'solid-js';
import {
  DEFAULT_CONFIG,
  validateConfig,
  type ActionType,
  type GameConfig,
} from '@highjack/protocol';
import { Button, TabPanel, Tabs } from '@highjack/ui';
import type { GameView } from '../state/game-store.ts';
import { PlayerMark, PLAYER_COLOR_IDS, PLAYER_HUES, PLAYER_MARK_IDS } from './PlayerMark.tsx';
import { RuleEditor } from './RuleEditor.tsx';

const TAB_DEFS = [
  { id: 'members', label: 'Members' },
  { id: 'rules', label: 'Rules' },
  { id: 'you', label: 'You' },
] as const;

/**
 * The table half of the modal: members, house rules, and your own seat.
 * The shell around it owns the server rail and the ready/start footer, so the
 * panel never has to move when the match state changes.
 */
export function TableTabs(props: {
  view: GameView;
  onAct: (type: ActionType, extra?: Record<string, unknown>) => Promise<void>;
  pending: boolean;
}): JSX.Element {
  let heading: HTMLHeadingElement | undefined;
  onMount(() => heading?.focus());
  const [tab, setTab] = createSignal<string>('members');

  return (
    <div>
      <div class="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h1
          ref={heading}
          tabIndex={-1}
          class="m-0 font-display text-3xl text-paper-100 focus:outline-none"
        >
          The table
        </h1>
        <span class="font-mono text-xs text-stone-500">{props.view.matchId}</span>
      </div>

      <Tabs
        class="mt-5 border-b border-line-subtle"
        tabs={[...TAB_DEFS]}
        value={tab()}
        onChange={setTab}
        label="Table sections"
      />

      <TabPanel active={tab() === 'members'} id="members" class="pt-6">
        <MembersPanel view={props.view} />
      </TabPanel>
      <TabPanel active={tab() === 'rules'} id="rules" class="pt-6">
        <RulesPanel view={props.view} onAct={props.onAct} pending={props.pending} />
      </TabPanel>
      <TabPanel active={tab() === 'you'} id="you" class="pt-6">
        <SeatPanel view={props.view} onAct={props.onAct} pending={props.pending} />
      </TabPanel>
    </div>
  );
}

function MembersPanel(props: { view: GameView }): JSX.Element {
  const roster = createMemo(() => props.view.players.toSorted((a, b) => a.seat - b.seat));
  return (
    <section aria-label="Members">
      <div class="flex items-baseline justify-between gap-3">
        <p class="m-0 text-sm text-paper-300">
          {roster().length} seated
          <span class="mx-2 text-stone-600" aria-hidden="true">
            ·
          </span>
          {roster().filter((p) => p.ready).length} ready
        </p>
        <span class="text-xs text-stone-500">Share the link to fill the table</span>
      </div>
      <ul class="m-0 mt-4 list-none divide-y divide-line-subtle p-0">
        <For each={roster()}>
          {(player) => (
            <li class="flex items-center gap-3 py-3 first:pt-0">
              <span class="w-5 shrink-0 font-mono text-xs text-stone-500">{player.seat + 1}</span>
              <PlayerMark icon={player.icon} color={player.color} />
              <span class="min-w-0 flex-1 truncate text-sm text-paper-100">
                {player.name}
                <Show when={player.id === props.view.playerId}>
                  <span class="ml-2 text-xs text-stone-500">you</span>
                </Show>
              </span>
              <Show when={player.isHost}>
                <span class="text-[0.625rem] font-semibold uppercase tracking-[0.14em] text-brass-500">
                  Host
                </span>
              </Show>
              <span
                class={`text-[0.625rem] font-semibold uppercase tracking-[0.14em] ${
                  player.ready ? 'text-baize-400' : 'text-stone-500'
                }`}
              >
                {player.ready ? 'Ready' : 'Waiting'}
              </span>
            </li>
          )}
        </For>
      </ul>
    </section>
  );
}

function RulesPanel(props: {
  view: GameView;
  onAct: (type: ActionType, extra?: Record<string, unknown>) => Promise<void>;
  pending: boolean;
}): JSX.Element {
  const me = () => props.view.players.find((p) => p.id === props.view.playerId) ?? null;
  const isHost = () => me()?.isHost ?? false;
  const [rules, setRules] = createSignal<GameConfig>(props.view.config ?? DEFAULT_CONFIG);
  const rulesValid = createMemo(() => validateConfig(rules()).ok);

  createEffect(
    on(
      () => props.view.config,
      (config) => {
        if (config) setRules(config);
      },
    ),
  );

  return (
    <section aria-label="House rules">
      <RulesSummary config={rules()} />
      <Show
        when={isHost()}
        fallback={<p class="mt-5 mb-0 text-xs text-stone-500">Only the host can change these.</p>}
      >
        <details class="mt-5 border-t border-line-subtle pt-4">
          <summary class="cursor-pointer select-none text-sm font-semibold text-paper-300 hover:text-paper-100">
            Edit the rules
            <span class="ml-2 font-normal text-stone-500">clears every ready</span>
          </summary>
          <div class="mt-5">
            <RuleEditor config={rules()} onChange={setRules} idPrefix="lobby" />
            <Button
              variant="primary"
              size="sm"
              class="mt-5"
              disabled={props.pending || !rulesValid()}
              onClick={() => void props.onAct('configure_match', { config: rules() })}
            >
              Apply rules
            </Button>
          </div>
        </details>
      </Show>
    </section>
  );
}

function SeatPanel(props: {
  view: GameView;
  onAct: (type: ActionType, extra?: Record<string, unknown>) => Promise<void>;
  pending: boolean;
}): JSX.Element {
  const me = () => props.view.players.find((p) => p.id === props.view.playerId) ?? null;
  const [name, setName] = createSignal(me()?.name ?? '');
  const [icon, setIcon] = createSignal(me()?.icon ?? 'chip');
  const [color, setColor] = createSignal(me()?.color ?? 'brass');
  const changed = (): boolean =>
    !!me() && (name().trim() !== me()!.name || icon() !== me()!.icon || color() !== me()!.color);

  return (
    <section aria-label="Your seat">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!changed()) return;
          void props.onAct('player_profile', { name: name().trim(), icon: icon(), color: color() });
        }}
      >
        <div class="flex items-center gap-3 border-b border-line-subtle pb-5">
          <PlayerMark icon={icon()} color={color()} class="h-10 w-10" />
          <div>
            <p class="m-0 font-display text-xl text-paper-100">{name().trim() || 'Your seat'}</p>
            <p class="m-0 text-xs text-stone-500">This is the chip other players see.</p>
          </div>
        </div>

        <label class="mb-2 mt-5 block text-sm text-paper-300" for="lobby-name">
          Display name
        </label>
        <input
          id="lobby-name"
          class="w-full rounded-md border border-line-strong bg-ink-950 px-3 py-2 text-sm text-paper-100 outline-none transition-colors focus:border-brass-500"
          maxlength={32}
          value={name()}
          onInput={(e) => setName(e.currentTarget.value)}
        />

        <fieldset class="m-0 mt-5 border-0 p-0">
          <legend class="mb-2 p-0 text-sm text-paper-300">Mark</legend>
          <div class="flex flex-wrap gap-2">
            <For each={PLAYER_MARK_IDS}>
              {(mark) => (
                <button
                  type="button"
                  aria-label={`${mark} mark`}
                  aria-pressed={icon() === mark}
                  onClick={() => setIcon(mark)}
                  class={`cursor-pointer rounded-md border p-1 transition-colors ${
                    icon() === mark
                      ? 'border-brass-500 bg-brass-500/10'
                      : 'border-line-subtle hover:border-line-strong'
                  }`}
                >
                  <PlayerMark icon={mark} color={color()} />
                </button>
              )}
            </For>
          </div>
        </fieldset>

        <fieldset class="m-0 mt-5 border-0 p-0">
          <legend class="mb-2 p-0 text-sm text-paper-300">Color</legend>
          <div class="flex flex-wrap gap-2">
            <For each={PLAYER_COLOR_IDS}>
              {(hue) => (
                <button
                  type="button"
                  aria-label={`${hue} color`}
                  aria-pressed={color() === hue}
                  onClick={() => setColor(hue)}
                  class={`h-8 w-8 cursor-pointer rounded-full border-2 transition-transform ${
                    color() === hue
                      ? 'scale-110 border-paper-100'
                      : 'border-transparent hover:scale-105'
                  }`}
                  style={{ 'background-color': PLAYER_HUES[hue] }}
                />
              )}
            </For>
          </div>
        </fieldset>

        <Button
          type="submit"
          variant="primary"
          size="sm"
          class="mt-5"
          disabled={props.pending || !changed()}
        >
          Save seat
        </Button>
      </form>
    </section>
  );
}

function RulesSummary(props: { config: GameConfig }): JSX.Element {
  const modules = (): string => {
    const c = props.config;
    const enabled: string[] = [];
    if (c.trading.enabled) enabled.push('trading');
    if (c.auctions.enabled) enabled.push('auctions');
    if (c.gambling.enabled) enabled.push('gambling');
    if (c.carnival.enabled) enabled.push('carnival');
    if (c.sports.enabled) enabled.push('sports');
    if (c.cards.enabled) enabled.push('cards');
    if (c.randomEvents.enabled) enabled.push('random events');
    return enabled.length ? enabled.join(' · ') : 'core board only';
  };
  const victory = (): string => {
    const v = props.config.victory;
    if (v.type === 'target_wealth')
      return `first to ${v.targetWealth.toLocaleString('en-US')} chips`;
    if (v.type === 'round_limit') return `most chips after ${v.roundLimit} rounds`;
    return 'last player standing';
  };
  return (
    <dl class="m-0 grid gap-x-8 gap-y-2.5 text-sm sm:grid-cols-2">
      <Row label="Seats">up to {props.config.playerCount.max}</Row>
      <Row label="Starting chips">{props.config.startingMoney.toLocaleString('en-US')}</Row>
      <Row label="Victory">{victory()}</Row>
      <Row label="Modules">{modules()}</Row>
    </dl>
  );
}

function Row(props: { label: string; children: JSX.Element }): JSX.Element {
  return (
    <div class="flex items-baseline justify-between gap-4 border-b border-line-subtle pb-2">
      <dt class="shrink-0 text-stone-500">{props.label}</dt>
      <dd class="m-0 text-right text-paper-300">{props.children}</dd>
    </div>
  );
}
