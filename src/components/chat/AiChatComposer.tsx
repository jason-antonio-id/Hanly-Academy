import React, { useState } from 'react';
import { useVisualViewport } from '../../hooks/useVisualViewport';

interface QuickChip {
  label: string;
  prompt: string;
  mode?: 'chat' | 'quiz_me';
}

export type AiChatSource = 'gemini' | 'simulation';

interface AiChatComposerProps {
  role: 'siswa' | 'guru';
  value: string;
  onChange: (val: string) => void;
  onSend: (text?: string, mode?: 'chat' | 'quiz_me', source?: AiChatSource) => void;
  onStop: () => void;
  isStreaming: boolean;
  classOptions: Array<{ id: string; label: string }>;
  selectedClassId: string;
  onClassChange: (classId: string) => void;
  disabled?: boolean;
}

const MAX_CHARS = 1500;

export const AiChatComposer: React.FC<AiChatComposerProps> = ({
  role,
  value,
  onChange,
  onSend,
  onStop,
  isStreaming,
  classOptions,
  selectedClassId,
  onClassChange,
  disabled,
}) => {
  const { keyboardOffset } = useVisualViewport();
  const [chipSource, setChipSource] = useState<AiChatSource>('gemini');

  const chips: QuickChip[] =
    role === 'siswa'
      ? [
          { label: 'Beri petunjuk tata bahasa', prompt: 'Jelaskan pola kalimat dari materi kelas minggu ini', mode: 'chat' },
          { label: 'Uji aku (3 soal cepat)', prompt: 'Uji pemahaman saya tentang kosakata kelas hari ini', mode: 'quiz_me' },
          { label: 'Tips beda nada', prompt: 'Bagaimana membedakan nada ke-2 dan ke-3 dalam kalimat?', mode: 'chat' },
        ]
      : [
          { label: 'Ide aktivitas kelas', prompt: 'Berikan ide aktivitas kelas 15 menit yang aktif untuk topik minggu ini' },
          { label: 'Beda tata bahasa', prompt: 'Bandingkan dua pola tata bahasa yang sering membingungkan siswa beserta contoh' },
          { label: 'Susun kalimat latihan', prompt: 'Buatkan 5 kalimat latihan sederhana lengkap dengan Hanzi, pinyin, dan artinya' },
        ];

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (!isStreaming && value.trim() && !disabled) {
        onSend(value, 'chat', chipSource);
      }
    }
  };

  return (
    <div
      className="shrink-0 border-t border-line bg-surface px-3 sm:px-6 pt-2.5 pb-3 pb-safe space-y-2"
      style={keyboardOffset > 0 ? { paddingBottom: `${Math.min(keyboardOffset, 12)}px` } : undefined}
    >
      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
        {classOptions.length > 0 && (
          <select
            aria-label="Konteks Kelas"
            value={selectedClassId}
            onChange={(e) => onClassChange(e.target.value)}
            className="shrink-0 h-8 px-2.5 rounded-lg bg-canvas border border-line text-xs text-ink font-medium focus:outline-none focus:border-primary"
          >
            <option value="">Semua Materi</option>
            {classOptions.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </select>
        )}

        <div className="shrink-0 h-8 rounded-lg border border-line bg-canvas p-0.5 flex items-center gap-0.5">
          <button
            type="button"
            onClick={() => setChipSource('simulation')}
            className={`h-7 px-2 rounded-md text-xs font-medium cursor-pointer transition-colors ${
              chipSource === 'simulation'
                ? 'bg-primary-soft text-primary'
                : 'text-ink-muted hover:text-ink'
            }`}
          >
            Simulasi
          </button>
          <button
            type="button"
            onClick={() => setChipSource('gemini')}
            className={`h-7 px-2 rounded-md text-xs font-medium cursor-pointer transition-colors ${
              chipSource === 'gemini'
                ? 'bg-primary text-surface'
                : 'text-ink-muted hover:text-ink'
            }`}
          >
            Gemini
          </button>
        </div>

        {chips.map((chip) => (
          <button
            key={chip.label}
            type="button"
            disabled={isStreaming || disabled}
            onClick={() => onSend(chip.prompt, chip.mode || 'chat', chipSource)}
            className="shrink-0 h-8 px-2.5 rounded-lg bg-canvas border border-line text-xs font-medium text-ink-muted hover:border-primary hover:text-ink disabled:opacity-50 cursor-pointer whitespace-nowrap"
          >
            {chip.label}
          </button>
        ))}
      </div>

      <div className="flex flex-col sm:flex-row sm:items-end gap-2">
        <div className="flex-1 min-w-0 relative">
          <textarea
            rows={2}
            maxLength={MAX_CHARS}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            onKeyDown={handleKeyDown}
            disabled={disabled}
            placeholder={
              role === 'siswa'
                ? 'Tanya Xiao Bao seputar Mandarin atau materi HSK...'
                : 'Tulis kebutuhan pengajaran atau materi kelas...'
            }
            className="w-full min-h-[48px] max-h-32 px-3 py-2.5 rounded-xl bg-canvas border border-line text-base sm:text-sm text-ink placeholder:text-ink-subtle focus:bg-surface focus:outline-none focus:border-primary resize-none"
          />
          <span className="block text-right text-xs text-ink-subtle mt-0.5 tabular-nums">
            {value.length}/{MAX_CHARS}
          </span>
        </div>

        <div className="flex items-center justify-end gap-2 sm:mb-5 shrink-0">
          {isStreaming ? (
            <button
              type="button"
              onClick={onStop}
              className="min-w-[44px] min-h-[44px] px-3.5 rounded-xl bg-danger-soft border border-danger-border text-danger text-xs font-semibold flex items-center justify-center gap-1 cursor-pointer shrink-0"
              aria-label="Hentikan respons"
            >
              <span className="material-symbols-outlined text-[18px]">stop</span>
              <span>Stop</span>
            </button>
          ) : (
            <>
              <button
                type="button"
                disabled={!value.trim() || disabled}
                onClick={() => onSend(value, 'chat', 'simulation')}
                className="min-h-[44px] px-3 rounded-xl bg-surface hover:bg-canvas border border-line-strong text-ink text-xs font-semibold flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer shrink-0"
                aria-label="Kirim dengan Data Simulasi"
              >
                <span className="material-symbols-outlined text-[17px] text-primary">science</span>
                <span>Simulasi</span>
              </button>
              <button
                type="button"
                disabled={!value.trim() || disabled}
                onClick={() => onSend(value, 'chat', 'gemini')}
                className="min-h-[44px] px-3.5 rounded-xl bg-primary hover:bg-primary-dark text-surface text-xs font-semibold flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer shrink-0"
                aria-label="Kirim dengan Gemini AI"
              >
                <span className="material-symbols-outlined text-[17px]">auto_awesome</span>
                <span>Gemini AI</span>
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
