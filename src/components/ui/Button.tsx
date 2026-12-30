import React from 'react';
import { cn } from '../../utils/cn';

type ButtonVariant = 'default' | 'outline' | 'secondary' | 'ghost' | 'link';
type ButtonSize = 'default' | 'sm' | 'icon';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
}

const variantClasses: Record<ButtonVariant, string> = {
  default: 'rounded-lg bg-gx-accent text-gx-dark hover:bg-gx-accent/90',
  outline: 'rounded-lg border border-gx-border bg-gx-gray hover:border-gx-accent/30',
  secondary: 'rounded-lg bg-gx-gray text-gx-text hover:bg-gx-hover',
  ghost: 'rounded bg-transparent hover:bg-gx-hover',
  link: 'bg-transparent',
};

const sizeClasses: Record<ButtonSize, string> = {
  default: 'px-3 py-2 text-xs',
  sm: 'px-2 py-1 text-[10px]',
  icon: 'p-1',
};

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = 'default', size = 'default', type = 'button', ...props }, ref) => (
    <button
      ref={ref}
      type={type}
      className={cn(
        'inline-flex items-center gap-1 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gx-accent/40 disabled:pointer-events-none disabled:opacity-50',
        variantClasses[variant],
        sizeClasses[size],
        className
      )}
      {...props}
    />
  )
);

Button.displayName = 'Button';
