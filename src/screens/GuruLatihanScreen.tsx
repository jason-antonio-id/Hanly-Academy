import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useDb, dbActions, getQuizUnapprovedAiQuestions, QuizEntity } from '../store/db';
import { ConfirmModal } from '../components/ConfirmModal';
import { showToast } from '../utils/toast';
import { Badge, Button, Card, EmptyState, PageHeader } from '../components/ui';
import { AiBadge } from '../components/ai/AiTransparencySheet';

export const GuruLatihanScreen: React.FC = () => {
  const { db } = useDb();
  const quizzes = db.quizzes;
  const attempts = db.attempts;
  const classes = db.classes;
  const navigate = useNavigate();

  const [quizToDelete, setQuizToDelete] = useState<QuizEntity | null>(null);

  const getTargetClassNames = (classIds: string[]) => {
    return classes
      .filter((c) => classIds.includes(c.id))
      .map((c) => c.code)
      .join(', ');
  };

  const handleDuplicateQuiz = (quiz: QuizEntity) => {
    dbActions.saveQuiz({
      ...quiz,
      id: undefined,
      title: `${quiz.title} (Salinan)`,
      status: 'draft',
    });
    showToast(`Kuis "${quiz.title}" berhasil diduplikasi sebagai draf`);
  };

  const handleToggleStatus = (quiz: QuizEntity) => {
    const nextStatus = quiz.status === 'published' ? 'draft' : 'published';
    try {
      dbActions.saveQuiz({
        ...quiz,
        status: nextStatus,
      });
      showToast(`Status kuis diubah menjadi ${nextStatus === 'published' ? 'Terbit' : 'Draf'}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal mengubah status kuis.');
    }
  };

  const handleDeleteConfirm = () => {
    if (quizToDelete) {
      dbActions.deleteQuiz(quizToDelete.id);
      showToast(`Paket kuis "${quizToDelete.title}" telah dihapus.`);
      setQuizToDelete(null);
    }
  };

  return (
    <div className="space-y-4 sm:space-y-6 pb-8 sm:pb-10">
      <PageHeader
        title="Paket Kuis & Bank Soal"
        subtitle={`Total ${quizzes.length} paket kuis · ${quizzes.reduce((acc, q) => acc + (q.questions?.length || 0), 0)} butir soal siap dikerjakan siswa.`}
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" icon="live_tv" onClick={() => navigate('/guru/live')}>
              Kuis Live
            </Button>
            <Button icon="add" onClick={() => navigate('/guru/latihan/baru')}>
              Buat Kuis Baru
            </Button>
          </div>
        }
      />

      {quizzes.length === 0 ? (
        <EmptyState
          icon="quiz"
          title="Belum ada paket kuis"
          description="Buat paket kuis HSK dengan pilihan ganda, susun kalimat, pinyin, atau menyimak."
          action={{ label: 'Buat Kuis Baru', onClick: () => navigate('/guru/latihan/baru') }}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-5">
          {quizzes.map((qz) => {
            const quizAttempts = attempts.filter((a) => a.quizId === qz.id);
            const finishedAttempts = quizAttempts.filter(
              (a) => a.status === 'dinilai' || a.status === 'dikirim'
            );
            const avgScore =
              finishedAttempts.length > 0
                ? Math.round(
                    finishedAttempts.reduce((acc, a) => acc + a.percentage, 0) / finishedAttempts.length
                  )
                : 0;

            const targetClasses = getTargetClassNames(qz.classIds);
            const unapprovedAiCount = getQuizUnapprovedAiQuestions(qz.questions || []).length;

            return (
              <Card key={qz.id} padding="md" className="space-y-4 flex flex-col justify-between">
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone="primary">{qz.hskLevel}</Badge>
                      <span className="text-xs font-medium text-ink-muted">
                        Kelas: {targetClasses || 'Semua Kelas'}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {qz.aiAssisted && (
                        <AiBadge
                          label={unapprovedAiCount > 0 ? `${unapprovedAiCount} Soal AI Draf` : 'Dibantu AI, dicek guru'}
                          variant={unapprovedAiCount > 0 ? 'draft' : 'approved'}
                          onClick={() => navigate('/guru/ai/riwayat')}
                        />
                      )}
                      <Badge tone={qz.status === 'published' ? 'success' : 'warning'}>
                        {qz.status === 'published' ? 'Terbit' : 'Draf'}
                      </Badge>
                    </div>
                  </div>

                  <h3 className="font-semibold text-base text-ink">{qz.title}</h3>
                  <p className="text-xs text-ink-muted leading-relaxed line-clamp-2">{qz.description}</p>

                  <div className="grid grid-cols-3 gap-2 p-3 bg-canvas rounded-xl border border-line text-center text-xs">
                    <div>
                      <p className="text-xs text-ink-muted font-medium">Butir Soal</p>
                      <p className="font-semibold text-ink mt-0.5 tabular-nums">{qz.questions?.length || 0}</p>
                    </div>
                    <div>
                      <p className="text-xs text-ink-muted font-medium">Batas Waktu</p>
                      <p className="font-semibold text-ink mt-0.5 tabular-nums">
                        {qz.timeLimitMinutes ? `${qz.timeLimitMinutes}m` : 'Bebas'}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-ink-muted font-medium">Rata-rata</p>
                      <p className="font-semibold text-primary mt-0.5 tabular-nums">
                        {avgScore > 0 ? `${avgScore}%` : '-'}
                      </p>
                    </div>
                  </div>
                </div>

                <div className="space-y-2 pt-2 border-t border-line">
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      variant="secondary"
                      icon="edit"
                      className="flex-1 min-w-[110px]"
                      onClick={() => navigate(`/guru/latihan/${qz.id}`)}
                    >
                      Edit Kuis
                    </Button>
                    <Button
                      variant="soft"
                      icon="live_tv"
                      onClick={() =>
                        navigate(`/guru/live?quizId=${encodeURIComponent(qz.id)}&classId=${encodeURIComponent(qz.classIds[0] || '')}`)
                      }
                    >
                      Mulai Kuis Live
                    </Button>
                    <Button
                      variant="soft"
                      icon="visibility"
                      onClick={() => navigate(`/siswa/ujian/${qz.id}?preview=true`)}
                    >
                      Pratinjau
                    </Button>
                  </div>

                  <div className="flex items-center justify-between text-xs pt-1 text-ink-muted">
                    <div className="flex items-center gap-1">
                      <Button size="sm" variant="ghost" onClick={() => handleDuplicateQuiz(qz)}>
                        Duplikat
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => handleToggleStatus(qz)}>
                        {qz.status === 'published' ? 'Tarik' : 'Terbitkan'}
                      </Button>
                    </div>

                    <Button
                      size="sm"
                      variant="ghost"
                      className="text-danger hover:bg-danger-soft"
                      onClick={() => setQuizToDelete(qz)}
                    >
                      Hapus
                    </Button>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <ConfirmModal
        isOpen={!!quizToDelete}
        title="Hapus Paket Kuis?"
        message={`Apakah Anda yakin ingin menghapus kuis "${quizToDelete?.title}"? Seluruh butir soal dan riwayat nilai terkait kuis ini akan dihapus.`}
        confirmLabel="Hapus Kuis"
        variant="danger"
        onConfirm={handleDeleteConfirm}
        onCancel={() => setQuizToDelete(null)}
      />
    </div>
  );
};
