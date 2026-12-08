import React from 'react';
import { Badge, Button, Card } from '../ui';
import { useDb } from '../../store/db';
import {
  clearAiPresentationPackage,
  hasAiSimulationPackage,
  isAiDemoMode,
  loadAiPresentationPackage,
} from '../../services/ai';
import { showToast } from '../../utils/toast';

interface AiSimulationBannerProps {
  role: 'guru' | 'siswa';
  userId: string;
  compact?: boolean;
  onLoaded?: () => void;
  onCleared?: () => void;
}

export const AiSimulationBanner: React.FC<AiSimulationBannerProps> = ({
  role,
  userId,
  compact = false,
  onLoaded,
  onCleared,
}) => {
  const { db } = useDb();
  const hasPackage = hasAiSimulationPackage(db);
  const demoMode = isAiDemoMode();

  const handleLoad = () => {
    const res = loadAiPresentationPackage({ role, userId });
    if (role === 'guru') {
      showToast(
        `Data demo dimuat: ${res.lessonsCount} rencana, ${res.materialsCount} materi & ${res.quizzesCount} kuis.`
      );
    } else {
      showToast('Data demo Siswa (Xiao Bao, Speaking & Flashcard) siap digunakan.');
    }
    onLoaded?.();
  };

  const handleClear = () => {
    clearAiPresentationPackage(userId);
    showToast('Data demo dibersihkan tanpa mengubah data asli Anda.');
    onCleared?.();
  };

  return (
    <Card
      padding={compact ? 'sm' : 'md'}
      className="bg-surface border-line flex flex-wrap items-center justify-between gap-3"
    >
      <div className="space-y-0.5 min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="material-symbols-outlined text-[18px] text-primary">science</span>
          <h3 className="text-sm font-semibold text-ink">
            {demoMode ? 'Mode Demo AI Aktif' : 'Data Demo Presentasi'}
          </h3>
          <Badge tone={hasPackage ? 'success' : 'neutral'}>
            {hasPackage ? 'Terisi' : 'Kosong'}
          </Badge>
        </div>
        <p className="text-xs text-ink-muted leading-relaxed">
          {role === 'guru'
            ? 'Muat atau hapus contoh materi, rencana pelajaran, dan kuis dunia kerja secara eksplisit.'
            : 'Muat atau hapus contoh sesi Tutor Xiao Bao, Speaking Coach, dan Flashcard dunia kerja.'}
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2 shrink-0">
        <Button size="sm" variant="secondary" icon="dataset" onClick={handleLoad}>
          Isi Data Demo
        </Button>
        {hasPackage && (
          <Button size="sm" variant="ghost" icon="delete_sweep" onClick={handleClear}>
            Hapus Data Demo
          </Button>
        )}
      </div>
    </Card>
  );
};
