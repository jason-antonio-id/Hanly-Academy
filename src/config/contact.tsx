import React from 'react';

export const CONTACT = {
  email: import.meta.env.VITE_CONTACT_EMAIL || 'antoniojason212@gmail.com',
  phoneDisplay: import.meta.env.VITE_CONTACT_PHONE || '0852-6455-2796',
  whatsappUrl: import.meta.env.VITE_CONTACT_WHATSAPP || 'https://wa.me/6285264552796',
} as const;

interface StudentCareActionsProps {
  compact?: boolean;
  className?: string;
}

export const StudentCareActions: React.FC<StudentCareActionsProps> = ({
  compact = false,
  className = '',
}) => {
  if (compact) {
    return (
      <div className={`flex flex-wrap items-center gap-3 text-[13px] ${className}`}>
        <a
          href={`mailto:${CONTACT.email}`}
          className="inline-flex items-center gap-1.5 text-ink hover:text-primary transition-colors underline underline-offset-2"
        >
          <span className="material-symbols-outlined text-[16px]">mail</span>
          <span>{CONTACT.email}</span>
        </a>
        <a
          href={CONTACT.whatsappUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 text-ink hover:text-primary transition-colors underline underline-offset-2"
        >
          <span className="material-symbols-outlined text-[16px]">chat</span>
          <span>WhatsApp {CONTACT.phoneDisplay}</span>
        </a>
      </div>
    );
  }

  return (
    <div className={`flex flex-col sm:flex-row gap-2 ${className}`}>
      <a
        href={`mailto:${CONTACT.email}`}
        className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-[10px] border border-line bg-surface text-ink text-[13px] font-medium hover:border-primary hover:text-primary transition-colors tap-press"
      >
        <span className="material-symbols-outlined text-[18px]">mail</span>
        <span className="truncate">Email ({CONTACT.email})</span>
      </a>
      <a
        href={CONTACT.whatsappUrl}
        target="_blank"
        rel="noopener noreferrer"
        className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-[10px] border border-primary-border bg-primary-soft text-primary text-[13px] font-semibold hover:bg-primary hover:text-surface transition-colors tap-press"
      >
        <span className="material-symbols-outlined text-[18px]">chat</span>
        <span>WhatsApp ({CONTACT.phoneDisplay})</span>
      </a>
    </div>
  );
};
