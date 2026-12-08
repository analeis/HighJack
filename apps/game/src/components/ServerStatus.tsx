import { createSignal, onCleanup, onMount, Show } from 'solid-js';
import type { JSX } from 'solid-js';
import { gameStore } from '../state/game-store.ts';
import type { GameView } from '../state/game-store.ts';
import { SERVER_URL } from '../server-url.ts';
import { statusLabel } from './labels.ts';

interface BuildInfo {
  version: string;
  commit: string;
  protocolVersion: string;
}

/**
 * The live half of the lobby: is the server there, how fast does it answer,
 * how fresh is the view, and what exactly is this browser connected to.
 *
 * Reachability is a direct `/health` probe rather than an inference from the
 * socket state: a WebSocket can be connected while an HTTP dependency is not,
 * and a player reporting a problem needs the address and build in front of
 * them, not in a console.
 */
export function ServerStatus(props: { state: GameView }): JSX.Element {
  const [build, setBuild] = createSignal<BuildInfo | null>(null);
  const [latency, setLatency] = createSignal<number | null>(null);
  const [reachable, setReachable] = createSignal<boolean | null>(null);
  const [now, setNow] = createSignal(Date.now());

  onMount(() => {
    const clock = setInterval(() => setNow(Date.now()), 1000);
    const probe = async (): Promise<void> => {
      const start = performance.now();
      try {
        const res = await fetch(`${SERVER_URL}/health`);
        setReachable(res.ok);
        setLatency(res.ok ? Math.round(performance.now() - start) : null);
      } catch {
        setReachable(false);
        setLatency(null);
      }
    };
    void probe();
    const pinger = setInterval(() => void probe(), 15_000);
    void fetch(`${SERVER_URL}/version`)
      .then((res) => (res.ok ? (res.json() as Promise<BuildInfo>) : null))
      .then(setBuild)
      .catch(() => setBuild(null));
    onCleanup(() => {
      clearInterval(clock);
      clearInterval(pinger);
    });
  });

  const age = (): string => {
    const at = gameStore.lastMessageAt();
    if (!at) return 'no message yet';
    const seconds = Math.max(0, Math.round((now() - at) / 1000));
    return seconds <= 1 ? 'just now' : `${seconds}s ago`;
  };

  const connection = () => {
    const status = gameStore.status();
    return status === 'connected' ? 'live' : status === 'reconnecting' ? 'soon' : 'planned';
  };

  return (
    <section aria-labelledby="server-status-title" class="flex flex-col gap-5">
      <div class="flex items-baseline justify-between gap-3">
        <h2
          id="server-status-title"
          class="m-0 text-[0.6875rem] font-semibold uppercase tracking-[0.16em] text-stone-500"
        >
          Server
        </h2>
        <span class="text-xs text-stone-400">{statusLabel(gameStore.status())}</span>
      </div>

      <div class="flex items-center gap-3 border-y border-line-subtle py-4">
        <span
          class={`h-2 w-2 rounded-full ${
            connection() === 'live'
              ? 'bg-baize-400'
              : connection() === 'soon'
                ? 'bg-brass-500'
                : 'bg-oxblood-500'
          }`}
          aria-hidden="true"
        />
        <span class="text-sm text-paper-300">
          {connection() === 'live'
            ? 'The table is connected.'
            : connection() === 'soon'
              ? 'Reconnecting to the table.'
              : 'The table is not connected.'}
        </span>
      </div>

      <dl class="m-0 space-y-2.5 text-sm">
        <Row label="Address">
          <code class="break-all font-mono text-xs text-stone-400">{SERVER_URL}</code>
        </Row>
        <Row label="Build">
          <Show when={build()} fallback={<span class="text-stone-500">checking…</span>}>
            {(b) => (
              <span class="font-mono text-xs text-stone-400">
                v{b().version} · {b().commit.slice(0, 8)} · protocol {b().protocolVersion}
              </span>
            )}
          </Show>
        </Row>
        <Row label="Answer">
          <Show
            when={reachable() !== null}
            fallback={<span class="text-stone-500">checking…</span>}
          >
            {reachable() ? `${latency() ?? 0} ms round trip` : 'unreachable right now'}
          </Show>
        </Row>
        <Row label="Last update">{age()}</Row>
        <Row label="Match">
          <span class="font-mono text-xs text-stone-400">{props.state.matchId}</span>
        </Row>
        <Row label="State">
          tick {props.state.tick} · round {props.state.turn.round} · {props.state.players.length}{' '}
          players
        </Row>
      </dl>

      <p class="m-0 text-xs leading-relaxed text-stone-500">
        The server sleeps when no one is connected. The first request after a quiet spell can take a
        few seconds; a live table stays awake.
      </p>
    </section>
  );
}

function Row(props: { label: string; children: JSX.Element }): JSX.Element {
  return (
    <div class="flex items-baseline justify-between gap-4 border-b border-line-subtle pb-2.5 last:border-b-0">
      <dt class="shrink-0 text-stone-500">{props.label}</dt>
      <dd class="m-0 text-right text-paper-300">{props.children}</dd>
    </div>
  );
}
