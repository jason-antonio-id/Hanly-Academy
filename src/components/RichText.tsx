import React from 'react';
import { sanitizeHtml } from '../lib/sanitize';

interface RichTextProps {
  html: string;
  className?: string;
  renderBlankSlot?: boolean;
}

export const RichText: React.FC<RichTextProps> = ({
  html,
  className = '',
  renderBlankSlot = false,
}) => {
  if (!html) return null;

  let clean = sanitizeHtml(html);

  if (renderBlankSlot && clean.includes('____')) {
    clean = clean.replace(
      /____/g,
      '<span class="inline-block border-b-2 border-primary min-w-[3.5rem] mx-1 text-center font-semibold text-primary select-none" aria-label="titik-titik kosong">&nbsp;&nbsp;&nbsp;&nbsp;</span>'
    );
  }

  return (
    <div
      className={`whitespace-pre-wrap leading-[1.7] text-ink ${className}`}
      dangerouslySetInnerHTML={{ __html: clean }}
    />
  );
};
