'use client';

import { cn } from '@/lib/utils';

interface NumberOdometerProps {
  value: number | null | undefined;
  digits?: number;
  prefix?: string;
  className?: string;
}

const DIGITS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];

/**
 * Smooth Apple-style vertical rolling digit odometer for live token tracking.
 */
export function NumberOdometer({
  value,
  digits = 3,
  prefix = '',
  className,
}: NumberOdometerProps) {
  if (value === null || value === undefined || value <= 0) {
    return <span className={cn('tabular-nums', className)}>—</span>;
  }

  const chars = String(value).padStart(digits, '0').split('');

  return (
    <span
      className={cn('inline-flex items-baseline justify-center tabular-nums', className)}
      aria-label={`${prefix}${String(value).padStart(digits, '0')}`}
    >
      {prefix && <span>{prefix}</span>}
      {chars.map((ch, idx) => {
        const num = Number(ch);
        if (Number.isNaN(num)) {
          return <span key={idx}>{ch}</span>;
        }
        return (
          <span
            key={idx}
            className="relative inline-block h-[1.12em] w-[0.64em] overflow-hidden align-bottom"
          >
            <span
              className="flex flex-col transition-transform duration-500 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-none"
              style={{ transform: `translateY(-${num * 10}%)` }}
            >
              {DIGITS.map((d) => (
                <span key={d} className="flex h-[1.12em] items-center justify-center leading-none">
                  {d}
                </span>
              ))}
            </span>
          </span>
        );
      })}
    </span>
  );
}
