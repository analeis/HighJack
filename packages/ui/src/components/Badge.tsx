import { Show, splitProps } from 'solid-js';
import type { JSX } from 'solid-js';

type Tone = 'neutral' | 'brass' | 'baize' | 'oxblood' | 'violet';

export interface BadgeProps extends JSX.HTMLAttributes<HTMLSpanElement> {
  tone?: Tone;
}

const toneClasses: Record<Tone, string> = {
  neutral: 'text-stone-400',
  brass: 'text-brass-500',
  baize: 'text-baize-400',
  oxblood: 'text-oxblood-400',
  violet: 'text-violet-400',
};

/**
 * A small status/category label. A dot and a word, never a filled pill: the
 * dot is the only colour, and the text always carries the meaning.
 */
export function Badge(props: BadgeProps) {
  const [local, rest] = splitProps(props, ['tone', 'class']);
  return (
    <span
      class={`inline-flex items-center gap-1.5 text-[0.6875rem] font-semibold uppercase tracking-[0.16em] ${toneClasses[local.tone ?? 'neutral']} ${local.class ?? ''}`}
      {...rest}
    >
      <span aria-hidden="true" class="h-1 w-1 rounded-full bg-current" />
      {props.children}
    </span>
  );
}

/** Status dot with mandatory screen-reader text (no color-only status). */
export function StatusDot(props: { status: 'live' | 'soon' | 'planned'; label: string }) {
  const color = () =>
    props.status === 'live'
      ? 'bg-baize-400'
      : props.status === 'soon'
        ? 'bg-brass-500'
        : 'bg-stone-500';
  return (
    <span class="inline-flex items-center gap-2">
      <span class={`h-1.5 w-1.5 rounded-full ${color()}`} role="img" aria-label={props.label} />
      <span class="text-[0.6875rem] font-semibold uppercase tracking-[0.16em] text-stone-400">
        {props.label}
      </span>
    </span>
  );
}

/** Money display: always integer, always tabular mono, never negative here. */
export function Money(props: { amount: number; class?: string }) {
  const formatted = () => props.amount.toLocaleString('en-US');
  return (
    <Show when={Number.isSafeInteger(props.amount) && props.amount >= 0}>
      <span class={`hj-numerals ${props.class ?? ''}`}>{formatted()}</span>
    </Show>
  );
}
