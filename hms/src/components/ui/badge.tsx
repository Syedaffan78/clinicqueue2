import * as React from 'react';
import { cn } from '@/lib/utils';

export function Badge({
  className,
  variant = 'neutral',
  ...props
}: React.HTMLAttributes<HTMLSpanElement> & {
  variant?: 'neutral' | 'blue' | 'ember' | 'dark' | 'success' | 'marigold';
}) {
  const styles = {
    neutral: 'bg-black/[0.06] text-[#111111]',
    blue: 'bg-[#e6f3fe] text-[#0075de]',
    ember: 'bg-[#e32d14]/10 text-[#e32d14]',
    dark: 'bg-[#02093a] text-[#ffffff]',
    success: 'bg-emerald-600/10 text-emerald-700',
    marigold: 'bg-[#ffb110]/25 text-[#111111]',
  }[variant];

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[12px] font-medium tabular-nums',
        styles,
        className
      )}
      {...props}
    />
  );
}
