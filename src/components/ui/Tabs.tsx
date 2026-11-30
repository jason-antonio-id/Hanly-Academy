import React from 'react';

export interface TabItem<T extends string = string> {
  id: T;
  label: string;
  count?: number;
  icon?: string;
}

export interface TabsProps<T extends string = string> {
  items: TabItem<T>[];
  value: T;
  onChange: (value: T) => void;
  className?: string;
}

export function Tabs<T extends string>({
  items,
  value,
  onChange,
  className = '',
}: TabsProps<T>) {
  return (
    <div
      role="tablist"
      className={`flex items-center gap-1 border-b border-line overflow-x-auto no-scrollbar ${className}`}
    >
      {items.map((item) => {
        const active = item.id === value;
        return (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(item.id)}
            className={`min-h-[44px] px-3.5 py-2 text-sm font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 border-b-2 transition-colors cursor-pointer ${
              active
                ? 'border-primary text-primary font-semibold'
                : 'border-transparent text-ink-muted hover:text-ink'
            }`}
          >
            {item.icon && <span className="material-symbols-outlined text-[18px]">{item.icon}</span>}
            <span>{item.label}</span>
            {item.count !== undefined && (
              <span
                className={`px-1.5 py-0.5 rounded-lg text-xs tabular-nums ${
                  active ? 'bg-primary-soft text-primary' : 'bg-surface-muted text-ink-muted'
                }`}
              >
                {item.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

export function SegmentedControl<T extends string>({
  items,
  value,
  onChange,
  className = '',
}: TabsProps<T>) {
  return (
    <div
      className={`inline-flex items-center gap-1 p-1 rounded-lg bg-surface-muted border border-line ${className}`}
    >
      {items.map((item) => {
        const active = item.id === value;
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => onChange(item.id)}
            className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              active
                ? 'bg-surface text-ink font-semibold border border-line'
                : 'text-ink-muted hover:text-ink border border-transparent'
            }`}
          >
            {item.icon && <span className="material-symbols-outlined text-[16px]">{item.icon}</span>}
            <span>{item.label}</span>
            {item.count !== undefined && (
              <span className="text-xs text-ink-subtle tabular-nums">({item.count})</span>
            )}
          </button>
        );
      })}
    </div>
  );
}
