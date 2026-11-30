import React from 'react';
import { Button, Checkbox, Sheet } from '../ui';
import { LessonPlanEntity } from '../../store/types';

interface LessonApproveSheetProps {
  isOpen: boolean;
  onClose: () => void;
  durationValid: boolean;
  totalPhaseMinutes: number;
  targetMinutes: number;
  checkObjectives: boolean;
  checkMandarin: boolean;
  checkPacing: boolean;
  onChangeObjectives: (v: boolean) => void;
  onChangeMandarin: (v: boolean) => void;
  onChangePacing: (v: boolean) => void;
  onConfirmApprove: () => void;
}

export const LessonApproveSheet: React.FC<LessonApproveSheetProps> = ({
  isOpen,
  onClose,
  durationValid,
  totalPhaseMinutes,
  targetMinutes,
  checkObjectives,
  checkMandarin,
  checkPacing,
  onChangeObjectives,
  onChangeMandarin,
  onChangePacing,
  onConfirmApprove,
}) => (
  <Sheet
    isOpen={isOpen}
    onClose={onClose}
    title="Konfirmasi Persetujuan Guru"
    subtitle="Pastikan rencana pelajaran siap dipakai untuk kelas"
    footer={
      <>
        <Button variant="secondary" onClick={onClose}>
          Batal
        </Button>
        <Button
          icon="verified"
          disabled={!checkObjectives || !checkMandarin || !checkPacing}
          onClick={onConfirmApprove}
        >
          Setujui Sekarang
        </Button>
      </>
    }
  >
    <div className="space-y-3">
      {!durationValid && (
        <div className="p-3 rounded-xl bg-warning-soft border border-warning-border text-warning text-xs">
          Catatan: total durasi fase saat ini {totalPhaseMinutes} menit (target {targetMinutes} menit).
        </div>
      )}
      <Checkbox
        checked={checkObjectives}
        onChange={onChangeObjectives}
        label="Tujuan pembelajaran sesuai profil kelas dan tingkat HSK"
        description="Saya telah memeriksa ketercapaian tujuan dengan alokasi waktu."
      />
      <Checkbox
        checked={checkMandarin}
        onChange={onChangeMandarin}
        label="Hanzi sederhana dan tanda nada pinyin sudah akurat"
        description="Tidak ada angka nada atau kosakata di luar konteks."
      />
      <Checkbox
        checked={checkPacing}
        onChange={onChangePacing}
        label="Alur aktivitas guru dan siswa realistis diterapkan"
        description="Siap dijadikan materi kelas atau jadwal agenda."
      />
    </div>
  </Sheet>
);

interface LessonHistorySheetProps {
  isOpen: boolean;
  onClose: () => void;
  history: LessonPlanEntity['history'];
  onRestoreVersion: (version: number) => void;
}

export const LessonHistorySheet: React.FC<LessonHistorySheetProps> = ({
  isOpen,
  onClose,
  history,
  onRestoreVersion,
}) => (
  <Sheet
    isOpen={isOpen}
    onClose={onClose}
    title="Riwayat Versi Rencana Pelajaran"
    subtitle="Pulihkan versi terdahulu kapan saja"
  >
    <div className="space-y-2.5">
      {[...(history || [])].reverse().map((h) => (
        <div
          key={h.version}
          className="p-3 rounded-xl bg-canvas border border-line flex items-center justify-between gap-3"
        >
          <div className="min-w-0">
            <p className="text-sm font-semibold text-ink">
              Versi #{h.version} · {h.note}
            </p>
            <p className="text-xs text-ink-muted">
              {h.savedBy} · {h.savedAt}
            </p>
          </div>
          <Button size="sm" variant="secondary" onClick={() => onRestoreVersion(h.version)}>
            Pulihkan
          </Button>
        </div>
      ))}
    </div>
  </Sheet>
);
