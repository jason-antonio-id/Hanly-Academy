import React from 'react';
import { BRAND } from '../config/brand';

interface LogoProps {
  size?: 'sm' | 'md' | 'lg';
  withText?: boolean;
  showSubtext?: boolean;
  roleBadge?: string;
  className?: string;
}

export const Logo: React.FC<LogoProps> = ({
  size = 'md',
  withText = true,
  showSubtext = true,
  roleBadge,
  className = '',
}) => {
  const sizeMap = {
    sm: { img: 'w-7 h-7 sm:w-8 sm:h-8', px: 28, title: 'text-[14px] sm:text-sm', sub: 'text-xs' },
    md: { img: 'w-7 h-7 sm:w-9 sm:h-9', px: 36, title: 'text-sm sm:text-base', sub: 'text-xs' },
    lg: { img: 'w-9 h-9 sm:w-12 sm:h-12', px: 48, title: 'text-base sm:text-xl', sub: 'text-xs' },
  };

  const current = sizeMap[size];

  return (
    <div className={`flex items-center gap-2 sm:gap-3 select-none ${className}`}>
      <img
        src="/hanly-logo.png"
        alt={`${BRAND.en} Logo`}
        width={current.px}
        height={current.px}
        className={`${current.img} object-contain shrink-0`}
      />
      {withText && (
        <div className="flex flex-col text-left">
          <div className="flex items-center gap-1.5 sm:gap-2">
            <span className={`font-semibold ${current.title} tracking-tight text-ink whitespace-nowrap`}>
              {BRAND.en}
            </span>
            <span className="hidden min-[400px]:inline font-chinese text-primary font-semibold text-xs sm:text-sm whitespace-nowrap">
              {BRAND.zh}
            </span>
            {roleBadge && (
              <span className="text-xs font-medium px-2 py-0.5 rounded-lg bg-primary-soft text-primary-dark border border-primary-border whitespace-nowrap">
                {roleBadge}
              </span>
            )}
          </div>
          {showSubtext && (
            <span className={`hidden sm:block ${current.sub} text-ink-subtle font-normal`}>
              {BRAND.tagline}
            </span>
          )}
        </div>
      )}
    </div>
  );
};

interface AvatarProps {
  name: string;
  hanzi?: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  variant?: 'terracotta' | 'sage' | 'neutral';
  className?: string;
  showInitialsOnly?: boolean;
}

export const Avatar: React.FC<AvatarProps> = ({
  name,
  hanzi,
  size = 'md',
  variant = 'terracotta',
  className = '',
}) => {
  const getInitials = (str: string) => {
    if (!str) return 'H';
    const parts = str.trim().split(/\s+/);
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  };

  const sizeClasses = {
    xs: 'w-6 h-6 text-xs rounded-lg',
    sm: 'w-8 h-8 text-xs rounded-xl',
    md: 'w-10 h-10 text-sm rounded-xl',
    lg: 'w-14 h-14 text-base rounded-xl',
    xl: 'w-20 h-20 text-xl rounded-sheet',
  };

  const variantClasses = {
    terracotta: 'bg-primary-soft text-primary-dark border border-primary-border',
    sage: 'bg-success-soft text-success border border-success-border',
    neutral: 'bg-canvas text-ink border border-line',
  };

  const initials = getInitials(name);

  return (
    <div
      className={`${sizeClasses[size]} ${variantClasses[variant]} font-semibold flex items-center justify-center select-none shrink-0 ${className}`}
      title={hanzi ? `${name} (${hanzi})` : name}
    >
      <span>{initials}</span>
    </div>
  );
};
