import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { Button } from '../ui/Button';

interface CoachStep {
  icon: string;
  title: string;
  body: string;
}

const SISWA_STEPS: CoachStep[] = [
  {
    icon: 'space_dashboard',
    title: 'Beranda Pintas Belajar',
    body: 'Pantau agenda berikutnya, pintasan kelas, materi HSK, kuis aktif, serta progres belajar Anda langsung dari satu layar.',
  },
  {
    icon: 'calendar_month',
    title: 'Jadwal & Kalender Terstruktur',
    body: 'Klik tanggal di kalender untuk melihat sesi Zoom tatap muka, tenggat kuis, maupun agenda konsultasi bersama pengajar.',
  },
  {
    icon: 'chat',
    title: 'Chat Langsung dengan Laoshi',
    body: 'Bingung soal grammar atau kosakata? Tanyakan langsung lewat pesan dan lampirkan soal latihan untuk dibahas bersama.',
  },
];

const GURU_STEPS: CoachStep[] = [
  {
    icon: 'groups',
    title: 'Kelola Kelas Binaan',
    body: 'Atur peserta kelas HSK, jadwal rutin mingguan, hingga pantau kesiapan ujian setiap mahasiswa dalam satu panel.',
  },
  {
    icon: 'calendar_today',
    title: 'Jadwal Mengajar & Presensi',
    body: 'Buka ruang mengajar langsung sesuai tanggal sesi, catat kehadiran, dan jadwalkan pertemuan tambahan dengan cepat.',
  },
  {
    icon: 'chat',
    title: 'Pesan & Evaluasi Siswa',
    body: 'Tanggapi pertanyaan soal dari mahasiswa, kirim template jawaban cepat, dan nilai lembar kuis secara efisien.',
  },
];

export interface OnboardingOverlayProps {
  isOpen: boolean;
  role: 'siswa' | 'guru';
  onFinish: () => void;
}

export const OnboardingOverlay: React.FC<OnboardingOverlayProps> = ({
  isOpen,
  role,
  onFinish,
}) => {
  const [stepIndex, setStepIndex] = useState(0);
  if (!isOpen || typeof document === 'undefined') return null;

  const steps = role === 'guru' ? GURU_STEPS : SISWA_STEPS;
  const current = steps[stepIndex] || steps[0];
  const isLast = stepIndex === steps.length - 1;

  return createPortal(
    <div className="fixed inset-0 z-[140] flex items-center justify-center p-4 bg-ink/55">
      <div className="w-full max-w-md bg-surface rounded-sheet border border-line shadow-float overflow-hidden">
        <div className="p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-primary bg-primary-soft border border-primary-border px-2.5 py-1 rounded-lg">
              Panduan {stepIndex + 1} dari {steps.length}
            </span>
            <button
              type="button"
              onClick={onFinish}
              className="text-xs font-medium text-ink-muted hover:text-ink px-2 py-1 cursor-pointer"
            >
              Lewati
            </button>
          </div>

          <div className="w-12 h-12 rounded-xl bg-primary-soft text-primary flex items-center justify-center">
            <span className="material-symbols-outlined text-[24px]">{current.icon}</span>
          </div>

          <div className="space-y-1.5">
            <h2 className="text-lg font-semibold text-ink">{current.title}</h2>
            <p className="text-sm text-ink-muted leading-relaxed">{current.body}</p>
          </div>

          <div className="flex items-center gap-1.5 pt-1">
            {steps.map((_, idx) => (
              <span
                key={idx}
                className={`h-1.5 rounded-full transition-all ${
                  idx === stepIndex ? 'w-6 bg-primary' : 'w-2 bg-line-strong'
                }`}
              />
            ))}
          </div>
        </div>

        <div className="px-5 py-3.5 border-t border-line bg-canvas flex items-center justify-between gap-2">
          <Button
            variant="ghost"
            size="sm"
            disabled={stepIndex === 0}
            onClick={() => setStepIndex((i) => Math.max(0, i - 1))}
          >
            Sebelumnya
          </Button>
          {isLast ? (
            <Button
              variant="primary"
              size="md"
              onClick={() => {
                setStepIndex(0);
                onFinish();
              }}
            >
              Mulai Gunakan
            </Button>
          ) : (
            <Button
              variant="primary"
              size="md"
              onClick={() => setStepIndex((i) => Math.min(steps.length - 1, i + 1))}
            >
              Berikutnya
            </Button>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
};
