import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { StickyActionBar } from '../components/mobile/ActionBars';
import { Badge, Button, Card, FormField, PageHeader, Select } from '../components/ui';
import { QrCodeSvg } from '../components/live/QrCodeSvg';
import { LiveEndedSummaryCard } from '../components/live/LiveQuizSubcards';
import { useAuth } from '../context/AuthContext';
import { nowDateTimeStr } from '../lib/date';
import { createUniqueId } from '../lib/id';
import { toPgUuid } from '../lib/supabase/repos/shared';
import { dbActions, useDb } from '../store/db';
import { useLiveSession, usePresence } from '../store/live';
import { localLiveRepo } from '../store/live/localLiveRepo';
import { computeRemainingTimeMs } from '../store/live/utils';
import type { AttemptEntity, LiveQuizMode, LiveSessionEntity } from '../store/types';
import { showToast } from '../utils/toast';

export const GuruLiveScreen: React.FC = () => {
  const { sessionId } = useParams<{ sessionId?: string }>();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { db } = useDb();
  const teacherId = user?.id || 'guru';
  const teacherDisplayName = user?.name || db.teacherProfile?.name || 'Pengajar';

  const { repo, backendMode, session, leaderboard, loading } = useLiveSession(sessionId);
  const presenceEntries = usePresence(sessionId, {
    participantId: teacherId,
    displayName: teacherDisplayName,
    role: 'guru',
  });

  const [recentSessions, setRecentSessions] = useState<LiveSessionEntity[]>([]);
  const [selectedQuizId, setSelectedQuizId] = useState(() => searchParams.get('quizId') || db.quizzes[0]?.id || '');
  const [selectedClassId, setSelectedClassId] = useState(() => searchParams.get('classId') || db.classes[0]?.id || '');
  const [mode, setMode] = useState<LiveQuizMode>('individu');
  const [teamCount, setTeamCount] = useState(3);
  const [timePerQuestionSec, setTimePerQuestionSec] = useState(30);
  const [speedBonus, setSpeedBonus] = useState(true);
  const [leaderboardMode, setLeaderboardMode] = useState<'top5' | 'off'>('top5');
  const [lateJoin, setLateJoin] = useState(true);
  const [allowGuests, setAllowGuests] = useState(false);
  const [pollPrompt, setPollPrompt] = useState('Seberapa paham materi pada soal ini?');
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (!sessionId) {
      Promise.all([
        repo.listSessions().catch(() => [] as LiveSessionEntity[]),
        backendMode === 'supabase'
          ? localLiveRepo.listSessions().catch(() => [] as LiveSessionEntity[])
          : Promise.resolve([] as LiveSessionEntity[]),
      ]).then(([remoteList, localList]) => {
        const merged = [...remoteList];
        for (const item of localList) {
          if (!merged.some((r) => r.id === item.id)) merged.push(item);
        }
        setRecentSessions(merged.sort((a, b) => b.updatedAtMs - a.updatedAtMs));
      });
    }
  }, [backendMode, repo, sessionId]);

  useEffect(() => {
    const id = window.setInterval(() => setTick((t) => t + 1), 500);
    return () => window.clearInterval(id);
  }, []);

  const quiz = useMemo(() => {
    const target = session?.quizId || selectedQuizId;
    return (
      db.quizzes.find((q) => q.id === target || (target ? toPgUuid(q.id) === target : false)) ||
      db.quizzes[0] ||
      null
    );
  }, [db.quizzes, session?.quizId, selectedQuizId]);

  const sessionQuestions = useMemo(
    () =>
      quiz?.questions && quiz.questions.length > 0
        ? quiz.questions
        : session?.questionsSnapshot || [],
    [quiz, session?.questionsSnapshot]
  );

  const handleCreateSession = async () => {
    if (!quiz) return showToast('Pilih paket kuis terlebih dahulu.');
    const inputPayload = {
      quizId: quiz.id,
      quizTitle: quiz.title,
      questionsSnapshot: quiz.questions,
      classId: selectedClassId || undefined,
      teacherId,
      mode,
      teamCount: mode === 'tim' ? teamCount : undefined,
      timePerQuestionSec,
      speedBonus,
      leaderboardMode,
      lateJoin,
      allowGuests,
    };
    try {
      const created = await repo.createSession(inputPayload);
      navigate(`/guru/live/${created.id}`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal membuat sesi Kuis Live.';
      if (quiz.id.startsWith('sim-') && backendMode === 'supabase') {
        try {
          const localCreated = await localLiveRepo.createSession(inputPayload);
          showToast('Kuis demo berjalan lokal di perangkat ini.');
          navigate(`/guru/live/${localCreated.id}`);
          return;
        } catch {
          // Fall through to showing original error
        }
      }
      showToast(msg);
    }
  };

  const handleSaveToGradebook = async () => {
    if (!session || sessionQuestions.length === 0 || session.savedToGradebook) return;
    const now = nowDateTimeStr();
    const newAttempts: AttemptEntity[] = [];
    const totalQ = Math.max(1, sessionQuestions.length);

    const participantsList = Object.values(session.participants || {}).filter((p) => !p.kicked);
    const responsesList = Object.values(session.responses || {});

    participantsList.forEach((p) => {
      const matchedStudent =
        (p.studentId ? db.students.find((s) => s.id === p.studentId) : null) ||
        db.students.find((s) => s.name.toLowerCase().startsWith(p.displayName.toLowerCase()));
      if (!matchedStudent) return;
      const pResponses = responsesList.filter((r) => r.participantId === p.id);
      const correctCount = pResponses.filter((r) => r.isCorrect).length;
      const pct = Math.round((correctCount / totalQ) * 100);
      const answersMap: Record<number, number> = {};
      pResponses.forEach((r) => {
        answersMap[r.questionIndex] = r.selectedIndex;
      });
      newAttempts.push({
        id: createUniqueId('att-live'),
        quizId: session.quizId,
        studentId: matchedStudent.id,
        startedAt: now,
        deadlineAt: now,
        submittedAt: now,
        status: 'dinilai',
        answers: answersMap,
        flagged: [],
        timeSpentSec: totalQ * Math.max(15, session.timePerQuestionSec || 20),
        score: correctCount,
        percentage: pct,
        feedback: `Skor dari Kuis Live (${session.code}): ${p.score} poin.`,
        releasedAt: now,
      });
    });

    if (newAttempts.length > 0) {
      dbActions.persistDb({ ...db, attempts: [...newAttempts, ...db.attempts] });
    }
    await repo.updateSession(session.id, { savedToGradebook: true });
    showToast(
      newAttempts.length > 0
        ? `${newAttempts.length} hasil siswa disimpan ke Nilai.`
        : 'Sesi ditandai tersimpan (tidak ada peserta yang cocok dengan data siswa terdaftar).'
    );
  };

  const handlePostQuestionToForum = (qIdx: number) => {
    if (!session) return;
    const q = sessionQuestions[qIdx];
    if (!q) return;
    const resps = Object.values(session.responses || {}).filter((r) => r.questionIndex === qIdx);
    const correctCount = resps.filter((r) => r.isCorrect).length;
    const targetClassId = session.classId || db.classes[0]?.id || '';
    dbActions.postForumMessage({
      classId: targetClassId,
      authorId: teacherId,
      authorName: teacherDisplayName,
      authorRole: 'guru',
      referenceLabel: `Kuis Live · Soal #${qIdx + 1}`,
      text: `Diskusi Soal #${qIdx + 1} (${session.quizTitle}): "${q.sentenceChinese || q.stemHanzi}" — ${correctCount}/${resps.length} jawaban benar. Jawaban tepat: ${q.options[q.correctIndex]?.text || '-'}. ${q.explanation || ''}`,
    });
    showToast(`Soal #${qIdx + 1} dikirim ke Forum kelas.`);
  };

  if (!sessionId) {
    return (
      <div className="space-y-5 pb-8 max-w-4xl mx-auto">
        <PageHeader
          title="Kuis Live Kelas"
          subtitle="Sesi interaktif serempak dengan kode gabung 6 karakter, QR lokal, papan peringkat, dan cek pemahaman cepat."
          actions={<Badge tone="neutral">Backend: {backendMode}</Badge>}
        />

        <Card padding="md" className="space-y-4">
          <h2 className="text-base font-semibold text-ink">Buat Sesi Kuis Live Baru</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <FormField label="Paket Kuis">
              <Select value={selectedQuizId} onChange={(e) => setSelectedQuizId(e.target.value)}>
                {db.quizzes.map((q) => (
                  <option key={q.id} value={q.id}>
                    {q.title} ({q.questions.length} soal)
                  </option>
                ))}
              </Select>
            </FormField>
            <FormField label="Kelas Sasaran">
              <Select value={selectedClassId} onChange={(e) => setSelectedClassId(e.target.value)}>
                {db.classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.code} — {c.name}
                  </option>
                ))}
              </Select>
            </FormField>
            <FormField label="Mode Permainan">
              <Select value={mode} onChange={(e) => setMode(e.target.value as LiveQuizMode)}>
                <option value="individu">Individu</option>
                <option value="tim">Tim (Kelompok Otomatis)</option>
              </Select>
            </FormField>
            {mode === 'tim' ? (
              <FormField label="Jumlah Tim (2–6)">
                <Select value={String(teamCount)} onChange={(e) => setTeamCount(Number(e.target.value))}>
                  {[2, 3, 4, 5, 6].map((n) => (
                    <option key={n} value={n}>{n} Tim</option>
                  ))}
                </Select>
              </FormField>
            ) : (
              <FormField label="Waktu per Soal">
                <Select value={String(timePerQuestionSec)} onChange={(e) => setTimePerQuestionSec(Number(e.target.value))}>
                  <option value="0">Manual oleh Pengajar</option>
                  <option value="15">15 detik</option>
                  <option value="20">20 detik</option>
                  <option value="30">30 detik</option>
                  <option value="45">45 detik</option>
                  <option value="60">60 detik</option>
                  <option value="90">90 detik</option>
                </Select>
              </FormField>
            )}
            <FormField label="Papan Peringkat">
              <Select value={leaderboardMode} onChange={(e) => setLeaderboardMode(e.target.value as 'top5' | 'off')}>
                <option value="top5">Tampilkan Top 5 &amp; Posisi Sendiri</option>
                <option value="off">Sembunyikan Papan Peringkat</option>
              </Select>
            </FormField>
            <div className="flex flex-col justify-center gap-2 pt-2 text-xs text-ink">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={speedBonus} onChange={(e) => setSpeedBonus(e.target.checked)} className="w-4 h-4 accent-primary" />
                <span>Bonus poin kecepatan menjawab</span>
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={lateJoin} onChange={(e) => setLateJoin(e.target.checked)} className="w-4 h-4 accent-primary" />
                <span>Izinkan siswa bergabung terlambat</span>
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={allowGuests} onChange={(e) => setAllowGuests(e.target.checked)} className="w-4 h-4 accent-primary" />
                <span>Izinkan tamu tanpa login via tautan /join</span>
              </label>
            </div>
          </div>

          <div className="flex justify-end pt-2 border-t border-line">
            <Button icon="play_circle" onClick={handleCreateSession}>
              Buka Lobi Kuis Live
            </Button>
          </div>
        </Card>

        {recentSessions.length > 0 && (
          <Card padding="md" className="space-y-3">
            <h3 className="text-sm font-semibold text-ink">Riwayat Sesi Live ({recentSessions.length})</h3>
            <div className="divide-y divide-line border border-line rounded-xl overflow-hidden bg-surface">
              {recentSessions.slice(0, 8).map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => navigate(`/guru/live/${s.id}`)}
                  className="w-full px-3.5 py-3 text-left hover:bg-canvas flex items-center justify-between gap-3 cursor-pointer"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-ink truncate">{s.quizTitle}</p>
                    <p className="text-xs text-ink-muted">Kode {s.code} · {Object.keys(s.participants || {}).length} peserta · Status {s.status}</p>
                  </div>
                  <Badge tone={s.status === 'running' ? 'success' : 'neutral'}>{s.status}</Badge>
                </button>
              ))}
            </div>
          </Card>
        )}
      </div>
    );
  }

  if (loading) return <Card padding="lg" className="text-center text-sm text-ink-muted">Memuat sesi kuis live...</Card>;
  if (!session || sessionQuestions.length === 0) return <Card padding="lg" className="text-center text-sm text-ink-muted">Sesi tidak ditemukan.</Card>;

  const activeParticipants = Object.values(session.participants || {}).filter((p) => !p.kicked);
  const joinUrl = `${typeof window !== 'undefined' ? window.location.origin : ''}/join/${session.code}`;
  const qIdx = session.currentQuestionIndex;
  const activeQuestion = sessionQuestions[qIdx];
  const remainMs = computeRemainingTimeMs({
    startedAtServerMs: session.questionStartedAtServerMs,
    nowServerMs: repo.getServerNowMs() + tick * 0,
    timePerQuestionSec: session.timePerQuestionSec,
    paused: session.paused,
    pausedRemainingMs: session.pausedRemainingMs,
    pauseStartedAtMs: session.pauseStartedAtMs,
    totalPausedMs: session.totalPausedMs,
    extendedSeconds: session.extendedSeconds,
  });
  const qResponses = Object.values(session.responses || {}).filter((r) => r.questionIndex === qIdx);
  const activePoll = session.activePollId ? session.polls.find((p) => p.id === session.activePollId) : null;

  const handleCopyJoinLink = async () => {
    try {
      await navigator.clipboard.writeText(joinUrl);
      showToast('Tautan gabung Kuis Live disalin.');
    } catch {
      showToast(`Kode gabung: ${session.code}`);
    }
  };

  return (
    <div className="space-y-4 pb-10 max-w-5xl mx-auto">
      <PageHeader
        title={session.quizTitle}
        subtitle={`Kode Gabung: ${session.code} · ${activeParticipants.length} peserta (${presenceEntries.length} aktif)`}
        actions={
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="secondary" icon="tv" onClick={() => navigate(`/guru/live/${session.id}/presenter`)}>
              Tampilan Proyektor
            </Button>
            <Button size="sm" variant="ghost" onClick={() => navigate('/guru/live')}>
              Semua Sesi
            </Button>
          </div>
        }
      />

      {(session.id.startsWith('live_') || backendMode === 'local') && session.status !== 'ended' && (
        <div
          role="status"
          className="p-3 rounded-xl bg-warning-soft border border-warning-border text-xs text-ink flex items-center gap-2"
        >
          <span className="material-symbols-outlined text-[16px] text-warning shrink-0">info</span>
          <span>Kuis demo berjalan lokal di perangkat ini, siswa di perangkat lain tidak bisa bergabung.</span>
        </div>
      )}

      {session.status === 'lobby' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <Card padding="md" className="space-y-3 text-center flex flex-col items-center">
            <p className="text-xs text-ink-muted">Bagikan kode atau pindai QR:</p>
            <p className="text-3xl font-mono font-semibold tracking-widest text-primary">{session.code}</p>
            <QrCodeSvg value={joinUrl} size={172} />
            <div className="flex flex-wrap justify-center gap-2 w-full">
              <Badge tone={session.allowGuests ? 'primary' : 'neutral'}>
                {session.allowGuests ? 'Tamu Diizinkan' : 'Khusus Siswa'}
              </Badge>
              <Button size="sm" variant="secondary" icon="content_copy" onClick={handleCopyJoinLink}>
                Salin Tautan
              </Button>
            </div>
            <Button
              className="w-full"
              icon="play_arrow"
              onClick={() =>
                repo.updateSession(session.id, {
                  status: 'running',
                  currentQuestionIndex: 0,
                  questionStartedAtServerMs: repo.getServerNowMs(),
                  showAnswerReveal: false,
                  paused: false,
                })
              }
            >
              Mulai Kuis Sekarang
            </Button>
          </Card>

          <Card padding="md" className="lg:col-span-2 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-ink">Peserta di Lobi ({activeParticipants.length})</h3>
              <Badge tone="neutral">{session.mode === 'tim' ? `${session.teamCount} Tim` : 'Mode Individu'}</Badge>
            </div>
            {activeParticipants.length === 0 ? (
              <p className="text-xs text-ink-muted py-6 text-center">Menunggu siswa bergabung dengan kode {session.code}...</p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {activeParticipants.map((p) => (
                  <div key={p.id} className="p-2.5 rounded-xl bg-canvas border border-line flex items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-medium text-ink truncate">{p.displayName}</span>
                      {p.teamName && <Badge tone="primary">{p.teamName}</Badge>}
                    </div>
                    <button
                      type="button"
                      onClick={() => repo.kickParticipant(session.id, p.id)}
                      className="text-danger hover:underline shrink-0 cursor-pointer"
                    >
                      Keluarkan
                    </button>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      )}

      {session.status === 'running' && activeQuestion && (
        <div className="space-y-4">
          <Card padding="md" className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Badge tone="primary">Soal {qIdx + 1} / {sessionQuestions.length}</Badge>
                <Badge tone="neutral">{qResponses.length} / {activeParticipants.length} menjawab</Badge>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {session.paused && <Badge tone="warning">Dijeda</Badge>}
                {session.timePerQuestionSec > 0 && (
                  <span className="text-sm font-semibold tabular-nums text-primary">{Math.ceil(remainMs / 1000)} dtk</span>
                )}
              </div>
            </div>

            <p className="text-lg font-semibold text-ink font-chinese">{activeQuestion.sentenceChinese || activeQuestion.stemHanzi}</p>
            <p className="text-xs text-ink-muted">{activeQuestion.translation}</p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
              {activeQuestion.options.map((opt, idx) => {
                const count = qResponses.filter((r) => r.selectedIndex === idx).length;
                const pct = qResponses.length > 0 ? Math.round((count / qResponses.length) * 100) : 0;
                const isCorrect = idx === activeQuestion.correctIndex;
                return (
                  <div
                    key={idx}
                    className={`p-3 rounded-xl border space-y-1.5 ${
                      session.showAnswerReveal && isCorrect ? 'bg-success-soft border-success-border' : 'bg-canvas border-line'
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs font-medium text-ink">
                      <span>{String.fromCharCode(65 + idx)}. {opt.text}</span>
                      <span className="tabular-nums">{count} ({pct}%)</span>
                    </div>
                    <div className="h-2 rounded-full bg-surface overflow-hidden border border-line">
                      <div className="h-full bg-primary transition-all" style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-line">
              <div className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  variant="secondary"
                  icon="visibility"
                  onClick={() => repo.updateSession(session.id, { showAnswerReveal: !session.showAnswerReveal })}
                >
                  {session.showAnswerReveal ? 'Sembunyikan Kunci' : 'Tampilkan Kunci'}
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  icon={session.paused ? 'play_arrow' : 'pause'}
                  onClick={() => repo.updateSession(session.id, { paused: !session.paused })}
                >
                  {session.paused ? 'Lanjutkan' : 'Jeda'}
                </Button>
                {session.timePerQuestionSec > 0 && (
                  <Button
                    size="sm"
                    variant="secondary"
                    icon="more_time"
                    onClick={() => repo.updateSession(session.id, { extendSec: 15 })}
                  >
                    +15 dtk
                  </Button>
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                {qIdx + 1 < sessionQuestions.length ? (
                  <Button
                    size="sm"
                    icon="navigate_next"
                    onClick={() =>
                      repo.updateSession(session.id, {
                        currentQuestionIndex: qIdx + 1,
                        questionStartedAtServerMs: repo.getServerNowMs(),
                        showAnswerReveal: false,
                        paused: false,
                      })
                    }
                  >
                    Soal Berikutnya
                  </Button>
                ) : (
                  <Button
                    size="sm"
                    icon="flag"
                    onClick={() => repo.updateSession(session.id, { status: 'ended', showAnswerReveal: true, paused: false })}
                  >
                    Akhiri Sesi Live
                  </Button>
                )}
              </div>
            </div>
          </Card>

          <Card padding="md" className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-ink">Cek Pemahaman Cepat (Quick Poll)</h3>
              {activePoll && (
                <Button size="sm" variant="ghost" onClick={() => repo.closePoll(session.id, activePoll.id)}>
                  Tutup Poll
                </Button>
              )}
            </div>
            {!activePoll ? (
              <div className="flex flex-wrap gap-2">
                <input
                  value={pollPrompt}
                  onChange={(e) => setPollPrompt(e.target.value)}
                  className="flex-1 min-w-[200px] min-h-[40px] px-3 rounded-lg border border-line bg-surface text-xs text-ink"
                />
                <Button size="sm" variant="secondary" icon="poll" onClick={() => repo.setPoll(session.id, qIdx, pollPrompt)}>
                  Luncurkan Poll Paham/Ragu/Belum
                </Button>
              </div>
            ) : (
              <div className="grid grid-cols-3 gap-2 text-center text-xs">
                {(
                  [
                    { id: 'paham', label: 'Paham' },
                    { id: 'ragu', label: 'Ragu' },
                    { id: 'belum_paham', label: 'Belum paham' },
                  ] as const
                ).map((choice) => {
                  const total = Object.values(activePoll.votes).filter((v) => v.choice === choice.id).length;
                  return (
                    <div key={choice.id} className="p-2.5 rounded-xl bg-canvas border border-line">
                      <p className="text-ink-muted">{choice.label}</p>
                      <p className="text-base font-semibold text-ink tabular-nums mt-0.5">{total}</p>
                    </div>
                  );
                })}
              </div>
            )}
          </Card>
        </div>
      )}

      {session.status === 'ended' && (
        <LiveEndedSummaryCard
          quizTitle={session.quizTitle}
          sessionCode={session.code}
          leaderboard={leaderboard}
          questions={sessionQuestions}
          responses={Object.values(session.responses || {})}
          totalParticipantsCount={activeParticipants.length}
          savedToGradebook={session.savedToGradebook}
          onSaveToGradebook={handleSaveToGradebook}
          onPostQuestionToForum={handlePostQuestionToForum}
        />
      )}
      {session.status === 'running' && activeQuestion && (
        <StickyActionBar className="lg:hidden justify-between">
          <Button
            size="sm"
            variant="secondary"
            icon={session.paused ? 'play_arrow' : 'pause'}
            onClick={() => repo.updateSession(session.id, { paused: !session.paused })}
          >
            {session.paused ? 'Lanjut' : 'Jeda'}
          </Button>
          <Button
            size="sm"
            variant="secondary"
            icon="visibility"
            onClick={() => repo.updateSession(session.id, { showAnswerReveal: !session.showAnswerReveal })}
          >
            {session.showAnswerReveal ? 'Tutup Kunci' : 'Kunci'}
          </Button>
          {qIdx + 1 < sessionQuestions.length ? (
            <Button
              size="sm"
              icon="navigate_next"
              onClick={() =>
                repo.updateSession(session.id, {
                  currentQuestionIndex: qIdx + 1,
                  questionStartedAtServerMs: repo.getServerNowMs(),
                  showAnswerReveal: false,
                  paused: false,
                })
              }
            >
              Lanjut Soal
            </Button>
          ) : (
            <Button
              size="sm"
              icon="flag"
              onClick={() => repo.updateSession(session.id, { status: 'ended', showAnswerReveal: true, paused: false })}
            >
              Akhiri
            </Button>
          )}
        </StickyActionBar>
      )}
    </div>
  );
};
