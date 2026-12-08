import type { JSX } from 'solid-js';
import { splitProps } from 'solid-js';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';
type Size = 'sm' | 'md' | 'lg';

export interface ButtonProps extends JSX.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
}

const variantClasses: Record<Variant, string> = {
  primary: 'bg-brass-500 text-ink-950 hover:bg-brass-400 active:bg-brass-600 font-semibold',
  secondary:
    'bg-transparent text-inherit border border-stone-500/60 hover:border-brass-500 hover:text-brass-500 active:border-brass-600',
  ghost: 'bg-transparent text-stone-400 hover:text-inherit',
  danger: 'bg-oxblood-600 text-paper-100 hover:bg-oxblood-500 active:bg-oxblood-600',
};

const sizeClasses: Record<Size, string> = {
  sm: 'min-h-9 text-xs px-3 gap-1.5',
  md: 'min-h-11 text-sm px-4 gap-2',
  lg: 'min-h-12 text-md px-6 gap-2',
};

/**
 * The single button primitive. Three weights and one accent: the primary
 * action is the only filled control on a screen.
 */
export function Button(props: ButtonProps) {
  const [local, rest] = splitProps(props, ['variant', 'size', 'class']);
  const variant = () => local.variant ?? 'secondary';
  const size = () => local.size ?? 'md';
  return (
    <button
      class={`inline-flex cursor-pointer items-center justify-center rounded-md font-body tracking-normal transition-colors duration-fast ease-out-hj disabled:pointer-events-none disabled:opacity-45 ${variantClasses[variant()]} ${sizeClasses[size()]} ${local.class ?? ''}`}
      {...rest}
    />
  );
}
