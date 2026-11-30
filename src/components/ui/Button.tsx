import React from 'react';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger' | 'soft';
  size?: 'sm' | 'md' | 'lg';
  icon?: string;
  loading?: boolean;
  fullWidth?: boolean;
}

export const Button: React.FC<ButtonProps> = ({
  variant = 'primary',
  size = 'md',
  icon,
  loading = false,
  fullWidth = false,
  disabled,
  className = '',
  children,
  type = 'button',
  ...rest
}) => {
  const variantClasses = {
    primary: 'bg-primary text-white border border-primary hover:bg-primary-dark',
    secondary: 'bg-surface text-ink border border-line hover:bg-canvas hover:border-line-strong',
    ghost: 'bg-transparent text-ink-muted border border-transparent hover:bg-primary-soft hover:text-primary',
    danger: 'bg-danger-soft text-danger border border-danger-border hover:bg-danger hover:text-white',
    soft: 'bg-primary-soft text-primary border border-primary-border hover:bg-primary hover:text-white',
  };

  const sizeClasses = {
    sm: 'min-h-[38px] px-3 py-1.5 text-xs gap-1.5',
    md: 'min-h-[44px] px-4 py-2 text-sm gap-2',
    lg: 'min-h-[48px] px-5 py-2.5 text-sm gap-2',
  };

  return (
    <button
      type={type}
      disabled={disabled || loading}
      className={`inline-flex items-center justify-center rounded-lg font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer tap-press disabled:opacity-50 disabled:cursor-not-allowed ${
        variantClasses[variant]
      } ${sizeClasses[size]} ${fullWidth ? 'w-full' : ''} ${className}`}
      {...rest}
    >
      {icon && (
        <span className="material-symbols-outlined text-[18px]">
          {loading ? 'progress_activity' : icon}
        </span>
      )}
      {children && <span className="inline-flex items-center justify-center gap-2">{children}</span>}
    </button>
  );
};

export interface IconButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  icon: string;
  label: string;
  variant?: 'ghost' | 'surface' | 'soft' | 'outline' | 'primary';
  size?: 'sm' | 'md';
  badge?: number;
}

export const IconButton: React.FC<IconButtonProps> = ({
  icon,
  label,
  variant = 'surface',
  size = 'md',
  badge,
  className = '',
  type = 'button',
  ...rest
}) => {
  const variantClasses = {
    ghost: 'bg-transparent text-ink-muted hover:bg-primary-soft hover:text-primary',
    surface: 'bg-surface text-ink border border-line hover:border-line-strong hover:bg-canvas',
    outline: 'bg-surface text-ink border border-line hover:border-line-strong hover:bg-canvas',
    soft: 'bg-primary-soft text-primary border border-primary-border hover:bg-primary hover:text-white',
    primary: 'bg-primary text-white border border-primary hover:bg-primary-dark',
  };

  const dim = size === 'sm' ? 'w-10 h-10' : 'w-11 h-11';

  return (
    <button
      type={type}
      aria-label={label}
      title={label}
      className={`relative ${dim} rounded-lg inline-flex items-center justify-center shrink-0 transition-colors cursor-pointer tap-press disabled:opacity-50 ${variantClasses[variant]} ${className}`}
      {...rest}
    >
      <span className="material-symbols-outlined text-[20px]">{icon}</span>
      {badge && badge > 0 ? (
        <span className="absolute top-1.5 right-1.5 min-w-4 h-4 px-1 rounded-full bg-primary text-white text-xs font-semibold flex items-center justify-center leading-none">
          {badge > 9 ? '9+' : badge}
        </span>
      ) : null}
    </button>
  );
};
