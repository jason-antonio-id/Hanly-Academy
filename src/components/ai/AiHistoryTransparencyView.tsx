import React, { useMemo, useState } from 'react';
import { Badge, Button, Card, Chip, EmptyState, Sheet } from '../ui';
import type { AiOversightStats } from '../../store/aiStore';
import type {
  AiConsentAuditEvent,
  AiReportEntity,
  AiRunEntity,
  ClassAiConsent,
  ClassEntity,
  TutorShareEntity,
} from '../../store/types';
import { GUIDING_PRINCIPLE_TEXT } from './AiTransparencySheet';

interface AiHistoryTransparencyViewProps {
  runs: AiRunEntity[];
  reports: AiReportEntity[];
  stats: AiOversightStats;
  classes?: ClassEntity[];
  classConsents?: ClassAiConsent[];
  consentAudit?: AiConsentAuditEvent[];
  tutorTopics?: string[];
  tutorShares?: TutorShareEntity[];
  onResolveReport: (reportId: string) => void;
  onOpenTransparency: (ctx?: {
    targetType: AiReportEntity['targetType'];
    targetId: string;
    targetTitle: string;
    runId?: string;
  }) => void;
}

const FEATURE_LABELS: Record<AiRunEntity['feature'], string> = {
  lesson_generate: 'Rancang Pelajaran',
  lesson_refine: 'Perbarui Bagian',
  question_generate: 'Buat Paket Soal',
  question_review: 'Telaah Kualitas Soal',
  speech_analyze: 'AI Speaking Coach',
  tutor_chat: 'Asisten / Tutor AI',
  vision_analyze: 'Foto Kata (AI)',
};

const REASON_LABELS: Record<AiReportEntity['reason'], string> = {
  inaccurate_mandarin: 'Hanzi / Tata Bahasa Kurang Tepat',
  wrong_pinyin: 'Pinyin / Tanda Nada Salah',
  off_level: 'Tingkat Kesulitan Tidak Sesuai HSK',
  ambiguous: 'Soal Ambigu / Kunci Ganda',
  other: 'Temuan Lainnya',
};

export const AiHistoryTransparencyView: React.FC<AiHistoryTransparencyViewProps> = ({
  runs,
  reports,
  stats,
  classes = [],
  classConsents = [],
  consentAudit = [],
  tutorTopics = [],
  tutorShares = [],
  onResolveReport,
  onOpenTransparency,
}) => {
  const [featureFilter, setFeatureFilter] = useState<'all' | 'lesson_generate' | 'question_generate' | 'siswa'>('all');
  const [selectedRun, setSelectedRun] = useState<AiRunEntity | null>(null);

  const studentRunCounts = useMemo(() => {
    const studentRuns = runs.filter((r) => r.scope === 'siswa' && r.status === 'success');
    const revocations = consentAudit.filter(
      (ev) => ev.action === 'class_revoked' || ev.action === 'student_revoked'
    ).length;
    const deletions = consentAudit.filter((ev) => ev.action === 'student_deleted_data').length;
    return {
      total: studentRuns.length,
      speaking: studentRuns.filter((r) => r.feature === 'speech_analyze').length,
      tutor: studentRuns.filter((r) => r.feature === 'tutor_chat').length,
      vision: studentRuns.filter((r) => r.feature === 'vision_analyze').length,
      revocations,
      deletions,
    };
  }, [runs, consentAudit]);

  const filteredRuns = runs.filter((r) => {
    if (featureFilter === 'all') return true;
    if (featureFilter === 'siswa') return r.scope === 'siswa';
    return r.feature === featureFilter;
  });

  return (
    <div className="space-y-4 pb-16 lg:pb-6">
      <Card padding="md" className="bg-primary-soft border-primary-border flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0 flex-1">
          <span className="material-symbols-outlined text-[20px] text-primary shrink-0 mt-0.5">shield_person</span>
          <div className="space-y-0.5">
            <p className="text-sm font-semibold text-ink">Prinsip Tata Kelola AI Hanly Academy</p>
            <p className="text-xs text-ink-muted leading-relaxed">{GUIDING_PRINCIPLE_TEXT}</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Button size="sm" variant="secondary" icon="info" onClick={() => onOpenTransparency()}>
            Bagaimana AI dipakai
          </Button>
          <Button
            size="sm"
            variant="ghost"
            icon="flag"
            onClick={() =>
              onOpenTransparency({
                targetType: 'lesson',
                targetId: 'audit-general',
                targetTitle: 'Laporan Kualitas Output AI',
              })
            }
          >
            Laporkan hasil AI
          </Button>
        </div>
      </Card>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Card padding="sm" className="space-y-1">
          <p className="text-xs text-ink-muted">Total Draf &amp; Butir AI</p>
          <p className="text-xl font-semibold text-ink tabular-nums">{stats.totalGeneratedItems}</p>
          <p className="text-xs text-ink-subtle">Disetujui: {stats.approvedItems} · Pending: {stats.pendingItems}</p>
        </Card>
        <Card padding="sm" className="space-y-1">
          <p className="text-xs text-ink-muted">Penyuntingan Guru</p>
          <p className="text-xl font-semibold text-ink tabular-nums">{stats.avgEditRatioPercent}%</p>
          <p className="text-xs text-ink-subtle">
            Median tinjau: {stats.medianApprovalMinutes !== null ? `${stats.medianApprovalMinutes} mnt` : '-'}
          </p>
        </Card>
        <Card padding="sm" className="space-y-1">
          <p className="text-xs text-ink-muted">Pemakaian AI Siswa (Anonim)</p>
          <p className="text-xl font-semibold text-ink tabular-nums">{studentRunCounts.total}</p>
          <p className="text-xs text-ink-subtle">
            Speaking {studentRunCounts.speaking} · Tutor {studentRunCounts.tutor} · Foto {studentRunCounts.vision}
          </p>
        </Card>
        <Card padding="sm" className="space-y-1">
          <p className="text-xs text-ink-muted">Izin, Pencabutan &amp; Hapus</p>
          <p className="text-xl font-semibold text-ink tabular-nums">
            {classConsents.filter((c) => c.enabled).length} / {Math.max(classes.length, classConsents.length)} Kelas
          </p>
          <p className="text-xs text-ink-subtle">
            Cabut: {studentRunCounts.revocations} · Hapus data siswa: {studentRunCounts.deletions}
          </p>
        </Card>
      </div>

      {classes.length > 0 && (
        <Card padding="md" className="space-y-2.5">
          <h3 className="text-sm font-semibold text-ink">Ringkasan Status Izin AI per Kelas</h3>
          <div className="divide-y divide-line border border-line rounded-xl overflow-hidden bg-surface">
            {classes.map((cls) => {
              const c = classConsents.find((x) => x.classId === cls.id);
              const enabled = Boolean(c?.enabled);
              return (
                <div key={cls.id} className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div>
                    <span className="font-semibold text-ink">{cls.code}</span>
                    <span className="text-ink-muted ml-2">{cls.name}</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-ink-subtle">
                      {enabled ? 'Speaking Coach, Tutor Xiao Bao & Foto Kata' : 'Tidak ada fitur AI siswa aktif'}
                    </span>
                    <Badge tone={enabled ? 'success' : 'neutral'}>
                      {enabled ? 'Izin Aktif' : 'Nonaktif'}
                    </Badge>
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
      )}

      {tutorTopics.length > 0 && (
        <Card padding="md" className="space-y-2">
          <h3 className="text-sm font-semibold text-ink">Klaster Topik Pertanyaan Tutor Xiao Bao (Anonim)</h3>
          <p className="text-xs text-ink-muted">
            Ringkasan topik yang sering ditanyakan siswa tanpa menampilkan identitas maupun isi obrolan pribadi.
          </p>
          <div className="flex flex-wrap gap-2 pt-1">
            {tutorTopics.map((topic, i) => (
              <Badge key={i} tone="neutral">{topic}</Badge>
            ))}
          </div>
        </Card>
      )}

      {tutorShares.length > 0 && (
        <Card padding="md" className="space-y-2.5">
          <h3 className="text-sm font-semibold text-ink">Pertanyaan Tutor yang Dibagikan Siswa ke Laoshi ({tutorShares.length})</h3>
          <div className="space-y-2">
            {tutorShares.slice(0, 8).map((sh) => (
              <div key={sh.id} className="p-3 rounded-xl bg-canvas border border-line text-xs space-y-1">
                <p className="font-semibold text-ink">Pertanyaan: {sh.question}</p>
                <p className="text-ink-muted">{sh.aiSummary}</p>
              </div>
            ))}
          </div>
        </Card>
      )}

      {consentAudit.length > 0 && (
        <Card padding="md" className="space-y-2.5">
          <h3 className="text-sm font-semibold text-ink">Log Persetujuan, Pencabutan &amp; Penghapusan Data ({consentAudit.length})</h3>
          <div className="divide-y divide-line border border-line rounded-xl overflow-hidden bg-surface">
            {consentAudit.slice(0, 12).map((ev) => (
              <div key={ev.id} className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="min-w-0">
                  <span className="font-medium text-ink">{ev.details}</span>
                  <span className="text-ink-subtle ml-2">({ev.actorLabel})</span>
                </div>
                <span className="text-ink-subtle tabular-nums">{ev.createdAt}</span>
              </div>
            ))}
          </div>
        </Card>
      )}

      <Card padding="md" className="space-y-3">
        <h3 className="text-base font-semibold text-ink">Antrean Laporan Akurasi AI ({reports.length})</h3>
        {reports.length === 0 ? (
          <p className="text-xs text-ink-subtle py-2">Belum ada laporan masalah AI.</p>
        ) : (
          <div className="space-y-2.5">
            {reports.map((rep) => (
              <div key={rep.id} className="p-3 rounded-xl bg-canvas border border-line flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1 min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone={rep.status === 'open' ? 'warning' : 'success'}>
                      {rep.status === 'open' ? 'Perlu Tindak Lanjut' : 'Selesai'}
                    </Badge>
                    <Badge tone="neutral">{REASON_LABELS[rep.reason]}</Badge>
                    <span className="text-xs text-ink-subtle">{rep.createdAt}</span>
                  </div>
                  <p className="text-sm font-medium text-ink">{rep.targetTitle}</p>
                  <p className="text-xs text-ink-muted leading-relaxed">{rep.notes}</p>
                </div>
                {rep.status === 'open' && (
                  <Button size="sm" variant="secondary" icon="check" onClick={() => onResolveReport(rep.id)}>
                    Tandai Selesai
                  </Button>
                )}
              </div>
            ))}
          </div>
        )}
      </Card>

      <Card padding="md" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-base font-semibold text-ink">Riwayat Permintaan AI ({filteredRuns.length})</h3>
          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { id: 'all', label: 'Semua' },
              { id: 'lesson_generate', label: 'Pelajaran' },
              { id: 'question_generate', label: 'Soal' },
              { id: 'siswa', label: 'AI Siswa' },
            ].map((f) => (
              <Chip key={f.id} selected={featureFilter === f.id} onClick={() => setFeatureFilter(f.id as typeof featureFilter)}>
                {f.label}
              </Chip>
            ))}
          </div>
        </div>

        {filteredRuns.length === 0 ? (
          <EmptyState icon="history" title="Belum Ada Riwayat AI" description="Jejak pemakaian AI tercatat di sini dengan identitas siswa disamarkan." />
        ) : (
          <div className="divide-y divide-line border border-line rounded-xl overflow-hidden bg-surface">
            {filteredRuns.slice(0, 40).map((run) => (
              <button
                key={run.id}
                type="button"
                onClick={() => setSelectedRun(run)}
                className="w-full text-left px-3.5 py-3 hover:bg-canvas transition-colors flex flex-wrap items-center justify-between gap-2 cursor-pointer"
              >
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-medium text-ink truncate">{run.inputSummary}</span>
                    <Badge tone={run.status === 'error' ? 'danger' : run.status === 'cached' ? 'neutral' : 'success'}>
                      {run.status === 'cached' ? 'Cache' : run.status === 'error' ? 'Gagal' : 'Sukses'}
                    </Badge>
                  </div>
                  <p className="text-xs text-ink-muted">
                    {FEATURE_LABELS[run.feature]} · Mode {run.mode} · {run.createdAt}
                  </p>
                </div>
                <span className="text-xs text-ink-subtle tabular-nums shrink-0">{run.durationMs} ms</span>
              </button>
            ))}
          </div>
        )}
      </Card>

      <Sheet isOpen={Boolean(selectedRun)} onClose={() => setSelectedRun(null)} title="Detail Eksekusi AI" subtitle={selectedRun ? FEATURE_LABELS[selectedRun.feature] : ''}>
        {selectedRun && (
          <div className="space-y-2 text-xs">
            <div className="p-3 rounded-xl bg-canvas border border-line space-y-1.5">
              <p><strong className="text-ink font-medium">Ringkasan Input:</strong> {selectedRun.inputSummary}</p>
              <p><strong className="text-ink font-medium">Model:</strong> {selectedRun.model}</p>
              <p><strong className="text-ink font-medium">Mode Layanan:</strong> {selectedRun.mode}</p>
              <p><strong className="text-ink font-medium">Versi Prompt:</strong> {selectedRun.promptVersion}</p>
              {selectedRun.pseudonymId && <p><strong className="text-ink font-medium">ID Samaran:</strong> {selectedRun.pseudonymId}</p>}
              <p><strong className="text-ink font-medium">Durasi Proses:</strong> {selectedRun.durationMs} ms</p>
              <p><strong className="text-ink font-medium">Waktu:</strong> {selectedRun.createdAt}</p>
            </div>
          </div>
        )}
      </Sheet>
    </div>
  );
};
