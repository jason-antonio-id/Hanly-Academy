import React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AnnouncementEntity,
  AttemptEntity,
  ClassEntity,
  FileAttachment,
  FlashcardCountsByType,
  QuizEntity,
  computeScheduledSessionCount,
  getAttemptVisibility,
} from '../../store/db';
import { AnimatedCounter } from '../../lib/motion';
import { formatPostedAt } from '../../lib/date';
import { Badge, Button, Card, Section } from '../ui';

interface SiswaDashboardSidebarProps {
  dueFlashcardsCount: number;
  totalFlashcardsCount: number;
  flashcardCounts?: FlashcardCountsByType | null;
  enrolledClasses: ClassEntity[];
  latestEvaluatedAttempt: AttemptEntity | null;
  latestQuiz: QuizEntity | null;
  recentAnnouncements: AnnouncementEntity[];
  onPreviewFile: (file: FileAttachment) => void;
}

export const SiswaDashboardSidebar: React.FC<SiswaDashboardSidebarProps> = ({
  dueFlashcardsCount,
  totalFlashcardsCount,
  flashcardCounts,
  enrolledClasses,
  latestEvaluatedAttempt,
  latestQuiz,
  recentAnnouncements,
  onPreviewFile,
}) => {
  const navigate = useNavigate();

  return (
    <div className="lg:col-span-5 space-y-5">
      <Card padding="md" className="space-y-3">
        <div className="flex items-center justify-between gap-3">
          <div className="space-y-1 min-w-0">
            <div className="flex items-center gap-2">
              <span className="material-symbols-outlined text-primary text-[20px]">style</span>
              <h3 className="text-base font-semibold text-ink">Flashcard Mandarin</h3>
            </div>
            <p className="text-xs text-ink-muted">
              {dueFlashcardsCount > 0
                ? `${dueFlashcardsCount} kartu jatuh tempo (${totalFlashcardsCount} total).`
                : `${totalFlashcardsCount} kartu tersimpan.`}
            </p>
          </div>
          <Button
            size="sm"
            variant={dueFlashcardsCount > 0 ? 'primary' : 'secondary'}
            icon="arrow_forward"
            onClick={() => navigate('/siswa/flashcard')}
          >
            {dueFlashcardsCount > 0 ? `Ulang (${dueFlashcardsCount})` : 'Buka Dek'}
          </Button>
        </div>
        {flashcardCounts && (
          <div className="grid grid-cols-3 gap-2 pt-2 border-t border-line text-center text-xs">
            <div className="px-2 py-1.5 rounded-lg bg-canvas border border-line">
              <span className="text-ink-muted block">Kosakata</span>
              <span className="font-semibold text-ink tabular-nums">{flashcardCounts.kosakata.due} due</span>
            </div>
            <div className="px-2 py-1.5 rounded-lg bg-canvas border border-line">
              <span className="text-ink-muted block">Kalimat</span>
              <span className="font-semibold text-ink tabular-nums">{flashcardCounts.kalimat.due} due</span>
            </div>
            <div className="px-2 py-1.5 rounded-lg bg-canvas border border-line">
              <span className="text-ink-muted block">Soal</span>
              <span className="font-semibold text-ink tabular-nums">{flashcardCounts.soal.due} due</span>
            </div>
          </div>
        )}
      </Card>

      <Section
        title="Progress Kelas"
        action={<span className="text-xs text-ink-muted">{enrolledClasses.length} Kelas</span>}
      >
        <div className="space-y-2.5">
          {enrolledClasses.map((cls) => {
            const effTotal =
              !cls.progress?.customTotal && cls.recurrence?.startDate && cls.recurrence?.until
                ? Math.max(
                    1,
                    computeScheduledSessionCount(
                      cls.recurrence.days || [],
                      cls.recurrence.startDate,
                      cls.recurrence.until,
                      cls.recurrence.excludedDates,
                      cls.recurrence.excludedWeekdays
                    ) || cls.progress?.total || 1
                  )
                : Math.max(1, cls.progress?.total || 1);
            const percent = Math.min(100, Math.round(((cls.progress?.done || 0) / effTotal) * 100) || 0);
            return (
              <Card key={cls.id} padding="md" className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <span className="text-xs font-medium text-primary">{cls.code}</span>
                    <h4 className="text-sm font-semibold text-ink truncate">{cls.name}</h4>
                  </div>
                  <span className="text-sm font-semibold text-ink tabular-nums shrink-0">{percent}%</span>
                </div>

                <div className="w-full bg-surface-muted rounded-full h-1.5 overflow-hidden">
                  <div
                    className="bg-primary h-1.5 rounded-full transition-all duration-300"
                    style={{ width: `${percent}%` }}
                  />
                </div>

                <div className="flex items-center justify-between text-xs text-ink-muted">
                  <span>
                    {cls.progress.done} / {effTotal} Pertemuan
                  </span>
                  <span>{cls.studentIds.length} Siswa</span>
                </div>
              </Card>
            );
          })}
        </div>
      </Section>

      <Section title="Hasil Evaluasi Terbaru">
        {latestEvaluatedAttempt && latestQuiz ? (() => {
          const latestVis = getAttemptVisibility(latestEvaluatedAttempt, latestQuiz);
          return (
            <Card tone="soft" padding="md" className="space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <span className="text-xs font-medium text-primary">
                    {latestQuiz.hskLevel} · Kuis Resmi
                  </span>
                  <h4 className="text-sm font-semibold text-ink mt-0.5 truncate">{latestQuiz.title}</h4>
                  <p className="text-xs text-ink-muted mt-0.5">
                    Diserahkan {latestEvaluatedAttempt.submittedAt || 'Hari Ini'}
                  </p>
                </div>

                {latestVis.canSeeScore ? (
                  <div className="text-right shrink-0">
                    <div className="text-[22px] font-semibold text-primary tabular-nums leading-none">
                      <AnimatedCounter value={latestEvaluatedAttempt.score} />
                    </div>
                    <div className="text-xs text-ink-muted tabular-nums mt-1">
                      {latestEvaluatedAttempt.percentage}%
                    </div>
                  </div>
                ) : (
                  <Badge tone="warning">Menunggu penilaian</Badge>
                )}
              </div>

              <div className="pt-2.5 border-t border-primary-border flex items-center justify-between text-xs">
                <span className="text-primary font-medium flex items-center gap-1">
                  <span className="material-symbols-outlined text-[16px]">
                    {latestVis.canSeeScore ? 'verified' : 'schedule'}
                  </span>
                  {latestVis.canSeeScore ? 'Sudah Dinilai' : 'Menunggu penilaian guru'}
                </span>
                <Link
                  to={`/siswa/latihan?attemptId=${encodeURIComponent(latestEvaluatedAttempt.id)}`}
                  className="font-medium text-primary hover:underline"
                >
                  {latestVis.canSeeReview ? 'Tinjauan Soal' : 'Lihat Status'} &rarr;
                </Link>
              </div>
            </Card>
          );
        })() : (
          <Card padding="md" className="text-center text-sm text-ink-muted">
            Belum ada riwayat kuis yang diselesaikan.
          </Card>
        )}
      </Section>

      <Section title="Pengumuman Guru">
        {recentAnnouncements.length === 0 ? (
          <Card padding="md" className="text-center text-sm text-ink-muted">
            Tidak ada pengumuman terbaru.
          </Card>
        ) : (
          <div className="space-y-2.5">
            {recentAnnouncements.map((ann) => (
              <Card key={ann.id} padding="md" className="space-y-2">
                <div className="flex items-center justify-between gap-2 text-xs text-ink-muted">
                  <Badge tone="primary">{ann.category}</Badge>
                  <span>{formatPostedAt(ann.createdAt)}</span>
                </div>
                <h4 className="text-sm font-semibold text-ink">{ann.title}</h4>
                <p className="text-xs text-ink-muted line-clamp-2 leading-relaxed">{ann.body}</p>

                {ann.attachments && ann.attachments.length > 0 && (
                  <div className="pt-2 flex flex-wrap gap-1.5 border-t border-line">
                    {ann.attachments.map((file) => (
                      <Button
                        key={file.id}
                        size="sm"
                        variant="secondary"
                        icon="picture_as_pdf"
                        onClick={() => onPreviewFile(file)}
                      >
                        <span className="truncate max-w-[160px]">{file.name}</span>
                      </Button>
                    ))}
                  </div>
                )}
              </Card>
            ))}
          </div>
        )}
      </Section>
    </div>
  );
};
