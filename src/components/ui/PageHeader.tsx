import React from 'react';

export interface PageHeaderProps {
  title: string;
  subtitle?: string;
  backButton?: React.ReactNode;
  actions?: React.ReactNode;
  className?: string;
}

export const PageHeader: React.FC<PageHeaderProps> = ({
  title,
  subtitle,
  backButton,
  actions,
  className = '',
}) => {
  return (
    <header className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${className}`}>
      <div className="flex items-center gap-3 min-w-0">
        {backButton}
        <div className="min-w-0">
          <h1 className="text-[20px] lg:text-[22px] font-semibold text-ink leading-tight truncate">
            {title}
          </h1>
          {subtitle && (
            <p className="text-sm text-ink-muted mt-0.5 line-clamp-2">{subtitle}</p>
          )}
        </div>
      </div>
      {actions && (
        <div className="flex flex-wrap items-center gap-2 shrink-0">{actions}</div>
      )}
    </header>
  );
};

export interface ToolbarProps {
  search?: React.ReactNode;
  filters?: React.ReactNode;
  actions?: React.ReactNode;
  children?: React.ReactNode;
  className?: string;
}

export const Toolbar: React.FC<ToolbarProps> = ({
  search,
  filters,
  actions,
  children,
  className = '',
}) => {
  if (children) {
    return (
      <div
        className={`flex flex-col lg:flex-row lg:items-center justify-between gap-3 bg-surface border border-line rounded-xl p-3 ${className}`}
      >
        {children}
      </div>
    );
  }
  return (
    <div
      className={`flex flex-col lg:flex-row lg:items-center justify-between gap-3 bg-surface border border-line rounded-xl p-3 ${className}`}
    >
      <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 flex-1 min-w-0">
        {search && <div className="flex-1 min-w-0">{search}</div>}
        {filters && <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">{filters}</div>}
      </div>
      {actions && <div className="flex items-center gap-2 shrink-0">{actions}</div>}
    </div>
  );
};
