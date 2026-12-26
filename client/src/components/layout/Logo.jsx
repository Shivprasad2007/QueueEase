import { Link } from 'react-router-dom';
import { cn } from '../../lib/format.js';

export default function Logo({ to = '/', variant = 'dark', compact = false, className }) {
  const isLight = variant === 'light';
  return (
    <Link
      to={to}
      className={cn('inline-flex items-center gap-2.5', className)}
      aria-label="SmartQueue home"
    >
      <span
        className={cn(
          'relative flex h-9 w-9 items-center justify-center rounded-xl text-[17px] font-bold shadow-sm',
          isLight ? 'bg-white text-navy-900' : 'bg-navy-900 text-white',
        )}
      >
        Q
        <span
          className={cn(
            'absolute bottom-1 right-1 h-1.5 w-1.5 rounded-full',
            isLight ? 'bg-royal-500' : 'bg-royal-400',
          )}
        />
      </span>
      {!compact && (
        <span className={cn('text-[19px] font-semibold tracking-[-0.035em]', isLight ? 'text-white' : 'text-navy-900')}>
          Smart<span className={isLight ? 'text-royal-200' : 'text-royal-600'}>Queue</span>
        </span>
      )}
    </Link>
  );
}
