import React from 'react';
import { useNavigate } from 'react-router-dom';

export interface AppBarAction {
  icon: string;
  label: string;
  onClick: () => void;
  badge?: number;
}

export interface AppBarProps {
  title: string;
  subtitle?: string;
  fallbackPath?: string;
  onBack?: () => void;
  actions?: AppBarAction[];
  variant?: 'surface' | 'primary';
}

export const AppBar: React.FC<AppBarProps> = ({
  title,
  subtitle,
  fallbackPath = '/',
  onBack,
  actions = [],
  variant = 'surface',
}) => {
  const navigate = useNavigate();

  const handleBack = () => {
    if (onBack) {
      onBack();
      return;
    }
    if (window.history.length > 1) {
      navigate(-1);
    } else {
      navigate(fallbackPath);
    }
  };

  const isPrimary = variant === 'primary';

  return (
    <header
      className={`shrink-0 z-40 pt-safe min-h-[52px] px-3 py-1.5 flex items-center justify-between gap-2 ${
        isPrimary
          ? 'bg-primary text-white border-b border-primary-dark'
          : 'bg-surface/95 backdrop-blur-xs text-ink border-b border-line'
      }`}
    >
      <div className="flex items-center gap-2 min-w-0 flex-1">
        <button
          type="button"
          onClick={handleBack}
          aria-label="Kembali"
          className={`w-11 h-11 rounded-lg flex items-center justify-center transition-colors cursor-pointer tap-press shrink-0 ${
            isPrimary
              ? 'bg-surface/15 hover:bg-surface/25 text-white'
              : 'hover:bg-primary-soft text-ink'
          }`}
        >
          <span className="material-symbols-outlined text-[20px]">arrow_back</span>
        </button>

        <div className="min-w-0">
          <h1
            className={`text-base font-semibold truncate leading-tight ${
              isPrimary ? 'text-white' : 'text-ink'
            }`}
          >
            {title}
          </h1>
          {subtitle && (
            <p className={`text-xs truncate ${isPrimary ? 'text-white/80' : 'text-ink-muted'}`}>
              {subtitle}
            </p>
          )}
        </div>
      </div>

      {actions.length > 0 && (
        <div className="flex items-center gap-1 shrink-0">
          {actions.slice(0, 2).map((act, idx) => (
            <button
              key={idx}
              type="button"
              onClick={act.onClick}
              aria-label={act.label}
              className={`relative w-11 h-11 rounded-lg flex items-center justify-center transition-colors cursor-pointer tap-press ${
                isPrimary
                  ? 'bg-surface/15 hover:bg-surface/25 text-white'
                  : 'hover:bg-primary-soft text-ink-muted hover:text-primary'
              }`}
            >
              <span className="material-symbols-outlined text-[20px]">{act.icon}</span>
              {act.badge && act.badge > 0 ? (
                <span
                  className={`absolute top-1.5 right-1.5 min-w-4 h-4 px-1 rounded-full text-xs font-semibold flex items-center justify-center leading-none ${
                    isPrimary ? 'bg-surface text-primary' : 'bg-primary text-white'
                  }`}
                >
                  {act.badge > 9 ? '9+' : act.badge}
                </span>
              ) : null}
            </button>
          ))}
        </div>
      )}
    </header>
  );
};
