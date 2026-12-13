import * as React from 'react';
import { cn } from '@/lib/utils';

const variants = {
  default: 'bg-white/8 text-[#D7D7E5] border-white/10',
  purple: 'bg-violet-500/15 text-violet-300 border-violet-500/30',
  pink: 'bg-pink-500/15 text-pink-300 border-pink-500/30',
  green: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
};

export function Badge({
  className,
  variant = 'default',
  ...props
}: React.HTMLAttributes<HTMLSpanElement> & { variant?: keyof typeof variants }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium',
        variants[variant],
        className,
      )}
      {...props}
    />
  );
}
