import React from 'react';

export interface FormFieldProps {
  label: string;
  hint?: string;
  error?: string;
  required?: boolean;
  htmlFor?: string;
  children: React.ReactNode;
  className?: string;
}

export const FormField: React.FC<FormFieldProps> = ({
  label,
  hint,
  error,
  required,
  htmlFor,
  children,
  className = '',
}) => {
  return (
    <div className={`space-y-1.5 ${className}`}>
      <label htmlFor={htmlFor} className="block text-sm font-medium text-ink">
        {label}
        {required && <span className="text-primary ml-1">*</span>}
      </label>
      {children}
      {error ? (
        <p className="text-xs text-danger">{error}</p>
      ) : hint ? (
        <p className="text-xs text-ink-subtle">{hint}</p>
      ) : null}
    </div>
  );
};

export const Input: React.FC<React.InputHTMLAttributes<HTMLInputElement> & { icon?: string }> = ({
  icon,
  className = '',
  ...rest
}) => {
  if (icon) {
    return (
      <div className="relative flex items-center">
        <span className="material-symbols-outlined absolute left-3 text-[18px] text-ink-subtle pointer-events-none">
          {icon}
        </span>
        <input
          className={`w-full min-h-[44px] pl-9 pr-3 py-2 rounded-lg bg-surface border border-line text-sm text-ink placeholder:text-ink-subtle focus:outline-none focus:border-primary transition-colors ${className}`}
          {...rest}
        />
      </div>
    );
  }
  return (
    <input
      className={`w-full min-h-[44px] px-3 py-2 rounded-lg bg-surface border border-line text-sm text-ink placeholder:text-ink-subtle focus:outline-none focus:border-primary transition-colors ${className}`}
      {...rest}
    />
  );
};

export const Textarea: React.FC<React.TextareaHTMLAttributes<HTMLTextAreaElement>> = ({
  className = '',
  ...rest
}) => {
  return (
    <textarea
      className={`w-full px-3 py-2.5 rounded-lg bg-surface border border-line text-sm text-ink placeholder:text-ink-subtle focus:outline-none focus:border-primary transition-colors ${className}`}
      {...rest}
    />
  );
};

export const Select: React.FC<React.SelectHTMLAttributes<HTMLSelectElement>> = ({
  className = '',
  children,
  ...rest
}) => {
  return (
    <select
      className={`w-full min-h-[44px] px-3 py-2 rounded-lg bg-surface border border-line text-sm text-ink focus:outline-none focus:border-primary transition-colors ${className}`}
      {...rest}
    >
      {children}
    </select>
  );
};

export interface SwitchProps {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  description?: string;
  disabled?: boolean;
}

export const Switch: React.FC<SwitchProps> = ({
  checked,
  onChange,
  label,
  description,
  disabled = false,
}) => {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className="w-full min-h-[48px] py-2 flex items-center justify-between gap-4 text-left cursor-pointer disabled:opacity-50"
    >
      <div className="min-w-0">
        <span className="block text-sm font-medium text-ink">{label}</span>
        {description && <span className="block text-xs text-ink-muted mt-0.5">{description}</span>}
      </div>
      <span
        className={`w-11 h-6 rounded-full p-0.5 transition-colors shrink-0 flex items-center ${
          checked ? 'bg-primary justify-end' : 'bg-line-strong justify-start'
        }`}
      >
        <span className="w-5 h-5 rounded-full bg-surface border border-line" />
      </span>
    </button>
  );
};

export interface CheckboxProps {
  id?: string;
  checked: boolean;
  onChange: (next: boolean) => void;
  label: React.ReactNode;
  description?: string;
}

export const Checkbox: React.FC<CheckboxProps> = ({
  id,
  checked,
  onChange,
  label,
  description,
}) => {
  return (
    <label htmlFor={id} className="min-h-[44px] flex items-start gap-3 py-1.5 cursor-pointer">
      <input
        id={id}
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="mt-0.5 w-5 h-5 rounded accent-primary shrink-0 cursor-pointer"
      />
      <div className="min-w-0">
        <span className="block text-sm font-medium text-ink">{label}</span>
        {description && <span className="block text-xs text-ink-muted mt-0.5">{description}</span>}
      </div>
    </label>
  );
};
