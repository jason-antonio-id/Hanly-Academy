import React from 'react';
import { Button } from '../ui/Button';

export interface SplitViewProps {
  hasSelection: boolean;
  onClearSelection: () => void;
  backLabel?: string;
  list: React.ReactNode;
  detail: React.ReactNode;
  listWidthClass?: string;
  className?: string;
}

/**
 * Responsive Master-Detail pattern:
 * - Mobile (<1024px): list OR detail with back button
 * - Desktop (>=1024px): side-by-side panes
 */
export const SplitView: React.FC<SplitViewProps> = ({
  hasSelection,
  onClearSelection,
  backLabel = 'Kembali ke daftar',
  list,
  detail,
  listWidthClass = 'lg:w-[340px] xl:w-[380px]',
  className = '',
}) => {
  return (
    <div className={`flex flex-col lg:flex-row gap-4 min-h-0 ${className}`}>
      <div className={`w-full ${listWidthClass} shrink-0 ${hasSelection ? 'hidden lg:block' : 'block'}`}>
        {list}
      </div>
      <div className={`flex-1 min-w-0 ${!hasSelection ? 'hidden lg:block' : 'block'}`}>
        {hasSelection && (
          <div className="lg:hidden mb-3">
            <Button variant="ghost" size="sm" icon="arrow_back" onClick={onClearSelection}>
              {backLabel}
            </Button>
          </div>
        )}
        {detail}
      </div>
    </div>
  );
};

export interface StickyActionBarProps {
  children: React.ReactNode;
  className?: string;
}

export const StickyActionBar: React.FC<StickyActionBarProps> = ({ children, className = '' }) => {
  return (
    <div
      className={`sticky bottom-0 z-20 bg-surface border-t border-line px-4 py-3 pb-safe flex items-center gap-2 ${className}`}
    >
      {children}
    </div>
  );
};

export interface FABProps {
  icon: string;
  label: string;
  onClick: () => void;
  className?: string;
}

export const FAB: React.FC<FABProps> = ({ icon, label, onClick, className = '' }) => {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className={`fixed bottom-[76px] right-4 lg:bottom-8 lg:right-8 z-30 h-12 px-4 rounded-full bg-primary hover:bg-primary-dark text-white text-sm font-medium shadow-float inline-flex items-center gap-2 cursor-pointer tap-press ${className}`}
    >
      <span className="material-symbols-outlined text-[20px]">{icon}</span>
      <span>{label}</span>
    </button>
  );
};

export interface ScrollChipItem {
  id: string;
  label: string;
  count?: number;
}

export interface ScrollChipsProps {
  items: ScrollChipItem[];
  value: string;
  onChange: (id: string) => void;
  className?: string;
}

export const ScrollChips: React.FC<ScrollChipsProps> = ({ items, value, onChange, className = '' }) => {
  return (
    <div className={`flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5 ${className}`}>
      {items.map((item) => {
        const active = item.id === value;
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => onChange(item.id)}
            className={`min-h-[38px] px-3 py-1.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer tap-press ${
              active
                ? 'bg-primary text-white border-primary'
                : 'bg-surface text-ink-muted border-line hover:text-ink'
            }`}
          >
            <span>{item.label}</span>
            {item.count !== undefined && (
              <span className={`tabular-nums ${active ? 'text-white/85' : 'text-ink-subtle'}`}>
                ({item.count})
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
};

export interface SectionListProps {
  title: string;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}

export const SectionList: React.FC<SectionListProps> = ({ title, action, children, className = '' }) => {
  return (
    <div className={`bg-surface rounded-xl border border-line overflow-hidden ${className}`}>
      <div className="px-4 py-3 border-b border-line flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-ink truncate">{title}</h3>
        {action && <div className="shrink-0">{action}</div>}
      </div>
      <div className="divide-y divide-line">{children}</div>
    </div>
  );
};
