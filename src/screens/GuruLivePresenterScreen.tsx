import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Badge, Button, Card } from '../components/ui';
import { QrCodeSvg } from '../components/live/QrCodeSvg';
import { toPgUuid } from '../lib/supabase/repos/shared';
import { useDb } from '../store/db';
import { useLiveSession } from '../store/live';
import { computeRemainingTimeMs } from '../store/live/utils';

export const GuruLivePresenterScreen: React.FC = () => {
  const { sessionId } = useParams<{ sessionId: string }>();
  const navigate = useNavigate();
  const { db } = useDb();
  const { repo, session, leaderboard, loading } = useLiveSession(sessionId);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    const id = window.setInterval(() => setTick((t) => t + 1), 500);
    return () => window.clearInterval(id);
  }, []);

  const quiz = useMemo(
    () =>
      db.quizzes.find(
        (q) => q.id === session?.quizId || (session?.quizId ? toPgUuid(q.id) === session.quizId : false)
      ) || null,
    [db.quizzes, session?.quizId]
  );

  const questions = useMemo(
    () => (quiz?.questions && quiz.questions.length > 0 ? quiz.questions : session?.questionsSnapshot || []),
    [quiz, session?.questionsSnapshot]
  );

  if (loading) {
    return (
      <div className="min-h-dvh bg-canvas flex items-center justify-center p-6 text-sm text-ink-muted">
        Memuat tampilan proyektor kuis live...
      </div>
    );
  }

  if (!session || questions.length === 0) {
    return (
      <div className="min-h-dvh bg-canvas flex flex-col items-center justify-center p-6 space-y-3">
        <p className="text-base font-semibold text-ink">Sesi Kuis Live tidak ditemukan.</p>
        <Button onClick={() => navigate('/guru/live')}>Kembali ke Kontrol Pengajar</Button>
      </div>
    );
  }

  const currentQuestion = questions[session.currentQuestionIndex];
  const joinUrl = `${typeof window !== 'undefined' ? window.location.origin : ''}/join/${session.code}`;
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

  const activeParticipantsCount = Object.values(session.participants || {}).filter((p) => !p.kicked).length;
  const qResponses = Object.values(session.responses || {}).filter((r) => r.questionIndex === session.currentQuestionIndex);
  const activePoll = session.activePollId ? session.polls.find((p) => p.id === session.activePollId) : null;

  return (
    <div className="min-h-dvh bg-canvas text-ink p-6 sm:p-10 flex flex-col justify-between gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-4">
        <div>
          <p className="text-xs font-medium text-primary">Mode Proyektor Kelas · Hanly Academy</p>
          <h1 className="text-2xl font-semibold text-ink">{session.quizTitle}</h1>
        </div>
        <div className="flex items-center gap-3">
          <Badge tone="neutral">{activeParticipantsCount} peserta</Badge>
          <Button size="sm" variant="secondary" icon="arrow_back" onClick={() => navigate(`/guru/live/${session.id}`)}>
            Kontrol Guru
          </Button>
        </div>
      </div>

      {session.status === 'lobby' && (
        <div className="max-w-3xl mx-auto w-full grid grid-cols-1 md:grid-cols-2 gap-6 items-center py-6">
          <Card padding="lg" className="space-y-4 text-center">
            <p className="text-sm text-ink-muted">Buka halaman Gabung Kuis Live dan masukkan kode:</p>
            <p className="text-5xl font-semibold tracking-widest font-mono text-primary">{session.code}</p>
            <p className="text-xs text-ink-subtle break-all">{joinUrl}</p>
          </Card>
          <div className="flex flex-col items-center gap-3">
            <QrCodeSvg value={joinUrl} size={220} label="Kode QR Kuis Live" />
            <p className="text-xs text-ink-muted">Pindai QR untuk langsung masuk ke lobi</p>
          </div>
        </div>
      )}

      {session.status === 'running' && currentQuestion && (
        <div className="max-w-4xl mx-auto w-full space-y-6">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Badge tone="primary">
                Soal {session.currentQuestionIndex + 1} / {questions.length}
              </Badge>
              {session.paused && <Badge tone="warning">Dijeda</Badge>}
            </div>
            {session.timePerQuestionSec > 0 && (
              <span className="text-2xl font-semibold tabular-nums text-ink">
                {Math.ceil(remainMs / 1000)} dtk
              </span>
            )}
          </div>

          <Card padding="lg" className="space-y-4">
            <h2 className="text-2xl sm:text-3xl font-semibold text-ink font-chinese leading-snug">
              {currentQuestion.sentenceChinese || currentQuestion.stemHanzi}
            </h2>
            {currentQuestion.sentencePinyin && (
              <p className="text-lg text-ink-muted">{currentQuestion.sentencePinyin}</p>
            )}
            <p className="text-base text-ink-muted">{currentQuestion.translation}</p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
              {currentQuestion.options.map((opt, idx) => {
                const count = qResponses.filter((r) => r.selectedIndex === idx).length;
                const pct = qResponses.length > 0 ? Math.round((count / qResponses.length) * 100) : 0;
                const isCorrect = idx === currentQuestion.correctIndex;
                return (
                  <div
                    key={idx}
                    className={`p-4 rounded-xl border space-y-2 ${
                      session.showAnswerReveal && isCorrect
                        ? 'bg-success-soft border-success-border'
                        : 'bg-canvas border-line'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-base font-medium text-ink">
                        {String.fromCharCode(65 + idx)}. {opt.text}
                      </span>
                      {session.showAnswerReveal && (
                        <span className="text-sm font-semibold tabular-nums text-ink">{count} ({pct}%)</span>
                      )}
                    </div>
                    {session.showAnswerReveal && (
                      <div className="h-2 rounded-full bg-surface overflow-hidden border border-line">
                        <div className="h-full bg-primary transition-all" style={{ width: `${pct}%` }} />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </Card>

          {activePoll && (
            <Card padding="md" className="border-primary-border bg-primary-soft/50 space-y-2">
              <p className="text-sm font-semibold text-ink">Cek Pemahaman Cepat: {activePoll.prompt}</p>
              <div className="grid grid-cols-3 gap-3 text-center text-sm">
                {(
                  [
                    { id: 'paham', label: 'Paham' },
                    { id: 'ragu', label: 'Ragu' },
                    { id: 'belum_paham', label: 'Belum paham' },
                  ] as const
                ).map((choice) => {
                  const total = Object.values(activePoll.votes).filter((v) => v.choice === choice.id).length;
                  return (
                    <div key={choice.id} className="p-2.5 rounded-xl bg-surface border border-line">
                      <p className="text-xs text-ink-muted">{choice.label}</p>
                      <p className="text-lg font-semibold text-ink tabular-nums">{total}</p>
                    </div>
                  );
                })}
              </div>
            </Card>
          )}
        </div>
      )}

      {session.status === 'ended' && (
        <div className="max-w-2xl mx-auto w-full space-y-4">
          <h2 className="text-xl font-semibold text-ink text-center">Peringkat Akhir Kuis Live</h2>
          <Card padding="none" className="divide-y divide-line overflow-hidden">
            {leaderboard.slice(0, 5).map((row) => (
              <div key={row.participantId} className="px-5 py-4 flex items-center justify-between text-base">
                <div className="flex items-center gap-3">
                  <span className="w-8 h-8 rounded-lg bg-primary-soft text-primary font-semibold flex items-center justify-center tabular-nums">
                    #{row.rank}
                  </span>
                  <span className="font-semibold text-ink">{row.displayName}</span>
                </div>
                <span className="font-semibold text-primary tabular-nums">{row.score} poin</span>
              </div>
            ))}
          </Card>
        </div>
      )}

      <p className="text-xs text-ink-subtle text-center">
        Kuis Live Hanly Academy · {qResponses.length} jawaban masuk pada soal aktif
      </p>
    </div>
  );
};
