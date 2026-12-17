import * as React from 'react';
import { cn } from '@/lib/utils';

export function Card({
  className,
  surface = 'white',
  ...props
}: React.HTMLAttributes<HTMLDivElement> & {
  surface?: 'white' | 'warm' | 'sky' | 'marigold' | 'coral' | 'midnight' | 'blue-wash';
}) {
  const styles = {
    white: 'bg-[#ffffff] border border-black/[0.08] text-[#111111]',
    warm: 'bg-[#f6f5f4] border border-black/[0.08] text-[#111111]',
    sky: 'bg-[#e6f3fe] border border-[#0075de]/15 text-[#111111]',
    marigold: 'bg-[#ffb110] text-[#000000]',
    coral: 'bg-[#f64932] text-[#ffffff]',
    'blue-wash': 'bg-[#62aef0]/25 border border-[#097fe8]/20 text-[#111111]',
    midnight: 'bg-[#02093a] text-[#ffffff]',
  }[surface];

  return (
    <div
      className={cn('rounded-[12px] p-6 shadow-none', styles, className)}
      {...props}
    />
  );
}

export function CardHeader({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('flex flex-col gap-1 pb-4', className)} {...props} />;
}

export function CardTitle({ className, ...props }: React.HTMLAttributes<HTMLHeadingElement>) {
  return (
    <h3
      className={cn('text-[18px] font-semibold tracking-[-0.015em] text-[#000000]', className)}
      {...props}
    />
  );
}

export function CardDescription({ className, ...props }: React.HTMLAttributes<HTMLParagraphElement>) {
  return <p className={cn('text-[14px] text-[#615d59]', className)} {...props} />;
}
