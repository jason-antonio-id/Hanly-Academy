import React from 'react';
import { Button, Sheet } from '../ui';

interface ExitModalProps {
  isOpen: boolean;
  answeredCount: number;
  totalQuestions: number;
  allowExitResume?: boolean;
  onClose: () => void;
  onSaveAndExit: () => void;
  onSubmitNow: () => void;
}

export const ExamExitModal: React.FC<ExitModalProps> = ({
  isOpen,
  answeredCount,
  totalQuestions,
  allowExitResume,
  onClose,
  onSaveAndExit,
  onSubmitNow,
}) => {
  return (
    <Sheet
      isOpen={isOpen}
      onClose={onClose}
      title="Keluar dari Simulasi Ujian?"
      maxWidth="max-w-md"
    >
      <p className="text-sm text-ink-muted leading-relaxed">
        Kamu telah menjawab <span className="font-semibold text-ink">{answeredCount}</span> dari{' '}
        {totalQuestions} soal. Pilih tindakan di bawah ini:
      </p>

      <div className="space-y-2 pt-1">
        <Button variant="secondary" fullWidth onClick={onClose}>
          1. Lanjutkan Ujian
        </Button>

        {allowExitResume && (
          <Button variant="secondary" fullWidth onClick={onSaveAndExit}>
            2. Keluar dan Simpan (Lanjutkan Nanti)
          </Button>
        )}

        <Button variant="danger" fullWidth onClick={onSubmitNow}>
          3. Keluar dan Kumpulkan Sekarang
        </Button>
      </div>
    </Sheet>
  );
};

interface SubmitModalProps {
  isOpen: boolean;
  answeredCount: number;
  unansweredCount: number;
  flaggedCount: number;
  onClose: () => void;
  onConfirmSubmit: () => void;
}

export const ExamSubmitModal: React.FC<SubmitModalProps> = ({
  isOpen,
  answeredCount,
  unansweredCount,
  flaggedCount,
  onClose,
  onConfirmSubmit,
}) => {
  return (
    <Sheet
      isOpen={isOpen}
      onClose={onClose}
      title="Kumpulkan Lembar Jawaban?"
      maxWidth="max-w-md"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Periksa Kembali
          </Button>
          <Button onClick={onConfirmSubmit}>Kumpulkan Sekarang</Button>
        </>
      }
    >
      <div className="p-4 rounded-xl bg-canvas border border-line text-sm space-y-2">
        <p className="flex justify-between">
          <span className="text-ink-muted">Soal Terjawab</span>
          <span className="font-semibold text-primary tabular-nums">{answeredCount} Soal</span>
        </p>
        <p className="flex justify-between">
          <span className="text-ink-muted">Belum Terjawab</span>
          <span className="font-semibold text-danger tabular-nums">{unansweredCount} Soal</span>
        </p>
        <p className="flex justify-between">
          <span className="text-ink-muted">Ditandai Ragu</span>
          <span className="font-semibold text-warning tabular-nums">{flaggedCount} Soal</span>
        </p>
      </div>
    </Sheet>
  );
};

interface StrokeModalProps {
  isOpen: boolean;
  character: string;
  onClose: () => void;
}

export const ExamStrokeOrderModal: React.FC<StrokeModalProps> = ({
  isOpen,
  character,
  onClose,
}) => {
  return (
    <Sheet
      isOpen={isOpen}
      onClose={onClose}
      title="Urutan Goresan Karakter"
      maxWidth="max-w-sm"
      footer={
        <Button variant="secondary" fullWidth onClick={onClose}>
          Tutup Panduan
        </Button>
      }
    >
      <div className="p-6 bg-canvas rounded-xl border border-line flex items-center justify-center">
        <span className="font-chinese text-6xl text-primary font-semibold">
          {character || '字'}
        </span>
      </div>
      <p className="text-xs text-ink-muted text-center">
        Kaidah standar: Atas ke bawah, kiri ke kanan, horizontal sebelum vertikal.
      </p>
    </Sheet>
  );
};
