import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AccessibilityPrefs,
  FontScale,
  getAccessibilityPrefs,
  resetOnboardingSeen,
  saveAccessibilityPrefs,
} from '../../utils/prefs';
import { showToast } from '../../utils/toast';
import { Button, Card, Switch } from '../ui';

interface AccessibilitySettingsCardProps {
  role: 'siswa' | 'guru';
  userKey: string;
}

export const AccessibilitySettingsCard: React.FC<AccessibilitySettingsCardProps> = ({
  role,
  userKey,
}) => {
  const navigate = useNavigate();
  const [prefs, setPrefs] = useState<AccessibilityPrefs>(() => getAccessibilityPrefs(userKey));

  const updatePrefs = (patch: Partial<AccessibilityPrefs>) => {
    const next = saveAccessibilityPrefs(userKey, { ...prefs, ...patch });
    setPrefs(next);
    showToast('Preferensi aksesibilitas diterapkan.');
  };

  const handleReplayOnboarding = () => {
    resetOnboardingSeen(role, userKey);
    window.dispatchEvent(new CustomEvent('hanly:replay-onboarding'));
  };

  const sizeOptions: { id: FontScale; label: string; desc: string }[] = [
    { id: 'small', label: 'Kecil', desc: 'Teks lebih ringkas' },
    { id: 'normal', label: 'Normal', desc: 'Ukuran bawaan nyaman' },
    { id: 'large', label: 'Besar', desc: 'Teks lebih mudah dibaca' },
  ];

  return (
    <Card padding="lg" className="space-y-5">
      <div className="pb-3 border-b border-line space-y-0.5">
        <h2 className="text-base font-semibold text-ink flex items-center gap-2">
          <span className="material-symbols-outlined text-primary text-[20px]">accessibility_new</span>
          <span>Aksesibilitas &amp; Panduan</span>
        </h2>
        <p className="text-xs text-ink-muted">
          Sesuaikan ukuran teks dan animasi antarmuka agar nyaman digunakan.
        </p>
      </div>

      <div className="space-y-2">
        <p className="text-sm font-medium text-ink">Ukuran Teks Antarmuka</p>
        <div className="grid grid-cols-3 gap-2.5">
          {sizeOptions.map((opt) => {
            const active = prefs.fontSize === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => updatePrefs({ fontSize: opt.id })}
                className={`min-h-[56px] p-3 rounded-xl border text-left transition-colors cursor-pointer tap-press ${
                  active
                    ? 'bg-primary-soft border-primary text-primary-dark'
                    : 'bg-canvas border-line text-ink hover:border-line-strong'
                }`}
              >
                <span className="block text-sm font-semibold">{opt.label}</span>
                <span className="block text-xs text-ink-muted mt-0.5">{opt.desc}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="border-t border-b border-line">
        <Switch
          checked={prefs.reduceMotion}
          onChange={(v) => updatePrefs({ reduceMotion: v })}
          label="Kurangi gerakan"
          description="Menonaktifkan animasi transisi dan mempercepat efek pergantian halaman."
        />
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
        <div>
          <p className="text-sm font-medium text-ink">Panduan &amp; Bantuan Aplikasi</p>
          <p className="text-xs text-ink-muted">
            Putar ulang pengenalan singkat fitur utama atau buka pusat bantuan.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Button variant="secondary" icon="replay" onClick={handleReplayOnboarding}>
            Putar ulang panduan
          </Button>
          <Button variant="ghost" icon="help" onClick={() => navigate('/bantuan')}>
            Pusat Bantuan
          </Button>
        </div>
      </div>
    </Card>
  );
};
