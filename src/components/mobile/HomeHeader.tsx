import React from 'react';
import { Avatar } from '../Branding';

export interface HomeHeaderProps {
  greeting: string;
  displayName: string;
  selectorLabel: string;
  onSelectorClick?: () => void;
  unreadNotifCount: number;
  onOpenNotifications: () => void;
  onOpenProfile: () => void;
}

export const HomeHeader: React.FC<HomeHeaderProps> = ({
  greeting,
  displayName,
  selectorLabel,
  onSelectorClick,
  unreadNotifCount,
  onOpenNotifications,
  onOpenProfile,
}) => {
  return (
    <div className="relative bg-gradient-to-b from-primary via-primary-dark to-primary-dark pt-safe pt-4 pb-11 px-4 sm:px-6 text-white overflow-hidden">
      <div className="flex items-center justify-between gap-2 relative z-10">
        {onSelectorClick ? (
          <button
            type="button"
            onClick={onSelectorClick}
            className="min-h-[44px] px-3.5 py-2 rounded-lg bg-surface text-ink text-xs font-medium flex items-center gap-1.5 cursor-pointer tap-press max-w-[65%]"
          >
            <span className="material-symbols-outlined text-[18px] text-primary shrink-0">school</span>
            <span className="truncate">{selectorLabel}</span>
            <span className="material-symbols-outlined text-[18px] text-ink-muted shrink-0">expand_more</span>
          </button>
        ) : (
          <div className="min-h-[44px] px-3.5 py-2 rounded-lg bg-surface text-ink text-xs font-medium inline-flex items-center gap-1.5">
            <span className="material-symbols-outlined text-[18px] text-primary">school</span>
            <span>{selectorLabel}</span>
          </div>
        )}

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onOpenNotifications}
            className="relative w-11 h-11 rounded-full bg-surface/15 hover:bg-surface/25 text-white flex items-center justify-center transition-colors cursor-pointer tap-press"
            aria-label="Notifikasi"
          >
            <span className="material-symbols-outlined text-[20px]">notifications</span>
            {unreadNotifCount > 0 && (
              <span className="absolute top-1.5 right-1.5 min-w-4 h-4 px-1 rounded-full bg-surface text-primary text-xs font-semibold flex items-center justify-center leading-none">
                {unreadNotifCount > 9 ? '9+' : unreadNotifCount}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={onOpenProfile}
            className="w-11 h-11 rounded-full bg-surface/20 border border-surface/60 flex items-center justify-center cursor-pointer tap-press overflow-hidden"
            aria-label="Profil"
          >
            <Avatar name={displayName} size="sm" className="w-full h-full text-xs rounded-full" />
          </button>
        </div>
      </div>

      <div className="mt-4 relative z-10">
        <p className="text-white/80 text-xs font-normal">{greeting},</p>
        <h1 className="text-[20px] font-semibold tracking-tight truncate mt-0.5">{displayName}</h1>
      </div>
    </div>
  );
};

export interface ShortcutItem {
  title: string;
  path: string;
  icon: string;
  isMore?: boolean;
  dotBadge?: boolean;
}

export interface ShortcutGridProps {
  items: ShortcutItem[];
  onSelect: (item: ShortcutItem) => void;
}

export const ShortcutGrid: React.FC<ShortcutGridProps> = ({ items, onSelect }) => {
  return (
    <div className="px-4 -mt-7 relative z-20">
      <div className="bg-surface rounded-xl p-3 border border-line grid grid-cols-4 gap-1.5 text-center">
        {items.map((item, idx) => (
          <button
            key={idx}
            type="button"
            onClick={() => onSelect(item)}
            className="relative flex flex-col items-center justify-center min-h-[68px] p-1.5 rounded-lg hover:bg-primary-soft transition-colors cursor-pointer tap-press"
          >
            <div className="w-10 h-10 rounded-full bg-primary-soft text-primary flex items-center justify-center mb-1">
              <span className="material-symbols-outlined text-[22px]">{item.icon}</span>
            </div>
            <span className="text-xs font-medium text-ink truncate w-full">{item.title}</span>
            {item.dotBadge && (
              <span className="absolute top-2 right-3 w-2 h-2 rounded-full bg-primary" />
            )}
          </button>
        ))}
      </div>
    </div>
  );
};
