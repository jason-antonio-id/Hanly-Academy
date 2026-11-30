import React, { useState } from 'react';
import { Button, Sheet, FormField, Select, Textarea } from '../ui';
import type { AiReportEntity } from '../../store/types';
import { StudentCareActions } from '../../config/contact';

export const GUIDING_PRINCIPLE_TEXT =
  'AI membuat draf, guru meninjau dan menyetujui, barulah konten sampai ke siswa. AI tidak pernah menggantikan guru.';

interface AiBadgeProps {
  label?: string;
  variant?: 'approved' | 'draft' | 'subtle';
  onClick?: () => void;
  className?: string;
}

export const AiBadge: React.FC<AiBadgeProps> = ({
  label = 'Dibantu AI, dicek guru',
  variant = 'subtle',
  onClick,
  className = '',
}) => {
  const tone =
    variant === 'approved'
      ? 'bg-success-soft text-success border-success-border'
      : variant === 'draft'
      ? 'bg-warning-soft text-warning border-warning-border'
      : 'bg-surface-muted text-ink-muted border-line';

  const baseClass = `inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-medium ${tone} ${
    onClick ? 'hover:border-primary hover:text-primary cursor-pointer transition-colors' : ''
  } ${className}`;

  if (onClick) {
    return (
      <button type="button" onClick={onClick} className={baseClass}>
        <span className="material-symbols-outlined text-[14px]">verified_user</span>
        <span>{label}</span>
      </button>
    );
  }

  return (
    <span className={baseClass}>
      <span className="material-symbols-outlined text-[14px]">verified_user</span>
      <span>{label}</span>
    </span>
  );
};

interface AiTransparencySheetProps {
  isOpen: boolean;
  onClose: () => void;
  viewerRole?: 'guru' | 'siswa';
  targetContext?: {
    targetType: AiReportEntity['targetType'];
    targetId: string;
    targetTitle: string;
    runId?: string;
  };
  onSubmitReport?: (input: {
    targetType: AiReportEntity['targetType'];
    targetId: string;
    targetTitle: string;
    runId?: string;
    reason: AiReportEntity['reason'];
    notes: string;
  }) => void;
}

export const AiTransparencySheet: React.FC<AiTransparencySheetProps> = ({
  isOpen,
  onClose,
  viewerRole = 'guru',
  targetContext,
  onSubmitReport,
}) => {
  const [showReportForm, setShowReportForm] = useState(false);
  const [reason, setReason] = useState<AiReportEntity['reason']>('inaccurate_mandarin');
  const [notes, setNotes] = useState('');
  const [submitted, setSubmitted] = useState(false);

  const handleClose = () => {
    setShowReportForm(false);
    setSubmitted(false);
    setNotes('');
    onClose();
  };

  const handleSendReport = (e: React.FormEvent) => {
    e.preventDefault();
    if (!onSubmitReport || !notes.trim()) return;
    onSubmitReport({
      targetType: targetContext?.targetType || 'lesson',
      targetId: targetContext?.targetId || 'general',
      targetTitle: targetContext?.targetTitle || 'Hasil Asisten AI',
      runId: targetContext?.runId,
      reason,
      notes: notes.trim(),
    });
    setSubmitted(true);
    setShowReportForm(false);
    setNotes('');
  };

  return (
    <Sheet
      isOpen={isOpen}
      onClose={handleClose}
      title="Bagaimana AI dipakai di sini"
      subtitle="Transparansi dan kendali penuh di tangan pengajar"
      maxWidth="max-w-lg"
    >
      <div className="space-y-4">
        <div className="p-3.5 rounded-xl bg-primary-soft border border-primary-border flex items-start gap-3">
          <span className="material-symbols-outlined text-[20px] text-primary shrink-0 mt-0.5">
            shield_person
          </span>
          <p className="text-sm font-medium text-ink leading-relaxed">
            {GUIDING_PRINCIPLE_TEXT}
          </p>
        </div>

        <div className="space-y-2.5 text-sm text-ink-muted leading-relaxed">
          <div className="p-3.5 rounded-xl bg-canvas border border-line space-y-1.5">
            <p className="font-semibold text-ink text-sm">1. Tinjauan & Persetujuan Wajib Guru</p>
            <p className="text-xs text-ink-muted leading-relaxed">
              Setiap draf rencana pelajaran maupun butir soal yang disusun AI berstatus draf awal.
              {viewerRole === 'guru'
                ? ' Anda dapat menyunting langsung Hanzi, pinyin nada diakritik, durasi, serta pembahasan sebelum menyetujui konten.'
                : ' Guru telah memeriksa keakuratan Hanzi, pinyin nada, dan kesesuaian tingkat HSK sebelum materi ini dibagikan kepada Anda.'}
            </p>
          </div>

          <div className="p-3.5 rounded-xl bg-canvas border border-line space-y-2">
            <p className="font-semibold text-ink text-sm">2. Perlindungan Privasi Data Siswa</p>
            <p className="text-xs text-ink-muted leading-relaxed">
              Data siswa hanya dikirim jika kelas mengaktifkan fitur AI siswa dan siswa menyetujui pemberitahuan privasi. Identitas selalu memakai ID samaran (tanpa nama, email, atau NIM), dan rekaman audio opsional otomatis terhapus setelah 30 hari. Anda dapat menghapus data AI kapan saja melalui Pengaturan Akun atau meminta penghapusan data melalui Student Care:
            </p>
            <StudentCareActions compact />
          </div>

          <div className="p-3.5 rounded-xl bg-canvas border border-line space-y-1.5">
            <p className="font-semibold text-ink text-sm">3. Audit & Pelaporan Akurasi</p>
            <p className="text-xs text-ink-muted leading-relaxed">
              Jika ditemukan kesalahan nada pinyin, arti kata, atau soal ambigu, guru dapat melaporkannya agar terekam dalam log pengawasan mutu akademik.
            </p>
          </div>
        </div>

        {submitted && (
          <div className="p-3 rounded-xl bg-success-soft border border-success-border text-success text-xs font-medium flex items-center gap-2">
            <span className="material-symbols-outlined text-[18px]">check_circle</span>
            <span>Laporan hasil AI tersimpan pada log Riwayat dan Transparansi.</span>
          </div>
        )}

        {viewerRole === 'guru' && onSubmitReport && (
          <div className="pt-2 border-t border-line">
            {!showReportForm ? (
              <Button
                variant="secondary"
                size="sm"
                icon="flag"
                onClick={() => {
                  setSubmitted(false);
                  setShowReportForm(true);
                }}
              >
                Laporkan hasil AI yang salah
              </Button>
            ) : (
              <form onSubmit={handleSendReport} className="space-y-3 bg-canvas p-3.5 rounded-xl border border-line">
                <p className="text-sm font-semibold text-ink">Laporkan Hasil AI</p>
                <FormField label="Jenis temuan">
                  <Select
                    value={reason}
                    onChange={(e) => setReason(e.target.value as AiReportEntity['reason'])}
                  >
                    <option value="inaccurate_mandarin">Hanzi atau tata bahasa Mandarin kurang tepat</option>
                    <option value="wrong_pinyin">Pinyin atau tanda nada salah</option>
                    <option value="off_level">Terlalu mudah / terlalu sulit dari tingkat HSK</option>
                    <option value="ambiguous">Soal memiliki lebih dari satu jawaban benar / ambigu</option>
                    <option value="other">Kendala kualitas lainnya</option>
                  </Select>
                </FormField>
                <FormField label="Catatan detail" required>
                  <Textarea
                    rows={3}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Jelaskan bagian mana yang keliru dan perbaikannya..."
                    required
                  />
                </FormField>
                <div className="flex items-center justify-end gap-2">
                  <Button type="button" variant="ghost" size="sm" onClick={() => setShowReportForm(false)}>
                    Batal
                  </Button>
                  <Button type="submit" size="sm" icon="send">
                    Kirim Laporan
                  </Button>
                </div>
              </form>
            )}
          </div>
        )}
      </div>
    </Sheet>
  );
};
