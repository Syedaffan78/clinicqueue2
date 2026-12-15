import type { LucideIcon } from 'lucide-react';
import { AnimatedIcon } from '@/components/ui/animated-icon';
import { Button } from '@/components/ui/button';

interface EmptyStateProps {
  icon: LucideIcon;
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}

export function EmptyState({
  icon,
  title,
  description,
  actionLabel,
  onAction,
}: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center justify-center rounded-[12px] bg-[#f6f5f4] px-6 py-14 text-center">
      <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full border border-black/[0.08] bg-[#ffffff]">
        <AnimatedIcon icon={icon} className="h-5 w-5 text-[#615d59]" motion="none" />
      </div>
      <h3 className="text-[17px] font-semibold text-[#000000]">{title}</h3>
      <p className="mt-1.5 max-w-md text-[14px] leading-[1.45] text-[#615d59]">
        {description}
      </p>
      {actionLabel && onAction && (
        <Button className="mt-5" onClick={onAction}>
          {actionLabel}
        </Button>
      )}
    </div>
  );
}
