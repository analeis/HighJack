import { createSignal, Show } from 'solid-js';
import type { JSX } from 'solid-js';
import type { ActionType, GameConfig } from '@highjack/protocol';
import { Button } from '@highjack/ui';
import type { GameView } from '../state/game-store.ts';
import { EntryPanel } from './EntryPanel.tsx';
import { InviteBlock } from './InviteBlock.tsx';
import { ServerStatus } from './ServerStatus.tsx';
import { TableTabs } from './TableTabs.tsx';

/**
 * The one table modal.
 *
 * It opens as the create/join card and morphs in place into the lobby: the
 * shell, the server rail and the footer never move; only the inner panel swaps.
 * That is why the same component is rendered for "no match yet" and "in the
 * lobby" instead of navigating between two screens.
 */
export function TableModal(props: {
  name: string;
  setName: (v: string) => void;
  onEnter: (config: GameConfig) => void;
  onJoin: (matchId: string) => void;
  busy: boolean;
  initialMatchId?: string | undefined;
  view: GameView | null;
  onAct: (type: ActionType, extra?: Record<string, unknown>) => Promise<void>;
  pending: boolean;
}): JSX.Element {
  return (
    <main class="flex flex-1 justify-center overflow-y-auto p-4 sm:p-6 lg:p-8">
      <div class="my-auto grid w-full max-w-5xl overflow-hidden rounded-lg border border-line-subtle bg-ink-900/75 shadow-raised lg:max-h-[calc(100dvh-6rem)] lg:grid-cols-[0.68fr_1.32fr]">
        {/* The rail is the stable half: server facts before the table exists,
            plus invite once it does. */}
        <aside class="order-2 border-t border-line-subtle bg-ink-950/40 p-6 lg:order-1 lg:overflow-y-auto lg:border-r lg:border-t-0">
          <RailSection title="Server">
            <ServerStatus state={props.view} />
          </RailSection>
          <Show when={props.view}>
            {(view) => (
              <RailSection title="Invite" class="mt-6">
                <InviteBlock matchId={view().matchId} />
              </RailSection>
            )}
          </Show>
        </aside>

        <section class="order-1 flex min-h-[24rem] flex-col p-6 sm:p-8 lg:order-2 lg:overflow-y-auto">
          <div class="flex-1">
            <Show
              when={props.view}
              fallback={
                <div class="hj-swap">
                  <EntryPanel
                    name={props.name}
                    setName={props.setName}
                    onEnter={props.onEnter}
                    onJoin={props.onJoin}
                    busy={props.busy}
                    initialMatchId={props.initialMatchId}
                  />
                </div>
              }
            >
              {(view) => (
                <div class="hj-swap">
                  <TableTabs view={view()} onAct={props.onAct} pending={props.pending} />
                </div>
              )}
            </Show>
          </div>

          <div class="sticky bottom-0 -mx-6 mt-8 border-t border-line-subtle bg-ink-900/95 px-6 pb-1 pt-4 sm:-mx-8 sm:px-8">
            <Show
              when={props.view}
              fallback={
                <p class="m-0 text-xs text-stone-500">
                  You'll get an invite link as soon as the table exists.
                </p>
              }
            >
              {(view) => <TableFooter view={view()} onAct={props.onAct} pending={props.pending} />}
            </Show>
          </div>
        </section>
      </div>
    </main>
  );
}

function TableFooter(props: {
  view: GameView;
  onAct: (type: ActionType, extra?: Record<string, unknown>) => Promise<void>;
  pending: boolean;
}): JSX.Element {
  const me = () => props.view.players.find((p) => p.id === props.view.playerId) ?? null;
  const allowed = (action: ActionType): boolean => props.view.legalActions.includes(action);
  return (
    <div class="flex flex-wrap items-center gap-3">
      <Button
        variant={me()?.ready ? 'secondary' : 'primary'}
        disabled={!allowed('player_ready') || props.pending}
        onClick={() => void props.onAct('player_ready', { ready: !(me()?.ready ?? false) })}
      >
        {me()?.ready ? 'Not ready' : 'Ready'}
      </Button>
      <Show when={me()?.isHost}>
        <Button
          variant="primary"
          disabled={!allowed('game_start') || props.pending}
          onClick={() => void props.onAct('game_start')}
        >
          Start the match
        </Button>
      </Show>
      <span class="text-xs text-stone-500">
        {allowed('game_start') ? 'Everyone is ready.' : 'Start unlocks when everyone is ready.'}
      </span>
    </div>
  );
}

/** An expandable rail section: a heading that is also the disclosure button. */
function RailSection(props: { title: string; class?: string; children: JSX.Element }): JSX.Element {
  const [open, setOpen] = createSignal(true);
  return (
    <section class={`border-b border-line-subtle pb-5 ${props.class ?? ''}`}>
      <h2 class="m-0 text-[0.6875rem] font-semibold uppercase tracking-[0.16em] text-stone-500">
        <button
          type="button"
          aria-expanded={open()}
          onClick={() => setOpen(!open())}
          class="flex w-full cursor-pointer items-center justify-between gap-2 text-left hover:text-paper-300"
        >
          {props.title}
          <span aria-hidden="true" class="font-mono text-sm">
            {open() ? '−' : '+'}
          </span>
        </button>
      </h2>
      <Show when={open()}>
        <div class="pt-4">{props.children}</div>
      </Show>
    </section>
  );
}
