import { createSignal, Show } from 'solid-js';
import type { JSX } from 'solid-js';
import { Button } from '@highjack/ui';

/**
 * The invite controls in the modal rail. The link is the game client's own
 * origin with the match id, so opening it lands on the join form rather than
 * claiming a seat silently.
 */
export function InviteBlock(props: { matchId: string }): JSX.Element {
  const [copied, setCopied] = createSignal('');
  const link = (): string => `${window.location.origin}?match=${encodeURIComponent(props.matchId)}`;

  const copy = async (text: string, what: string): Promise<void> => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(`${what} copied`);
    } catch {
      setCopied('Could not copy — select it by hand');
    }
    setTimeout(() => setCopied(''), 2000);
  };

  return (
    <section aria-label="Invite">
      <p class="m-0 break-all font-mono text-xs text-stone-400">{link()}</p>
      <div class="mt-3 flex flex-wrap gap-2">
        <Button size="sm" onClick={() => void copy(link(), 'Invite link')}>
          Copy invite link
        </Button>
        <Button size="sm" onClick={() => void copy(props.matchId, 'Match id')}>
          Copy match id
        </Button>
      </div>
      <Show when={copied()}>
        <p role="status" class="m-0 mt-2 text-xs text-baize-400">
          {copied()}
        </p>
      </Show>
    </section>
  );
}
