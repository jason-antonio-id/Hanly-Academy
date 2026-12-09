import React, { useState, useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useDb, dbActions, GradeAttemptOptions } from '../store/db';
import { QuizReview } from '../components/QuizReview';
import { Avatar } from '../components/Branding';
import { PenilaianChatTab } from '../components/penilaian/PenilaianChatTab';
import { PenilaianStudentModal } from '../components/penilaian/PenilaianStudentModal';
import { showToast } from '../utils/toast';
import { Badge, Button, Card, EmptyState, PageHeader, ScrollArea, Select, Tabs, Toolbar } from '../components/ui';
import { ScrollChips } from '../components/mobile/ActionBars';

export const GuruPenilaianScreen: React.FC = () => {
  const { db } = useDb();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { attempts, quizzes, students, classes, chatThreads } = db;

  const [activeMainTab, setActiveMainTab] = useState<'penilaian' | 'chat'>(
    searchParams.get('tab') === 'chat' ? 'chat' : 'penilaian'
  );

  useEffect(() => {
    if (searchParams.get('tab') === 'chat') {
      setActiveMainTab('chat');
    }
  }, [searchParams]);

  const [statusFilter, setStatusFilter] = useState<'ALL' | 'dikirim' | 'dinilai' | 'remedial'>('ALL');
  const [classFilter, setClassFilter] = useState('ALL');
  const [selectedAttemptId, setSelectedAttemptId] = useState<string | null>(null);
  const [selectedStudentId, setSelectedStudentId] = useState<string>(students[0]?.id || 'stu-1');
  const [profileModalStudentId, setProfileModalStudentId] = useState<string | null>(null);

  const selectedAttempt = selectedAttemptId
    ? attempts.find((a) => a.id === selectedAttemptId) || null
    : null;

  const queue = attempts.filter((a) => {
    const student = students.find((s) => s.id === a.studentId);
    if (!student) return false;
    if (statusFilter === 'dikirim' && a.status !== 'dikirim') return false;
    if (statusFilter === 'dinilai' && a.status !== 'dinilai') return false;
    if (statusFilter === 'remedial' && a.percentage >= 70) return false;
    if (classFilter !== 'ALL') {
      const cls = classes.find((c) => c.id === classFilter);
      if (cls && !cls.studentIds.includes(student.id)) return false;
    }
    return true;
  });

  const handleGradeSubmit = (
    feedback: string,
    options?: GradeAttemptOptions,
    releaseToStudent = true
  ) => {
    if (!selectedAttempt) return;
    dbActions.gradeAttempt(selectedAttempt.id, feedback, releaseToStudent, options);
    if (releaseToStudent) {
      showToast('Nilai berhasil dirilis ke siswa.');
      setSelectedAttemptId(null);
    } else {
      showToast('Nilai tersimpan sebagai draf penilaian guru.');
    }
  };

  const selectedQuiz = selectedAttempt ? quizzes.find((q) => q.id === selectedAttempt.quizId) : null;
  const selectedStudent = selectedAttempt ? students.find((s) => s.id === selectedAttempt.studentId) : undefined;
  const unreadChatCount = chatThreads.reduce((acc, t) => acc + (t.unreadForTeacher || 0), 0);
  const modalStudent = profileModalStudentId
    ? students.find((s) => s.id === profileModalStudentId) || null
    : null;

  return (
    <div className="space-y-4 sm:space-y-6 pb-8 sm:pb-12">
      {selectedAttempt && selectedQuiz ? (
        <div className="space-y-4">
          <Toolbar className="justify-between">
            <Button variant="ghost" icon="arrow_back" onClick={() => setSelectedAttemptId(null)}>
              Kembali ke Daftar Penilaian
            </Button>

            {selectedStudent && (
              <Button
                variant="soft"
                icon="chat"
                onClick={() => navigate(`/guru/chat/${selectedStudent.id}`)}
              >
                Kirim pesan ke {selectedStudent.name}
              </Button>
            )}
          </Toolbar>

          <QuizReview
            quiz={selectedQuiz}
            attempt={selectedAttempt}
            student={selectedStudent}
            userRole="guru"
            onBack={() => setSelectedAttemptId(null)}
            onGradeSubmit={handleGradeSubmit}
          />
        </div>
      ) : (
        <>
          <PageHeader
            title="Penilaian Siswa & Tanya Jawab"
            subtitle="Koreksi hasil pengerjaan kuis siswa dan diskusikan pembahasan soal."
            actions={
              <Tabs
                value={activeMainTab}
                onChange={(v) => setActiveMainTab(v as 'penilaian' | 'chat')}
                items={[
                  { id: 'penilaian', label: `Penilaian (${attempts.length})`, icon: 'fact_check' },
                  {
                    id: 'chat',
                    label: unreadChatCount > 0 ? `Tanya Jawab (${unreadChatCount})` : 'Tanya Jawab',
                    icon: 'chat',
                  },
                ]}
              />
            }
          />

          {activeMainTab === 'penilaian' && (
            <div className="space-y-4">
              <Toolbar className="flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
                <ScrollChips
                  items={[
                    { id: 'ALL', label: `Semua (${attempts.length})` },
                    {
                      id: 'dikirim',
                      label: `Menunggu Review (${attempts.filter((a) => a.status === 'dikirim').length})`,
                    },
                    {
                      id: 'dinilai',
                      label: `Sudah Dinilai (${attempts.filter((a) => a.status === 'dinilai').length})`,
                    },
                    { id: 'remedial', label: 'Perlu Remedial (<70%)' },
                  ]}
                  value={statusFilter}
                  onChange={(v) => setStatusFilter(v as typeof statusFilter)}
                />

                <Select
                  value={classFilter}
                  onChange={(e) => setClassFilter(e.target.value)}
                  className="sm:w-60"
                >
                  <option value="ALL">Semua Kelas Binaan</option>
                  {classes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.code} - {c.name}
                    </option>
                  ))}
                </Select>
              </Toolbar>

              <Card padding="none" className="overflow-hidden">
                <div className="p-4 bg-canvas border-b border-line font-semibold text-xs text-ink flex items-center justify-between gap-2">
                  <span>Daftar Pengerjaan ({queue.length})</span>
                  <span className="text-xs text-ink-muted font-normal hidden sm:inline">
                    Klik baris untuk tinjau jawaban
                  </span>
                </div>

                <ScrollArea maxHeight="520px" restoreKey="guru-penilaian-queue" innerClassName="divide-y divide-line" ariaLabel="Daftar antrean penilaian">
                  {queue.length === 0 ? (
                    <div className="p-6">
                      <EmptyState
                        icon="fact_check"
                        title="Tidak ada lembar ujian"
                        description="Ubah filter status atau kelas untuk melihat antrean lain."
                      />
                    </div>
                  ) : (
                    queue.map((att) => {
                      const student = students.find((s) => s.id === att.studentId);
                      const quiz = quizzes.find((q) => q.id === att.quizId);
                      const isPass = att.percentage >= (quiz?.passingGrade || 70);

                      return (
                        <div
                          key={att.id}
                          onClick={() => setSelectedAttemptId(att.id)}
                          className="p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-3 sm:gap-4 hover:bg-canvas cursor-pointer transition-colors"
                        >
                          <div className="space-y-1.5 min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <Avatar name={student?.name || 'Siswa'} size="xs" />
                              <span className="font-semibold text-sm text-ink">{student?.name}</span>
                              <span className="text-xs text-ink-muted">({student?.univ})</span>
                              <Badge tone="primary">{quiz?.hskLevel || 'HSK 4'}</Badge>
                              {att.manualAdjustment && <Badge tone="neutral">Nilai Diedit</Badge>}
                              {att.dikerjakanOffline && <Badge tone="warning">Dikerjakan Offline</Badge>}
                            </div>
                            <p className="text-xs font-medium text-ink-muted">{quiz?.title}</p>
                            {att.feedback && (
                              <p className="text-xs text-primary italic bg-primary-soft p-2.5 rounded-lg border border-primary-border mt-1">
                                Catatan Laoshi: &ldquo;{att.feedback}&rdquo;
                              </p>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center justify-between md:justify-end gap-2.5 sm:gap-3 shrink-0 pt-2 md:pt-0 border-t md:border-t-0 border-line">
                            <div className="text-left md:text-right mr-1">
                              <p className="text-xl font-semibold text-primary leading-none tabular-nums">
                                {att.score}
                              </p>
                              <div className="mt-1">
                                <Badge tone={isPass ? 'success' : 'primary'}>
                                  {att.percentage}% ·{' '}
                                  {att.status === 'dinilai'
                                    ? quiz?.showAnswersAfter === 'after-grading' && !att.releasedAt
                                      ? 'Draf Dinilai'
                                      : 'Dinilai'
                                    : 'Review'}
                                </Badge>
                              </div>
                            </div>

                            <div className="flex items-center gap-2 flex-1 sm:flex-initial justify-end">
                              {student && (
                                <Button
                                  size="sm"
                                  variant="secondary"
                                  icon="chat"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    navigate(`/guru/chat/${student.id}`);
                                  }}
                                >
                                  Pesan
                                </Button>
                              )}

                              <Button
                                size="sm"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setSelectedAttemptId(att.id);
                                }}
                              >
                                Tinjau &amp; Edit Nilai
                              </Button>
                            </div>
                          </div>
                        </div>
                      );
                    })
                  )}
                </ScrollArea>
              </Card>
            </div>
          )}

          {activeMainTab === 'chat' && (
            <PenilaianChatTab
              db={db}
              selectedStudentId={selectedStudentId}
              onSelectStudentId={setSelectedStudentId}
              onOpenStudentModal={setProfileModalStudentId}
              onInspectAttempt={(att) => setSelectedAttemptId(att.id)}
            />
          )}
        </>
      )}

      <PenilaianStudentModal
        student={modalStudent}
        db={db}
        onClose={() => setProfileModalStudentId(null)}
        onInspectAttempt={(att) => setSelectedAttemptId(att.id)}
      />
    </div>
  );
};
