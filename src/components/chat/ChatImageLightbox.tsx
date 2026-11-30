import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';

interface ChatImageLightboxProps {
  src: string | null;
  name?: string;
  onClose: () => void;
}

export const ChatImageLightbox: React.FC<ChatImageLightboxProps> = ({ src, name, onClose }) => {
  useEffect(() => {
    if (!src) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [src, onClose]);

  if (!src) return null;

  return createPortal(
    <div
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Pratinjau Gambar"
      className="fixed inset-0 z-[70] bg-ink/80 flex flex-col items-center justify-center p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="max-w-4xl w-full flex flex-col items-center gap-3"
      >
        <div className="w-full flex items-center justify-between text-white px-2">
          <span className="text-xs font-semibold truncate">{name || 'Gambar Lampiran'}</span>
          <div className="flex items-center gap-2">
            <a
              href={src}
              download={name || 'hanly-chat-image.png'}
              className="px-3 py-1.5 rounded-lg bg-surface/15 hover:bg-surface/25 text-white text-xs font-medium inline-flex items-center gap-1"
            >
              <span className="material-symbols-outlined text-[16px]">download</span>
              <span>Unduh</span>
            </a>
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup pratinjau gambar"
              className="p-1.5 rounded-lg bg-surface/15 hover:bg-surface/25 text-white cursor-pointer"
            >
              <span className="material-symbols-outlined text-[20px]">close</span>
            </button>
          </div>
        </div>
        <img
          src={src}
          alt={name || 'Lampiran'}
          className="max-h-[82dvh] max-w-full rounded-xl shadow-float object-contain bg-ink/40"
        />
      </div>
    </div>,
    document.body
  );
};
