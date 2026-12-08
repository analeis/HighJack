import { splitProps } from 'solid-js';
import type { JSX } from 'solid-js';

export interface SwitchProps extends Omit<JSX.ButtonHTMLAttributes<HTMLButtonElement>, 'onChange'> {
  checked: boolean;
  onChange: (checked: boolean) => void;
  /** Accessible name; the visual switch carries no text. */
  label: string;
}

/**
 * Accessible switch built on role="switch".
 * Keyboard: Space toggles; focus ring comes from the token layer.
 */
export function Switch(props: SwitchProps) {
  const [local, rest] = splitProps(props, ['checked', 'onChange', 'label', 'class']);
  return (
    <button
      type="button"
      role="switch"
      aria-checked={local.checked}
      aria-label={local.label}
      onClick={() => local.onChange(!local.checked)}
      class={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-pill border transition-colors duration-normal ease-out-hj disabled:pointer-events-none disabled:opacity-45 ${
        local.checked ? 'border-brass-600 bg-brass-600/30' : 'border-line-strong bg-ink-700'
      } ${local.class ?? ''}`}
      {...rest}
    >
      <span
        aria-hidden="true"
        class={`inline-block h-3.5 w-3.5 rounded-full transition-transform duration-fast ease-out-hj ${
          local.checked ? 'translate-x-6 bg-brass-400' : 'translate-x-1 bg-stone-400'
        }`}
      />
    </button>
  );
}
