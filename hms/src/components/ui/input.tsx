import * as React from 'react';
import { cn } from '@/lib/utils';

export const Input = React.forwardRef<
  HTMLInputElement,
  React.InputHTMLAttributes<HTMLInputElement>
>(({ className, ...props }, ref) => (
  <input
    ref={ref}
    className={cn(
      'min-h-[44px] w-full rounded-[8px] border border-black/15 bg-[#ffffff] px-3.5 text-[16px] text-[#111111] placeholder:text-[#757575] transition-colors focus:border-[#0075de] focus:outline-none disabled:bg-[#f6f5f4] disabled:opacity-60',
      className
    )}
    {...props}
  />
));
Input.displayName = 'Input';

export const Textarea = React.forwardRef<
  HTMLTextAreaElement,
  React.TextareaHTMLAttributes<HTMLTextAreaElement>
>(({ className, ...props }, ref) => (
  <textarea
    ref={ref}
    className={cn(
      'w-full rounded-[8px] border border-black/15 bg-[#ffffff] p-3.5 text-[16px] text-[#111111] placeholder:text-[#757575] transition-colors focus:border-[#0075de] focus:outline-none disabled:bg-[#f6f5f4] disabled:opacity-60',
      className
    )}
    {...props}
  />
));
Textarea.displayName = 'Textarea';
