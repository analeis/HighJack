import { createEffect, createMemo, createSignal, For, on, onMount, Show } from 'solid-js';
import type { JSX } from 'solid-js';
import {
  DEFAULT_CONFIG,
  validateConfig,
  type ActionType,
  type GameConfig,
} from '@highjack/protocol';
import { Button } from '@highjack/ui';
import type { GameView } from '../state/game-store.ts';
import { PlayerMark, PLAYER_COLOR_IDS, PLAYER_HUES, PLAYER_MARK_IDS } from './PlayerMark.tsx';
import { RuleEditor } from './RuleEditor.tsx';
import { ServerStatus } from './ServerStatus.tsx';

/**
 * The table before the first roll: who is here, how to invite the rest, who you
 * are, and the rules the host is proposing.
 *
 * It replaces the board in the lobby phase. Every control is driven by the
 * engine's per-recipient legal actions, never by a local guess.
 */
export function TableLobby(props: {
  state: GameView;
  onAct: (type: ActionType, extra?: Record<string, unknown>) => Promise<void>;
  pending: boolean;
}): JSX.Element {
  let heading: HTMLHeadingElement | undefined;
  onMount(() => heading?.focus());

  const me = () => props.state.players.find((p) => p.id === props.state.playerId) ?? null;
  const isHost = () => me()?.isHost ?? false;
  const allowed = (action: ActionType): boolean => props.state.legalActions.includes(action);
  const roster = createMemo(() => props.state.players.toSorted((a, b) => a.seat - b.seat));

  const [copied, setCopied] = createSignal('');
  const [profileName, setProfileName] = createSignal(me()?.name ?? '');
  const [profileIcon, setProfileIcon] = createSignal(me()?.icon ?? 'chip');
  const [profileColor, setProfileColor] = createSignal(me()?.color ?? 'brass');
  const [rules, setRules] = createSignal<GameConfig>(props.state.config ?? DEFAULT_CONFIG);

  // The host's applied rules replace any draft, for the host and for everyone
  // else. A draft is only reset by a real config change, not by every tick.
  createEffect(
    on(
      () => props.state.config,
      (config) => {
        if (config) setRules(config);
      },
    ),
  );

  const inviteLink = (): string =>
    `${window.location.origin}?match=${encodeURIComponent(props.state.matchId)}`;

  const copy = async (text: string, what: string): Promise<void> => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(`${what} copied`);
    } catch {
      setCopied('Could not copy — select it by hand');
    }
    setTimeout(() => setCopied(''), 2000);
  };

  const profileChanged = (): boolean =>
    !!me() &&
    (profileName().trim() !== me()!.name ||
      profileIcon() !== me()!.icon ||
      profileColor() !== me()!.color);

  const rulesValid = createMemo(() => validateConfig(rules()).ok);

  return (
    <div class="flex flex-1 flex-col overflow-y-auto">
      <div class="mx-auto grid w-full max-w-6xl gap-8 px-5 py-8 sm:px-8 lg:grid-cols-[0.7fr_1.3fr] lg:gap-14 lg:py-12">
        <div class="order-2 lg:order-1">
          <ServerStatus state={props.state} />
        </div>

        <div class="order-1 flex flex-col gap-8 lg:order-2">
          <header>
            <p class="m-0 flex items-center gap-3 text-[0.6875rem] font-semibold uppercase tracking-[0.18em] text-stone-500">
              <span class="h-px w-6 bg-brass-600" aria-hidden="true" />
              Before the first roll
            </p>
            <h1
              ref={heading}
              tabIndex={-1}
              class="m-0 mt-4 font-display text-3xl text-paper-100 focus:outline-none sm:text-4xl"
            >
              The table
            </h1>
            <p class="m-0 mt-3 max-w-xl text-sm leading-relaxed text-stone-400">
              Everyone here is seated. Share the link, settle the rules, and ready up when the table
              looks right.
            </p>
          </header>

          <section aria-labelledby="members-title" class="border-t border-line-subtle pt-5">
            <div class="flex items-baseline justify-between gap-3">
              <h2
                id="members-title"
                class="m-0 text-[0.6875rem] font-semibold uppercase tracking-[0.16em] text-stone-500"
              >
                Members
              </h2>
              <span class="text-xs text-stone-500">
                {roster().length} seated · {roster().filter((p) => p.ready).length} ready
              </span>
            </div>
            <ul class="m-0 mt-4 list-none divide-y divide-line-subtle p-0">
              <For each={roster()}>
                {(player) => (
                  <li class="flex items-center gap-3 py-3 first:pt-0">
                    <span class="w-5 shrink-0 font-mono text-xs text-stone-500">
                      {player.seat + 1}
                    </span>
                    <PlayerMark icon={player.icon} color={player.color} />
                    <span class="min-w-0 flex-1 truncate text-sm text-paper-100">
                      {player.name}
                      <Show when={player.id === props.state.playerId}>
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

          <section aria-labelledby="invite-title" class="border-t border-line-subtle pt-5">
            <h2
              id="invite-title"
              class="m-0 text-[0.6875rem] font-semibold uppercase tracking-[0.16em] text-stone-500"
            >
              Invite
            </h2>
            <p class="mt-3 mb-0 break-all font-mono text-xs text-stone-400">{inviteLink()}</p>
            <div class="mt-3 flex flex-wrap items-center gap-2">
              <Button size="sm" onClick={() => void copy(inviteLink(), 'Invite link')}>
                Copy invite link
              </Button>
              <Button size="sm" onClick={() => void copy(props.state.matchId, 'Match id')}>
                Copy match id
              </Button>
              <Show when={copied()}>
                <span role="status" class="text-xs text-baize-400">
                  {copied()}
                </span>
              </Show>
            </div>
          </section>

          <Show when={me()}>
            {(_player) => (
              <section aria-labelledby="you-title" class="border-t border-line-subtle pt-5">
                <h2
                  id="you-title"
                  class="m-0 text-[0.6875rem] font-semibold uppercase tracking-[0.16em] text-stone-500"
                >
                  Your seat
                </h2>
                <form
                  class="mt-4"
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!profileChanged()) return;
                    void props.onAct('player_profile', {
                      name: profileName().trim(),
                      icon: profileIcon(),
                      color: profileColor(),
                    });
                  }}
                >
                  <label class="mb-2 block text-sm text-paper-300" for="lobby-name">
                    Display name
                  </label>
                  <input
                    id="lobby-name"
                    class="w-full rounded-md border border-line-strong bg-ink-950 px-3 py-2 text-sm text-paper-100 outline-none transition-colors focus:border-brass-500"
                    maxlength={32}
                    value={profileName()}
                    onInput={(e) => setProfileName(e.currentTarget.value)}
                  />

                  <fieldset class="m-0 mt-4 border-0 p-0">
                    <legend class="mb-2 p-0 text-sm text-paper-300">Mark</legend>
                    <div class="flex flex-wrap gap-2">
                      <For each={PLAYER_MARK_IDS}>
                        {(icon) => (
                          <button
                            type="button"
                            aria-label={`${icon} mark`}
                            aria-pressed={profileIcon() === icon}
                            onClick={() => setProfileIcon(icon)}
                            class={`cursor-pointer rounded-md border p-1 transition-colors ${
                              profileIcon() === icon
                                ? 'border-brass-500 bg-brass-500/10'
                                : 'border-line-subtle hover:border-line-strong'
                            }`}
                          >
                            <PlayerMark icon={icon} color={profileColor()} />
                          </button>
                        )}
                      </For>
                    </div>
                  </fieldset>

                  <fieldset class="m-0 mt-4 border-0 p-0">
                    <legend class="mb-2 p-0 text-sm text-paper-300">Color</legend>
                    <div class="flex flex-wrap gap-2">
                      <For each={PLAYER_COLOR_IDS}>
                        {(color) => (
                          <button
                            type="button"
                            aria-label={`${color} color`}
                            aria-pressed={profileColor() === color}
                            onClick={() => setProfileColor(color)}
                            class={`h-8 w-8 cursor-pointer rounded-full border-2 transition-transform ${
                              profileColor() === color
                                ? 'scale-110 border-paper-100'
                                : 'border-transparent hover:scale-105'
                            }`}
                            style={{ 'background-color': PLAYER_HUES[color] }}
                          />
                        )}
                      </For>
                    </div>
                  </fieldset>

                  <Button
                    type="submit"
                    variant="primary"
                    size="sm"
                    class="mt-4"
                    disabled={props.pending || !profileChanged()}
                  >
                    Save seat
                  </Button>
                </form>
              </section>
            )}
          </Show>

          <section aria-labelledby="rules-title" class="border-t border-line-subtle pt-5">
            <div class="flex items-baseline justify-between gap-3">
              <h2
                id="rules-title"
                class="m-0 text-[0.6875rem] font-semibold uppercase tracking-[0.16em] text-stone-500"
              >
                House rules
              </h2>
              <span class="text-xs text-stone-500">
                {isHost() ? 'you set these' : 'set by the host'}
              </span>
            </div>

            <RulesSummary config={rules()} />

            <Show when={isHost()}>
              <details class="mt-4 border-t border-line-subtle pt-4">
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

          <div class="flex flex-wrap items-center gap-3 border-t border-line-subtle pt-5">
            <Button
              variant={me()?.ready ? 'secondary' : 'primary'}
              disabled={!allowed('player_ready') || props.pending}
              onClick={() => void props.onAct('player_ready', { ready: !(me()?.ready ?? false) })}
            >
              {me()?.ready ? 'Not ready' : 'Ready'}
            </Button>
            <Show when={isHost()}>
              <Button
                variant="primary"
                disabled={!allowed('game_start') || props.pending}
                onClick={() => void props.onAct('game_start')}
              >
                Start the match
              </Button>
            </Show>
            <span class="text-xs text-stone-500">
              {allowed('game_start')
                ? 'Everyone is ready.'
                : 'Start unlocks when everyone is ready.'}
            </span>
          </div>
        </div>
      </div>
    </div>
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
    <dl class="m-0 mt-4 grid gap-x-8 gap-y-2.5 text-sm sm:grid-cols-2">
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
