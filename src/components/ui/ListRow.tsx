import React from 'react';

export interface ListRowProps {
  leading?: React.ReactNode;
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  meta?: React.ReactNode;
  trailing?: React.ReactNode;
  onClick?: () => void;
  active?: boolean;
  className?: string;
}

export const ListRow: React.FC<ListRowProps> = ({
  leading,
  title,
  subtitle,
  meta,
  trailing,
  onClick,
  active = false,
  className = '',
}) => {
  const baseClass = `w-full min-h-[52px] px-4 py-3 flex items-center justify-between gap-3 text-left transition-colors ${
    active ? 'bg-primary-soft' : onClick ? 'hover:bg-canvas' : ''
  } ${onClick ? 'cursor-pointer tap-press' : ''} ${className}`;

  const content = (
    <>
      <div className="flex items-center gap-3 min-w-0 flex-1">
        {leading && <div className="shrink-0">{leading}</div>}
        <div className="min-w-0 flex-1">
          <div className="text-sm font-medium text-ink truncate">{title}</div>
          {subtitle && <div className="text-xs text-ink-muted truncate mt-0.5">{subtitle}</div>}
          {meta && <div className="text-xs text-ink-subtle mt-1">{meta}</div>}
        </div>
      </div>
      {trailing && <div className="shrink-0 flex items-center gap-2">{trailing}</div>}
    </>
  );

  if (onClick) {
    return (
      <button type="button" onClick={onClick} className={baseClass}>
        {content}
      </button>
    );
  }
  return <div className={baseClass}>{content}</div>;
};

export interface StatProps {
  label: string;
  value: React.ReactNode;
  hint?: string;
  icon?: string;
  accent?: 'default' | 'primary' | 'success' | 'warning' | boolean;
  onClick?: () => void;
  className?: string;
}

export const Stat: React.FC<StatProps> = ({
  label,
  value,
  hint,
  icon,
  accent = 'default',
  onClick,
  className = '',
}) => {
  const resolvedAccent = accent === true ? 'primary' : accent === false ? 'default' : accent;
  const valueTone = {
    default: 'text-ink',
    primary: 'text-primary',
    success: 'text-success',
    warning: 'text-warning',
  };

  const inner = (
    <div
      className={`rounded-xl border border-line bg-surface p-3.5 sm:p-4 text-left ${
        onClick ? 'hover:border-primary/60 transition-colors cursor-pointer tap-press' : ''
      } ${className}`}
    >
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs text-ink-muted font-medium truncate">{label}</p>
        {icon && (
          <span className="material-symbols-outlined text-[18px] text-ink-subtle shrink-0">
            {icon}
          </span>
        )}
      </div>
      <p className={`text-[22px] font-semibold tabular-nums mt-1 leading-tight ${valueTone[resolvedAccent]}`}>
        {value}
      </p>
      {hint && <p className="text-xs text-ink-subtle mt-1 truncate">{hint}</p>}
    </div>
  );

  if (onClick) {
    return (
      <button type="button" onClick={onClick} className="w-full text-left block">
        {inner}
      </button>
    );
  }
  return inner;
};
