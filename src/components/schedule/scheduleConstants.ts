export const SCHEDULE_TYPE_CONFIG = {
  live: { label: 'Live Class', icon: 'videocam', color: 'text-primary border-primary-border bg-primary-soft' },
  tugas: { label: 'Tugas', icon: 'assignment', color: 'text-warning border-warning-border bg-warning-soft' },
  kuis: { label: 'Kuis', icon: 'quiz', color: 'text-primary-dark border-primary-border bg-primary-soft' },
  ujian: { label: 'Ujian', icon: 'fact_check', color: 'text-ink border-line-strong bg-surface-muted' },
  konsultasi: { label: 'Konsultasi', icon: 'support_agent', color: 'text-ink-muted border-line bg-canvas' },
} as const;

export const SCHEDULE_MONTH_NAMES = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
];
