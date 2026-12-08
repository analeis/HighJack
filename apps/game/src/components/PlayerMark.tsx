import type { JSX } from 'solid-js';

/** Player hue id → hex. Mirrors the allowlist in the Go engine. */
export const PLAYER_HUES: Record<string, string> = {
  brass: '#c39a52',
  violet: '#9c86d6',
  baize: '#2e5c48',
  oxblood: '#8a3a3a',
  azure: '#6aa9e0',
  rose: '#e08ab4',
};

export const PLAYER_MARK_IDS = ['chip', 'dice', 'card', 'crown', 'bolt', 'rise'] as const;
export const PLAYER_COLOR_IDS = ['brass', 'violet', 'baize', 'oxblood', 'azure', 'rose'] as const;

const ICONS: Record<string, JSX.Element> = {
  chip: (
    <>
      <circle cx="12" cy="12" r="7.5" />
      <path d="M12 6.5v3M12 14.5v3M6.5 12h3M14.5 12h3" />
    </>
  ),
  dice: (
    <>
      <rect x="5" y="5" width="14" height="14" rx="3" />
      <circle cx="9.5" cy="9.5" r="1.1" fill="currentColor" stroke="none" />
      <circle cx="14.5" cy="14.5" r="1.1" fill="currentColor" stroke="none" />
      <circle cx="14.5" cy="9.5" r="1.1" fill="currentColor" stroke="none" />
    </>
  ),
  card: (
    <>
      <rect x="7" y="4.5" width="10" height="15" rx="2" />
      <path d="M10 9.5h4M10 13h4" />
    </>
  ),
  crown: <path d="M5 8l3.5 3L12 6l3.5 5L19 8l-1.5 9h-11z" />,
  bolt: <path d="M13 4L6.5 13H11l-1 7 7-9.5H12.5z" />,
  rise: (
    <>
      <path d="M5 17l5-5 3 3 6-7" />
      <path d="M14 8h5v5" />
    </>
  ),
};

/** A player's chosen mark and hue. Decorative next to their name, never alone. */
export function PlayerMark(props: { icon: string; color: string; class?: string }): JSX.Element {
  const hue = () => PLAYER_HUES[props.color] ?? PLAYER_HUES['brass']!;
  return (
    <span
      aria-hidden="true"
      class={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full border ${
        props.class ?? ''
      }`}
      style={{
        'border-color': hue(),
        color: hue(),
        'background-color': `${hue()}1f`,
      }}
    >
      <svg
        viewBox="0 0 24 24"
        width="14"
        height="14"
        fill="none"
        stroke="currentColor"
        stroke-width="1.6"
        stroke-linecap="round"
        stroke-linejoin="round"
      >
        {ICONS[props.icon] ?? ICONS['chip']}
      </svg>
    </span>
  );
}
