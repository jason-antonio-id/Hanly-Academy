import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { StickyActionBar } from '../components/mobile/ActionBars';
import { Badge, Button, Card, Input, PageHeader } from '../components/ui';
import { BRAND } from '../config/brand';
import { useAuth } from '../context/AuthContext';
import { createUniqueId } from '../lib/id';
import { useMotionSafe } from '../lib/motion';
import { toPgUuid } from '../lib/supabase/repos/shared';
import { useConnectivity } from '../lib/sync/connectivity';
import { useDb } from '../store/db';
import { getLiveRepo, useLiveSession, usePresence } from '../store/live';
import { localLiveRepo } from '../store/live/localLiveRepo';
import { computeRemainingTimeMs, sanitizeDisplayName } from '../store/live/utils';
import type { LivePollChoice, LiveSessionEntity } from '../store/types';
import { showToast } from '../utils/toast';
import {
  cleanJoinCode,
  LiveLeaderboardCard,
  LivePollVoteCard,
  playSoftFeedbackTone,
} from '../components/live/LiveQuizSubcards';
import {
  LiveEndedPodiumView,
  LiveKickedNotice,
  LiveLobbyView,
} from '../components/live/LiveStudentViews';
import { LiveQuestionCard } from '../components/live/LiveQuestionCard';

interface StoredLiveJoin {
  sessionId: string;
  participantId: string;
  code: string;
  displayName: string;
}

export const SiswaLiveScreen: React.FC = () => {
  const { code: routeCode } = useParams<{ code?: string }>();
  const location = useLocation();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { db } = useDb();
  const reduced = useMotionSafe();
  void reduced;
  const connectivity = useConnectivity();

  const isGuestMode = !user;
  const student = useMemo(
    () =>
      user
        ? db.students.find(
            (s) =>
              (user.studentId && s.id === user.studentId) ||
              s.email.toLowerCase() === (user.email || '').toLowerCase()
          ) || db.students[0]
        : null,
    [db.students, user]
  );

  const storageKey = `hanly.live.session.${student?.id || 'guest'}`;

  const [joinCode, setJoinCode] = useState(() => cleanJoinCode(routeCode || ''));
  const [displayName, setDisplayName] = useState(() =>
    student?.name || user?.name ? (student?.name || user?.name || 'Siswa').split(' ')[0] : 'Tamu'
  );
  const [sessionId, setSessionId] = useState<string | null>(() => {
    if (typeof sessionStorage === 'undefined') return null;
    try {
      const raw = sessionStorage.getItem(storageKey);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as StoredLiveJoin;
      if (routeCode && cleanJoinCode(routeCode) && parsed.code !== cleanJoinCode(routeCode)) return null;
      return parsed.sessionId || null;
    } catch {
      return null;
    }
  });
  const [participantId, setParticipantId] = useState<string>(() => {
    if (typeof sessionStorage !== 'undefined') {
      try {
        const raw = sessionStorage.getItem(storageKey);
        if (raw) {
          const parsed = JSON.parse(raw) as StoredLiveJoin;
          if (parsed.participantId) return parsed.participantId;
        }
      } catch {}
    }
    return createUniqueId('lp');
  });
  const [previewSession, setPreviewSession] = useState<LiveSessionEntity | null>(null);
  const [joinError, setJoinError] = useState<{ message: string; requireLogin?: boolean } | null>(null);
  const [soundEnabled, setSoundEnabled] = useState(false);
  const [joining, setJoining] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [tick, setTick] = useState(0);
  const lastSoundRef = useRef<string>('');
  const prevRanksRef = useRef<Record<string, number>>({});
  const lastLbQuestionRef = useRef<number>(-1);

  const { repo, session, leaderboard, loading } = useLiveSession(sessionId);
  usePresence(sessionId, sessionId ? { participantId, displayName, role: 'siswa' } : null);

  useEffect(() => {
    const id = window.setInterval(() => setTick((t) => t + 1), 400);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    if (!session || leaderboard.length === 0) return;
    if (lastLbQuestionRef.current !== session.currentQuestionIndex) {
      const nextPrev: Record<string, number> = {};
      leaderboard.forEach((r) => {
        nextPrev[r.participantId] = r.rank;
      });
      prevRanksRef.current = nextPrev;
      lastLbQuestionRef.current = session.currentQuestionIndex;
    }
  }, [leaderboard, session]);

  useEffect(() => {
    if (routeCode && !sessionId) {
      const cleaned = cleanJoinCode(routeCode);
      setJoinCode(cleaned);
      if (cleaned.length === 6) {
        const primaryRepo = getLiveRepo();
        primaryRepo
          .findSessionByCode(cleaned)
          .catch(() => null)
          .then(async (found) => {
            const resolved =
              found || (primaryRepo !== localLiveRepo ? await localLiveRepo.findSessionByCode(cleaned) : null);
            setPreviewSession(resolved);
            if (resolved && isGuestMode && !resolved.allowGuests) {
              setJoinError({
                message: 'Sesi ini khusus siswa terdaftar. Silakan masuk sebagai Siswa untuk bergabung.',
                requireLogin: true,
              });
            } else {
              setJoinError(null);
            }
          })
          .catch(() => {});
      }
    }
  }, [routeCode, sessionId, isGuestMode]);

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

  const allParticipants = useMemo(
    () => Object.values(session?.participants || {}),
    [session?.participants]
  );
  const activeParticipants = useMemo(
    () => allParticipants.filter((p) => !p.kicked),
    [allParticipants]
  );
  const rawMyParticipant = useMemo(
    () => allParticipants.find((p) => p.id === participantId) || null,
    [allParticipants, participantId]
  );
  const myParticipant = rawMyParticipant && !rawMyParticipant.kicked ? rawMyParticipant : null;
  const isKicked = Boolean(rawMyParticipant?.kicked);

  const joinWithCode = useCallback(
    async (rawCode: string, asGuest = isGuestMode) => {
      const cleanCode = cleanJoinCode(rawCode);
      setJoinCode(cleanCode);
      setJoinError(null);
      if (cleanCode.length < 4) {
        const msg = 'Masukkan kode gabung 6 karakter dari Laoshi.';
        setJoinError({ message: msg });
        return showToast(msg);
      }
      setJoining(true);
      try {
        const liveRepo = getLiveRepo();
        let found = await liveRepo.findSessionByCode(cleanCode).catch(() => null);
        if (!found && liveRepo !== localLiveRepo) {
          found = await localLiveRepo.findSessionByCode(cleanCode).catch(() => null);
        }
        if (!found) {
          const msg = `Kode "${cleanCode}" tidak ditemukan. Periksa kembali kode 6 karakter.`;
          setJoinError({ message: msg });
          return showToast(msg);
        }
        setPreviewSession(found);
        if (found.status === 'ended') {
          const msg = 'Sesi kuis live ini sudah berakhir.';
          setJoinError({ message: msg });
          return showToast(msg);
        }
        if (found.status === 'running' && !found.lateJoin) {
          const msg = 'Sesi sudah dimulai dan Laoshi tidak menerima peserta terlambat.';
          setJoinError({ message: msg });
          return showToast(msg);
        }
        if (isGuestMode && !found.allowGuests) {
          const msg = 'Sesi ini khusus siswa terdaftar. Silakan masuk ke akun Siswa untuk bergabung.';
          setJoinError({ message: msg, requireLogin: true });
          return showToast(msg);
        }
        if (!asGuest && found.classId && student) {
          const cls = db.classes.find(
            (c) => c.id === found.classId || (found.classId ? toPgUuid(c.id) === found.classId : false)
          );
          if (cls && !cls.studentIds.includes(student.id)) {
            const msg = 'Anda belum terdaftar di kelas sasaran sesi Kuis Live ini.';
            setJoinError({ message: msg });
            return showToast(msg);
          }
        }
        const safeName = sanitizeDisplayName(displayName || (asGuest ? 'Tamu' : 'Siswa'));
        const joinRepo = found.id.startsWith('live_') ? localLiveRepo : liveRepo;
        const joined = await joinRepo.joinParticipant({
          sessionId: found.id,
          studentId: asGuest ? undefined : student?.id,
          displayName: safeName,
        });
        setParticipantId(joined.id);
        setSessionId(found.id);
        if (typeof sessionStorage !== 'undefined') {
          const saved: StoredLiveJoin = {
            sessionId: found.id,
            participantId: joined.id,
            code: found.code,
            displayName: safeName,
          };
          sessionStorage.setItem(storageKey, JSON.stringify(saved));
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Gagal bergabung ke sesi Kuis Live.';
        const needLogin = /terdaftar|login|siswa/i.test(msg) && isGuestMode;
        setJoinError({ message: msg, requireLogin: needLogin });
        showToast(msg);
      } finally {
        setJoining(false);
      }
    },
    [db.classes, displayName, isGuestMode, storageKey, student]
  );

  const handleUpdateLobbyName = async (nextName: string) => {
    if (!session) return;
    const safeName = sanitizeDisplayName(nextName);
    setDisplayName(safeName);
    await repo.joinParticipant({
      sessionId: session.id,
      studentId: isGuestMode ? undefined : student?.id,
      displayName: safeName,
    });
    if (typeof sessionStorage !== 'undefined') {
      try {
        const raw = sessionStorage.getItem(storageKey);
        const parsed = raw ? (JSON.parse(raw) as StoredLiveJoin) : null;
        sessionStorage.setItem(
          storageKey,
          JSON.stringify({
            sessionId: session.id,
            participantId: parsed?.participantId || participantId,
            code: session.code,
            displayName: safeName,
          })
        );
      } catch {}
    }
    showToast('Nama tampilan diperbarui.');
  };

  const handleLeaveSession = () => {
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.removeItem(storageKey);
    }
    setSessionId(null);
    navigate(isGuestMode ? '/' : '/siswa');
  };

  const currentQIdx = session?.currentQuestionIndex ?? 0;
  const activeQuestion = questions[currentQIdx];
  const myResponse = Object.values(session?.responses || {}).find(
    (r) => r.participantId === participantId && r.questionIndex === currentQIdx
  );

  const handleAnswer = useCallback(
    async (optIndex: number) => {
      if (!session || !activeQuestion || myResponse || submitting || session.paused || isKicked) return;
      if (optIndex < 0 || optIndex >= activeQuestion.options.length) return;
      setSubmitting(true);
      try {
        await repo.submitResponse({
          sessionId: session.id,
          questionIndex: currentQIdx,
          participantId,
          selectedIndex: optIndex,
          isCorrect: optIndex === activeQuestion.correctIndex,
          questionStartedAtServerMs: session.questionStartedAtServerMs,
          timePerQuestionSec: session.timePerQuestionSec,
          speedBonus: session.speedBonus,
        });
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Gagal mengirim jawaban.');
      } finally {
        setSubmitting(false);
      }
    },
    [activeQuestion, currentQIdx, isKicked, myResponse, participantId, repo, session, submitting]
  );

  useEffect(() => {
    if (session?.status !== 'running' || !activeQuestion || myResponse || session.paused || isKicked) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) {
        return;
      }
      const key = e.key.toUpperCase();
      const map: Record<string, number> = { '1': 0, A: 0, '2': 1, B: 1, '3': 2, C: 2, '4': 3, D: 3 };
      if (key in map && map[key] < activeQuestion.options.length) {
        e.preventDefault();
        void handleAnswer(map[key]);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeQuestion, handleAnswer, isKicked, myResponse, session?.paused, session?.status]);

  useEffect(() => {
    if (soundEnabled && session?.showAnswerReveal && myResponse) {
      const key = `${session.id}-${currentQIdx}`;
      if (lastSoundRef.current !== key) {
        lastSoundRef.current = key;
        playSoftFeedbackTone(myResponse.isCorrect);
      }
    }
  }, [soundEnabled, session?.showAnswerReveal, session?.id, currentQIdx, myResponse]);

  const wrapShell = (content: React.ReactNode) => {
    if (!isGuestMode) return content;
    return (
      <div className="min-h-dvh bg-canvas px-4 py-6">
        <div className="max-w-xl mx-auto mb-4 flex items-center justify-between gap-2 pb-3 border-b border-line">
          <div className="flex items-center gap-2 min-w-0">
            <span className="font-semibold text-sm text-ink truncate">{BRAND.en}</span>
            <Badge tone="neutral">Kuis Live</Badge>
          </div>
          <Button
            size="sm"
            variant="secondary"
            icon="login"
            onClick={() => navigate('/login', { state: { from: location } })}
          >
            Masuk Siswa
          </Button>
        </div>
        {content}
      </div>
    );
  };

  if (sessionId && loading && !session) {
    return wrapShell(
      <Card padding="lg" className="max-w-md mx-auto text-center text-sm text-ink-muted">
        Menghubungkan ke sesi Kuis Live...
      </Card>
    );
  }

  if (!sessionId || !session) {
    return wrapShell(
      <div className="max-w-md mx-auto py-2 space-y-4">
        <PageHeader
          title="Gabung Kuis Live"
          subtitle="Masukkan atau tempel kode 6 karakter dari Laoshi untuk ikut serta."
        />
        {previewSession && (
          <Card padding="sm" className="bg-primary-soft/50 border-primary-border flex items-center justify-between gap-2 text-xs">
            <div className="min-w-0">
              <p className="font-semibold text-ink truncate">{previewSession.quizTitle}</p>
              <p className="text-ink-muted">
                Kode {previewSession.code} · {previewSession.allowGuests ? 'Tamu diizinkan' : 'Khusus siswa kelas'}
              </p>
            </div>
            <Badge tone={previewSession.status === 'running' ? 'success' : 'neutral'}>{previewSession.status}</Badge>
          </Card>
        )}

        <Card padding="md">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void joinWithCode(joinCode, isGuestMode);
            }}
            className="space-y-3.5"
          >
            {joinError && (
              <div className="p-3 rounded-xl bg-danger-soft border border-danger-border text-xs text-ink space-y-2">
                <p className="font-medium text-danger">{joinError.message}</p>
                {joinError.requireLogin && (
                  <Button
                    type="button"
                    size="sm"
                    icon="login"
                    onClick={() => navigate('/login', { state: { from: location } })}
                  >
                    Masuk sebagai Siswa
                  </Button>
                )}
              </div>
            )}

            <div className="space-y-1">
              <label className="text-xs font-medium text-ink" htmlFor="live-join-code">
                Kode Gabung (6 Karakter)
              </label>
              <Input
                id="live-join-code"
                value={joinCode}
                onChange={(e) => {
                  const next = cleanJoinCode(e.target.value);
                  setJoinCode(next);
                  setJoinError(null);
                }}
                onPaste={(e) => {
                  const pasted = e.clipboardData.getData('text');
                  const cleaned = cleanJoinCode(pasted);
                  if (cleaned.length > 0) {
                    e.preventDefault();
                    setJoinCode(cleaned);
                    if (cleaned.length === 6) {
                      void joinWithCode(cleaned, isGuestMode);
                    }
                  }
                }}
                placeholder="Contoh: HSK4AB"
                maxLength={6}
                className="font-mono tracking-widest uppercase text-center text-lg"
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium text-ink" htmlFor="live-display-name">
                Nama Tampilan (Nama Depan)
              </label>
              <Input
                id="live-display-name"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                maxLength={24}
                placeholder={isGuestMode ? 'Nama panggilan tamu' : 'Nama depan Anda'}
              />
            </div>

            <Button type="submit" className="w-full" disabled={joining} icon="login">
              {joining
                ? 'Menghubungkan...'
                : isGuestMode
                ? 'Gabung sebagai Tamu'
                : 'Gabung Sekarang'}
            </Button>
          </form>
        </Card>
      </div>
    );
  }

  if (isKicked) {
    return wrapShell(<LiveKickedNotice isGuestMode={isGuestMode} onExit={handleLeaveSession} />);
  }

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
  const totalQuestionMs = Math.max(1, (session.timePerQuestionSec + (session.extendedSeconds || 0)) * 1000);
  const progressPct = Math.round(((currentQIdx + 1) / Math.max(1, questions.length)) * 100);
  const qAnsweredCount = Object.values(session.responses || {}).filter(
    (r) => r.questionIndex === currentQIdx
  ).length;
  const activePoll = session.activePollId ? session.polls.find((p) => p.id === session.activePollId) : null;
  const myPollVote = activePoll?.votes[participantId];

  return wrapShell(
    <div className="max-w-xl mx-auto space-y-4 pb-20 sm:pb-8" aria-live="polite">
      {connectivity === 'offline' && (
        <div className="p-3 rounded-xl bg-warning-soft border border-warning-border text-xs text-ink flex items-center gap-2">
          <span className="material-symbols-outlined text-[16px] text-warning shrink-0">wifi_off</span>
          <span>Koneksi internet terputus. Sinkronisasi Kuis Live membutuhkan jaringan aktif.</span>
        </div>
      )}

      <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-surface border border-line text-xs">
        <div className="flex items-center gap-2 min-w-0">
          <Badge tone="primary">{session.code}</Badge>
          <span className="font-medium text-ink truncate">{myParticipant?.displayName || displayName}</span>
          {myParticipant?.teamName && <Badge tone="neutral">{myParticipant.teamName}</Badge>}
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setSoundEnabled((v) => !v)}
            className="min-h-[36px] px-2.5 rounded-lg border border-line text-ink-muted inline-flex items-center gap-1 cursor-pointer"
          >
            <span className="material-symbols-outlined text-[16px]">{soundEnabled ? 'volume_up' : 'volume_off'}</span>
            <span className="hidden sm:inline">{soundEnabled ? 'Suara Aktif' : 'Bisukan'}</span>
          </button>
          <button
            type="button"
            onClick={handleLeaveSession}
            className="min-h-[36px] px-2.5 rounded-lg border border-line text-ink-muted hover:text-ink cursor-pointer"
          >
            Keluar
          </button>
        </div>
      </div>

      {session.status === 'lobby' && (
        <LiveLobbyView
          session={session}
          participants={activeParticipants}
          myParticipantId={participantId}
          initialDisplayName={myParticipant?.displayName || displayName}
          onUpdateDisplayName={handleUpdateLobbyName}
        />
      )}

      {session.status === 'running' && activeQuestion && (
        <LiveQuestionCard
          session={session}
          activeQuestion={activeQuestion}
          currentQIdx={currentQIdx}
          totalQuestions={questions.length}
          qAnsweredCount={qAnsweredCount}
          activeParticipantsCount={activeParticipants.length}
          remainMs={remainMs}
          totalQuestionMs={totalQuestionMs}
          progressPct={progressPct}
          myResponse={myResponse}
          submitting={submitting}
          onAnswer={(idx) => void handleAnswer(idx)}
        />
      )}

      {activePoll && (
        <LivePollVoteCard
          poll={activePoll}
          myChoice={myPollVote?.choice as LivePollChoice | undefined}
          onVote={(choice) => repo.submitPollVote(session.id, activePoll.id, participantId, choice)}
        />
      )}

      {session.status === 'running' && session.leaderboardMode === 'top5' && leaderboard.length > 0 && (
        <LiveLeaderboardCard
          rows={leaderboard}
          myParticipantId={participantId}
          prevRanks={prevRanksRef.current}
        />
      )}

      {session.status === 'ended' && (
        <LiveEndedPodiumView
          session={session}
          leaderboard={leaderboard}
          myParticipantId={participantId}
          myParticipant={myParticipant}
          questions={questions}
          responses={session.responses || {}}
          isGuestMode={isGuestMode}
          onExit={handleLeaveSession}
        />
      )}

      {session.status === 'running' && (
        <StickyActionBar className="sm:hidden justify-between text-xs">
          <span className="font-medium text-ink">
            Soal {currentQIdx + 1}/{questions.length || 1}
            {session.timePerQuestionSec > 0 ? ` · ${Math.ceil(remainMs / 1000)} dtk` : ''}
          </span>
          <Badge tone={myResponse ? 'success' : session.paused ? 'warning' : 'neutral'}>
            {myResponse ? 'Terkunci' : session.paused ? 'Dijeda' : 'Pilih jawaban'}
          </Badge>
        </StickyActionBar>
      )}
    </div>
  );
};
