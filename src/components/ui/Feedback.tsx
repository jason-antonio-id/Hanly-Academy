import React from 'react';
import { Button } from './Button';

export interface EmptyStateAction {
  label: string;
  onClick: () => void;
}

export interface EmptyStateProps {
  icon?: string;
  title: string;
  description?: string;
  action?: React.ReactNode | EmptyStateAction;
  className?: string;
}

function isActionObject(action: unknown): action is EmptyStateAction {
  return (
    typeof action === 'object' &&
    action !== null &&
    !React.isValidElement(action) &&
    'label' in action &&
    'onClick' in action
  );
}

export const EmptyState: React.FC<EmptyStateProps> = ({
  icon = 'inbox',
  title,
  description,
  action,
  className = '',
}) => {
  return (
    <div
      className={`rounded-xl border border-line bg-surface p-6 sm:p-8 text-center space-y-2.5 ${className}`}
    >
      <div className="w-11 h-11 rounded-full bg-surface-muted text-ink-subtle flex items-center justify-center mx-auto">
        <span className="material-symbols-outlined text-[22px]">{icon}</span>
      </div>
      <h3 className="text-sm font-semibold text-ink">{title}</h3>
      {description && <p className="text-xs text-ink-muted max-w-md mx-auto">{description}</p>}
      {action && (
        <div className="pt-2 flex justify-center">
          {isActionObject(action) ? (
            <Button size="sm" onClick={action.onClick}>
              {action.label}
            </Button>
          ) : (
            action
          )}
        </div>
      )}
    </div>
  );
};

export const Divider: React.FC<{ className?: string }> = ({ className = '' }) => (
  <hr className={`border-0 border-t border-line ${className}`} />
);

export const Skeleton: React.FC<{ className?: string }> = ({ className = 'h-4 w-full' }) => (
  <div className={`bg-line/70 rounded-lg animate-pulse ${className}`} />
);
