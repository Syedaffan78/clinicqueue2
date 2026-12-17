import type { LucideIcon, LucideProps } from 'lucide-react';
import { cn } from '@/lib/utils';

interface AnimatedIconProps extends LucideProps {
  icon: LucideIcon;
  motion?: 'hover-nudge' | 'hover-scale' | 'pulse' | 'confirm' | 'pop' | 'spin-slow' | 'none';
}

export function AnimatedIcon({
  icon: Icon,
  motion = 'hover-scale',
  className,
  strokeWidth = 1.75,
  ...props
}: AnimatedIconProps) {
  const motionClass = {
    'hover-nudge': 'transition-transform duration-200 ease-out group-hover:translate-x-0.5',
    'hover-scale': 'transition-transform duration-200 ease-out group-hover:scale-110 active:scale-95',
    pulse: 'animate-pulse-soft',
    confirm: 'animate-pulse-confirm',
    pop: 'animate-icon-pop',
    'spin-slow': 'animate-spin [animation-duration:3s]',
    none: '',
  }[motion];

  return (
    <Icon
      strokeWidth={strokeWidth}
      className={cn('shrink-0', motionClass, className)}
      {...props}
    />
  );
}

interface AnimatedIconSwapProps {
  active: boolean;
  iconA: LucideIcon;
  iconB: LucideIcon;
  className?: string;
  strokeWidth?: number;
}

/**
 * Crossfades between two Lucide icons with a subtle blur + scale transition.
 */
export function AnimatedIconSwap({
  active,
  iconA: IconA,
  iconB: IconB,
  className = 'h-4 w-4',
  strokeWidth = 1.75,
}: AnimatedIconSwapProps) {
  const ActiveIcon = active ? IconB : IconA;
  return (
    <ActiveIcon
      key={active ? 'b' : 'a'}
      strokeWidth={strokeWidth}
      className={cn('shrink-0 animate-icon-blur', className)}
    />
  );
}
