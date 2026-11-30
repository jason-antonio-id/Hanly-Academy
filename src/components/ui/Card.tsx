import React from 'react';

export interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
  padding?: 'none' | 'sm' | 'md' | 'lg';
  interactive?: boolean;
  tone?: 'surface' | 'canvas' | 'soft';
}

export const Card: React.FC<CardProps> = ({
  padding = 'md',
  interactive = false,
  tone = 'surface',
  className = '',
  children,
  ...rest
}) => {
  const padMap = {
    none: '',
    sm: 'p-3',
    md: 'p-4 sm:p-5',
    lg: 'p-5 sm:p-6',
  };

  const toneMap = {
    surface: 'bg-surface border-line',
    canvas: 'bg-canvas border-line',
    soft: 'bg-primary-soft border-primary-border',
  };

  return (
    <div
      className={`rounded-xl border ${toneMap[tone]} ${padMap[padding]} ${
        interactive ? 'transition-colors hover:border-primary/60 cursor-pointer tap-press' : ''
      } ${className}`}
      {...rest}
    >
      {children}
    </div>
  );
};

export interface SectionProps {
  title: string;
  description?: string;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}

export const Section: React.FC<SectionProps> = ({
  title,
  description,
  action,
  children,
  className = '',
}) => {
  return (
    <section className={`space-y-3 ${className}`}>
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-base font-semibold text-ink truncate">{title}</h2>
          {description && <p className="text-xs text-ink-muted mt-0.5">{description}</p>}
        </div>
        {action && <div className="shrink-0">{action}</div>}
      </div>
      {children}
    </section>
  );
};
