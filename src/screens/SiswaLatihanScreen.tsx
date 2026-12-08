import React, { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useDb, getAttemptVisibility, getGradableQuestions, isVisibleTo, normalizeTargetSpec } from '../store/db';
import { useAuth } from '../context/AuthContext';
import { QuizReview } from '../components/QuizReview';
import { Badge, Button, Card, EmptyState, ListRow, PageHeader, ScrollArea, Tabs } from '../components/ui';
import { AiBadge, AiTransparencySheet } from '../components/ai/AiTransparencySheet';

export const SiswaLatihanScreen: React.FC = () => {
  const { user } = useAuth();
  const db = useDb((state) => state);
  const { quizzes, attempts, students } = db;
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const attemptIdFromQuery = searchParams.get('attemptId');

  const [activeTab, setActiveTab] = useState<'tinjauan' | 'riwayat' | 'bank'>('tinjauan');
  const [selectedAttemptId, setSelectedAttemptId] = useState<string | null>(attemptIdFromQuery);
  const [showTransparency, setShowTransparency] = useState(false);

  useEffect(() => {
    if (attemptIdFromQuery) {
      setSelectedAttemptId(attemptIdFromQuery);
      setActiveTab('tinjauan');
    }
  }, [attemptIdFromQuery]);

  const studentEmail = user?.email || '';
  const currentStudent = students.find(
    (s) => (user?.studentId && s.id === user.studentId) || s.email.toLowerCase() === studentEmail.toLowerCase()
  );
  const visibilityStudent =
    currentStudent || (user?.id ? { id: user.studentId || user.id } : null);

  const myAttempts = attempts
    .filter((a) => visibilityStudent && a.studentId === visibilityStudent.id)
    .sort((a, b) => (b.submittedAt || b.startedAt).localeCompare(a.submittedAt || a.startedAt));

  const assignedQuizzes = quizzes.filter((q) => {
    if (q.status !== 'published') return false;
    const target = q.target || normalizeTargetSpec(undefined, q.classIds, q.studentIds);
    return isVisibleTo(target, visibilityStudent, db);
  });

  const latestFinishedAttempt =
    myAttempts.find((a) => a.status === 'dinilai' || a.status === 'dikirim') || myAttempts[0];
  const activeAttempt = selectedAttemptId
    ? myAttempts.find((a) => a.id === selectedAttemptId) || latestFinishedAttempt
    : latestFinishedAttempt;

  const activeQuiz = activeAttempt ? quizzes.find((q) => q.id === activeAttempt.quizId) : null;

  return (
    <div className="space-y-4 sm:space-y-5 max-w-6xl mx-auto pb-8">
      <PageHeader
        title="Evaluasi & Bank Latihan Soal"
        subtitle="Pantau riwayat nilai, pelajari pembahasan Laoshi, dan kerjakan simulasi kuis."
      />

      <Tabs
        value={activeTab}
        onChange={setActiveTab}
        items={[
          { id: 'tinjauan', label: 'Tinjauan' },
          { id: 'riwayat', label: 'Riwayat', count: myAttempts.length },
          { id: 'bank', label: 'Bank Soal', count: assignedQuizzes.length },
        ]}
      />

      {activeTab === 'tinjauan' && (
        <>
          {activeAttempt && activeQuiz ? (
            <QuizReview
              quiz={activeQuiz}
              attempt={activeAttempt}
              student={currentStudent}
              userRole="siswa"
            />
          ) : (
            <EmptyState
              icon="quiz"
              title="Belum ada hasil kuis yang selesai"
              description="Kerjakan paket kuis dari tab Bank Soal untuk melihat pembahasan dan nilai."
              action={
                <Button icon="assignment" onClick={() => setActiveTab('bank')}>
                  Buka Bank Soal
                </Button>
              }
            />
          )}
        </>
      )}

      {activeTab === 'riwayat' && (
        <Card padding="none" className="overflow-hidden">
          <div className="px-4 py-3 bg-canvas border-b border-line flex items-center justify-between gap-2 text-xs font-medium text-ink">
            <span>Riwayat Pengerjaan ({myAttempts.length})</span>
            <span className="text-ink-muted hidden sm:inline">Ketuk pembahasan untuk meninjau</span>
          </div>

          {myAttempts.length === 0 ? (
            <div className="p-8 text-center text-sm text-ink-muted">
              Belum ada riwayat pengerjaan ujian.
            </div>
          ) : (
            <ScrollArea maxHeight="480px" restoreKey="siswa-latihan-riwayat" innerClassName="divide-y divide-line" ariaLabel="Riwayat pengerjaan kuis">
              {myAttempts.map((att) => {
                const quiz = quizzes.find((q) => q.id === att.quizId);
                const visibility = getAttemptVisibility(att, quiz);
                const isPassing = visibility.canSeeScore && att.percentage >= (quiz?.passingGrade || 70);

                return (
                  <ListRow
                    key={att.id}
                    title={quiz?.title || 'Paket Kuis HSK'}
                    subtitle={`${quiz?.hskLevel || 'HSK'} · ${
                      att.submittedAt
                        ? new Date(att.submittedAt).toLocaleDateString('id-ID')
                        : 'Sedang Berjalan'
                    }${visibility.canSeeScore && att.manualAdjustment ? ' · Nilai disesuaikan pengajar' : ''}`}
                    meta={visibility.canSeeScore && att.feedback ? `Catatan: ${att.feedback}` : undefined}
                    trailing={
                      <div className="flex items-center gap-3">
                        <div className="text-right">
                          {visibility.canSeeScore ? (
                            <>
                              <p className="text-base font-semibold text-ink tabular-nums">{att.score}</p>
                              <div className="flex items-center justify-end gap-1 flex-wrap">
                                {att.dikerjakanOffline && <Badge tone="warning">Dikerjakan Offline</Badge>}
                                <Badge tone={isPassing ? 'success' : 'warning'}>
                                  {att.percentage}%
                                </Badge>
                              </div>
                            </>
                          ) : (
                            <Badge tone="warning">
                              {att.status === 'berjalan' ? 'Berjalan' : 'Menunggu penilaian guru'}
                            </Badge>
                          )}
                        </div>
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => {
                            setSelectedAttemptId(att.id);
                            setActiveTab('tinjauan');
                          }}
                        >
                          {visibility.canSeeReview ? 'Pembahasan' : 'Lihat Status'}
                        </Button>
                      </div>
                    }
                  />
                );
              })}
            </ScrollArea>
          )}
        </Card>
      )}

      {activeTab === 'bank' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {assignedQuizzes.length === 0 ? (
            <div className="md:col-span-2">
              <EmptyState
                icon="assignment"
                title="Belum ada paket kuis"
                description="Belum ada paket kuis yang ditugaskan untuk kelasmu saat ini."
              />
            </div>
          ) : (
            assignedQuizzes.map((qz) => {
              const quizAttempts = myAttempts.filter((a) => a.quizId === qz.id);
              const attemptsLeft = qz.attemptsAllowed - quizAttempts.length;
              const hasInProgress = quizAttempts.some((a) => a.status === 'berjalan');
              const approvedQuestionCount = getGradableQuestions(qz).length;

              return (
                <Card key={qz.id} padding="md" className="flex flex-col justify-between space-y-4">
                  <div className="space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge tone="primary">{qz.hskLevel}</Badge>
                        {qz.aiAssisted && (
                          <AiBadge
                            label="Dibantu AI, dicek guru"
                            variant="subtle"
                            onClick={() => setShowTransparency(true)}
                          />
                        )}
                      </div>
                      <span className="text-xs text-ink-muted tabular-nums">
                        Sisa: {Math.max(0, attemptsLeft)}x
                      </span>
                    </div>

                    <h3 className="text-base font-semibold text-ink">{qz.title}</h3>
                    <p className="text-xs text-ink-muted leading-relaxed line-clamp-2">{qz.description}</p>

                    <div className="grid grid-cols-3 gap-2 pt-2 border-t border-line text-center text-xs">
                      <div>
                        <p className="text-ink-subtle">Soal</p>
                        <p className="font-semibold text-ink tabular-nums mt-0.5">{approvedQuestionCount}</p>
                      </div>
                      <div>
                        <p className="text-ink-subtle">Waktu</p>
                        <p className="font-semibold text-ink tabular-nums mt-0.5">
                          {qz.timeLimitMinutes ? `${qz.timeLimitMinutes} mnt` : 'Bebas'}
                        </p>
                      </div>
                      <div>
                        <p className="text-ink-subtle">Target</p>
                        <p className="font-semibold text-primary tabular-nums mt-0.5">{qz.passingGrade}%</p>
                      </div>
                    </div>
                  </div>

                  <Button
                    fullWidth
                    disabled={attemptsLeft <= 0 && !hasInProgress}
                    onClick={() => navigate(`/siswa/ujian/${qz.id}`)}
                  >
                    {hasInProgress ? 'Lanjutkan Ujian' : 'Mulai Kerjakan'}
                  </Button>
                </Card>
              );
            })
          )}
        </div>
      )}

      <AiTransparencySheet
        isOpen={showTransparency}
        onClose={() => setShowTransparency(false)}
        viewerRole="siswa"
      />
    </div>
  );
};
