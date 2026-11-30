import React from 'react';

export interface BadgeProps {
  tone?: 'neutral' | 'primary' | 'success' | 'warning' | 'danger';
  dot?: boolean;
  children: React.ReactNode;
  className?: string;
}

export const Badge: React.FC<BadgeProps> = ({
  tone = 'neutral',
  dot = false,
  children,
  className = '',
}) => {
  const tones = {
    neutral: 'bg-surface-muted text-ink-muted border-line',
    primary: 'bg-primary-soft text-primary-dark border-primary-border',
    success: 'bg-success-soft text-success border-success-border',
    warning: 'bg-warning-soft text-warning border-warning-border',
    danger: 'bg-danger-soft text-danger border-danger-border',
  };

  const dotColors = {
    neutral: 'bg-ink-muted',
    primary: 'bg-primary',
    success: 'bg-success',
    warning: 'bg-warning',
    danger: 'bg-danger',
  };

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg border text-xs font-medium whitespace-nowrap ${tones[tone]} ${className}`}
    >
      {dot && <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${dotColors[tone]}`} />}
      <span>{children}</span>
    </span>
  );
};

export interface ChipProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  selected?: boolean;
  icon?: string;
}

export const Chip: React.FC<ChipProps> = ({
  selected = false,
  icon,
  className = '',
  children,
  type = 'button',
  ...rest
}) => {
  return (
    <button
      type={type}
      className={`min-h-[38px] px-3 py-1.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer tap-press ${
        selected
          ? 'bg-primary text-white border-primary'
          : 'bg-surface text-ink-muted border-line hover:text-ink hover:border-line-strong'
      } ${className}`}
      {...rest}
    >
      {icon && <span className="material-symbols-outlined text-[16px]">{icon}</span>}
      <span>{children}</span>
    </button>
  );
};
