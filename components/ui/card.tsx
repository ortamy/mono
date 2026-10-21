import * as React from 'react';
import { cn } from '@/lib/utils';

export interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
  padding?: 'none' | 'sm' | 'md' | 'lg';
}

const paddings = {
  none: '',
  sm: 'p-4',
  md: 'p-6',
  lg: 'p-8 sm:p-10',
};

export function Card({ className, padding = 'md', children, ...props }: CardProps) {
  return (
    <div
      {...props}
      className={cn(
        'rounded-agentos border border-agentos-line bg-agentos-card',
        paddings[padding],
        className,
      )}
    >
      {children}
    </div>
  );
}