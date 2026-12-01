import { forwardRef } from 'react';
import { Loader2 } from 'lucide-react';
import { cn } from '../../lib/format.js';

const BASE =
  'inline-flex items-center justify-center gap-2 rounded-xl font-semibold transition duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-royal-500 focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-55';

const VARIANTS = {
  primary:
    'bg-royal-600 text-white shadow-sm hover:bg-royal-700 active:bg-royal-800',
  navy: 'bg-navy-900 text-white shadow-sm hover:bg-navy-800 active:bg-navy-950',
  secondary:
    'border border-slate-300 bg-white text-ink shadow-sm hover:border-slate-400 hover:bg-slate-50',
  ghost: 'text-ink-muted hover:bg-slate-100 hover:text-ink',
  subtle: 'bg-royal-50 text-royal-700 hover:bg-royal-100',
  danger: 'bg-red-600 text-white shadow-sm hover:bg-red-700 active:bg-red-800',
  'danger-ghost': 'text-red-600 hover:bg-red-50',
  success: 'bg-emerald-600 text-white shadow-sm hover:bg-emerald-700',
};

const SIZES = {
  xs: 'h-8 px-2.5 text-xs',
  sm: 'h-9 px-3.5 text-[13px]',
  md: 'h-10 px-4 text-sm',
  lg: 'h-11 px-5 text-sm',
  icon: 'h-9 w-9',
  'icon-sm': 'h-8 w-8',
};

export function buttonStyles(variant = 'primary', size = 'md', className = '') {
  return cn(BASE, VARIANTS[variant] || VARIANTS.primary, SIZES[size] || SIZES.md, className);
}

const Button = forwardRef(function Button(
  {
    variant = 'primary',
    size = 'md',
    className,
    loading = false,
    disabled,
    children,
    type = 'button',
    ...props
  },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      className={buttonStyles(variant, size, className)}
      disabled={disabled || loading}
      {...props}
    >
      {loading && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
      {children}
    </button>
  );
});

export default Button;
