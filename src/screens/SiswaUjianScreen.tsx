import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  dbActions,
  getGradableQuestions,
  getQuestionKind,
  QuizAnswerValue,
  useDb,
} from '../store/db';
import { useAuth } from '../context/AuthContext';
import {
  ExamExitModal,
  ExamStrokeOrderModal,
  ExamSubmitModal,
} from '../components/exam/ExamModals';
import { ExamIntroView } from '../components/exam/ExamIntroView';
import { ExamPalette, isExamAnswerPresent } from '../components/exam/ExamPalette';
import { ExamQuestionBody } from '../components/exam/ExamQuestionBody';
import { showToast } from '../utils/toast';
import {
  connectElementToBoostedAudio,
  getSpeechTextForQuestion,
  speakChineseText,
  stopChineseAudio,
} from '../utils/chineseAudio';
import { downloadPrivateFileBlob } from '../lib/supabase/repos/storageRepo';
import { isSupabaseConfigured } from '../lib/supabase/client';
import { Button, Card } from '../components/ui';
import { isAppOnline } from '../lib/sync/connectivity';

const EXAM_IDX_PREFIX = 'hanly.exam_idx.';

function getSavedAttemptIndex(attemptId: string | null, totalQuestions: number): number {
  if (!attemptId || typeof window === 'undefined') return 0;
  try {
    const raw = window.localStorage.getItem(`${EXAM_IDX_PREFIX}${attemptId}`);
    if (!raw) return 0;
    const parsed = parseInt(raw, 10);
    if (!Number.isFinite(parsed) || parsed < 0) return 0;
    return totalQuestions > 0 ? Math.min(parsed, totalQuestions - 1) : parsed;
  } catch {
    return 0;
  }
}

function saveAttemptIndex(attemptId: string | null, idx: number): void {
  if (!attemptId || typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(`${EXAM_IDX_PREFIX}${attemptId}`, String(Math.max(0, idx)));
  } catch {}
}

function clearSavedAttemptIndex(attemptId: string | null): void {
  if (!attemptId || typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(`${EXAM_IDX_PREFIX}${attemptId}`);
  } catch {}
}

function deterministicShuffle(words: string[], seedIdx: number): string[] {
  const arr = [...words];
  let seed = (seedIdx + 1) * 9301 + 49297;
  for (let i = arr.length - 1; i > 0; i--) {
    seed = (seed * 9301 + 49297) % 233280;
    const j = seed % (i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  if (arr.join(' ') === words.join(' ') && arr.length > 1) {
    [arr[0], arr[arr.length - 1]] = [arr[arr.length - 1], arr[0]];
  }
  return arr;
}

function computeRemainingSecondsFromDeadline(deadlineAt?: string | null): number {
  if (!deadlineAt) return 0;
  const deadlineMs = new Date(deadlineAt).getTime();
  if (!Number.isFinite(deadlineMs)) return 0;
  return Math.max(0, Math.floor((deadlineMs - Date.now()) / 1000));
}

function computeElapsedSecondsFromStart(startedAt?: string | null): number {
  if (!startedAt) return 0;
  const startedMs = new Date(startedAt).getTime();
  if (!Number.isFinite(startedMs)) return 0;
  return Math.max(0, Math.floor((Date.now() - startedMs) / 1000));
}

export const SiswaUjianScreen: React.FC = () => {
  const { quizId } = useParams<{ quizId?: string }>();
  const [searchParams] = useSearchParams();
  const isPreview = searchParams.get('preview') === 'true';

  const { user } = useAuth();
  const { db } = useDb();
  const quizzes = db.quizzes;
  const attempts = db.attempts;
  const students = db.students;
  const navigate = useNavigate();

  const targetQuiz = quizId ? quizzes.find((q) => q.id === quizId) : quizzes[0];
  const currentStudent =
    students.find(
      (s) =>
        (user?.studentId && s.id === user.studentId) ||
        s.email.toLowerCase() === (user?.email || '').toLowerCase()
    ) || students[0];
  const studentIdForAttempt = currentStudent?.id || user?.studentId || user?.id || 'siswa-1';

  const existingRunningAttempt = attempts.find(
    (a) =>
      targetQuiz &&
      a.quizId === targetQuiz.id &&
      a.studentId === studentIdForAttempt &&
      a.status === 'berjalan'
  );

  const rawQuestions = useMemo(() => targetQuiz?.questions || [], [targetQuiz?.questions]);
  const questions = useMemo(
    () => (isPreview ? rawQuestions : getGradableQuestions(rawQuestions)),
    [isPreview, rawQuestions]
  );
  const totalQuestions = questions.length;

  const [hasStarted, setHasStarted] = useState(isPreview || Boolean(existingRunningAttempt));
  const [currentAttemptId, setCurrentAttemptId] = useState<string | null>(
    existingRunningAttempt?.id || null
  );
  const [activeDeadlineAt, setActiveDeadlineAt] = useState<string | null>(
    existingRunningAttempt?.deadlineAt || null
  );
  const [activeStartedAt, setActiveStartedAt] = useState<string | null>(
    existingRunningAttempt?.startedAt || null
  );

  const [currentIndex, setCurrentIndex] = useState<number>(() =>
    getSavedAttemptIndex(existingRunningAttempt?.id || null, totalQuestions)
  );
  const [answers, setAnswers] = useState<Record<number, QuizAnswerValue>>(
    existingRunningAttempt?.answers || {}
  );
  const [flagged, setFlagged] = useState<number[]>(existingRunningAttempt?.flagged || []);
  const [showPinyin, setShowPinyin] = useState(true);
  const [replayCounts, setReplayCounts] = useState<Record<number, number>>({});
  const [audioStatus, setAudioStatus] = useState<'idle' | 'loading' | 'playing'>('idle');
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const activeObjectUrlRef = useRef<string | null>(null);

  const timeLimitMinutes = targetQuiz?.timeLimitMinutes ?? 20;
  const isUnlimitedTime = timeLimitMinutes === 0;

  const [secondsRemaining, setSecondsRemaining] = useState<number>(() => {
    if (isUnlimitedTime) return 0;
    if (existingRunningAttempt?.deadlineAt) {
      return computeRemainingSecondsFromDeadline(existingRunningAttempt.deadlineAt);
    }
    return timeLimitMinutes * 60;
  });

  const [showExitModal, setShowExitModal] = useState(false);
  const [showSubmitModal, setShowSubmitModal] = useState(false);
  const [showStrokeOrderModal, setShowStrokeOrderModal] = useState(false);
  const [showPaletteSheet, setShowPaletteSheet] = useState(false);

  const submittedRef = useRef(false);
  const warn5MinShownRef = useRef(false);
  const warn1MinShownRef = useRef(false);
  const debounceTimerRef = useRef<number | null>(null);
  const dirtyPendingSaveRef = useRef(false);
  const latestAnswersRef = useRef(answers);
  const latestFlaggedRef = useRef(flagged);
  latestAnswersRef.current = answers;
  latestFlaggedRef.current = flagged;

  const stopAllAudio = useCallback(() => {
    stopChineseAudio();
    if (audioRef.current) {
      try {
        audioRef.current.pause();
        audioRef.current.currentTime = 0;
      } catch {}
      audioRef.current = null;
    }
    if (activeObjectUrlRef.current) {
      URL.revokeObjectURL(activeObjectUrlRef.current);
      activeObjectUrlRef.current = null;
    }
    setAudioStatus('idle');
  }, []);

  const getElapsedSec = useCallback(() => {
    if (activeStartedAt) {
      return computeElapsedSecondsFromStart(activeStartedAt);
    }
    if (!isUnlimitedTime) {
      return Math.max(0, timeLimitMinutes * 60 - secondsRemaining);
    }
    return 0;
  }, [activeStartedAt, isUnlimitedTime, secondsRemaining, timeLimitMinutes]);

  const flushPendingProgress = useCallback(() => {
    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    if (!dirtyPendingSaveRef.current) return;
    dirtyPendingSaveRef.current = false;
    if (currentAttemptId && !isPreview && !submittedRef.current) {
      dbActions.updateAttemptProgress(
        currentAttemptId,
        latestAnswersRef.current,
        latestFlaggedRef.current,
        getElapsedSec()
      );
    }
  }, [currentAttemptId, getElapsedSec, isPreview]);

  const confirmSubmitNow = useCallback(() => {
    if (submittedRef.current) return;
    stopAllAudio();
    flushPendingProgress();
    submittedRef.current = true;

    const targetAttemptId = currentAttemptId;
    if (!isPreview && targetAttemptId && targetQuiz) {
      const timeSpent = getElapsedSec();
      const offline =
        !isAppOnline() || (typeof navigator !== 'undefined' && navigator.onLine === false);
      dbActions.submitAttempt(
        targetAttemptId,
        latestAnswersRef.current,
        latestFlaggedRef.current,
        timeSpent,
        { dikerjakanOffline: offline }
      );
      clearSavedAttemptIndex(targetAttemptId);
      showToast(
        offline
          ? 'Jawaban disimpan offline dan akan disinkronkan saat tersambung.'
          : isSupabaseConfigured
          ? 'Lembar jawaban dikirim untuk dinilai server.'
          : 'Lembar jawaban berhasil dikumpulkan.'
      );
    }
    setShowSubmitModal(false);
    setShowExitModal(false);
    navigate(
      !isPreview && targetAttemptId
        ? `/siswa/latihan?attemptId=${encodeURIComponent(targetAttemptId)}`
        : '/siswa/latihan'
    );
  }, [
    currentAttemptId,
    flushPendingProgress,
    getElapsedSec,
    isPreview,
    navigate,
    stopAllAudio,
    targetQuiz,
  ]);

  const confirmSubmitRef = useRef(confirmSubmitNow);
  confirmSubmitRef.current = confirmSubmitNow;

  // Persist active question index per attempt and restore if resuming
  useEffect(() => {
    if (!hasStarted || isPreview || !currentAttemptId) return;
    saveAttemptIndex(currentAttemptId, currentIndex);
  }, [currentAttemptId, currentIndex, hasStarted, isPreview]);

  // Recalculate timer strictly from attempt.deadlineAt (including visibilitychange / focus)
  useEffect(() => {
    if (!hasStarted || isPreview || isUnlimitedTime || !activeDeadlineAt) return;

    const tick = () => {
      if (submittedRef.current) return;
      const next = computeRemainingSecondsFromDeadline(activeDeadlineAt);
      setSecondsRemaining(next);
      if (next <= 0) {
        showToast('Waktu habis. Jawaban otomatis dikumpulkan.');
        confirmSubmitRef.current();
        return;
      }
      if (next <= 300 && next > 60 && !warn5MinShownRef.current) {
        warn5MinShownRef.current = true;
        showToast('Waktu pengerjaan tersisa 5 menit.');
      } else if (next <= 60 && !warn1MinShownRef.current) {
        warn1MinShownRef.current = true;
        showToast('Peringatan: Waktu tersisa 1 menit.');
      }
    };

    tick();
    const interval = window.setInterval(tick, 1000);
    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        tick();
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);
    window.addEventListener('focus', handleVisibilityOrFocus);

    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
      window.removeEventListener('focus', handleVisibilityOrFocus);
    };
  }, [activeDeadlineAt, hasStarted, isPreview, isUnlimitedTime]);

  // Flush unsaved debounced progress & warn before closing/refreshing active attempt
  useEffect(() => {
    if (!hasStarted || isPreview) return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      flushPendingProgress();
      if (!submittedRef.current) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
      flushPendingProgress();
    };
  }, [flushPendingProgress, hasStarted, isPreview]);

  // Stop audio whenever switching questions or leaving screen
  useEffect(() => {
    return () => {
      stopAllAudio();
    };
  }, [currentIndex, stopAllAudio]);

  const currentQ = questions[currentIndex] || questions[0];

  const shuffledWordPool = useMemo(() => {
    if (!currentQ || getQuestionKind(currentQ) !== 'arrange_words') return [];
    const words = (currentQ.arrangedWords || []).map((w) => w.trim()).filter(Boolean);
    return deterministicShuffle(words, currentIndex);
  }, [currentQ, currentIndex]);

  const goToIndex = useCallback(
    (nextIdx: number) => {
      const clamped = Math.max(0, Math.min(Math.max(0, totalQuestions - 1), nextIdx));
      if (clamped === currentIndex) return;
      stopAllAudio();
      flushPendingProgress();
      setCurrentIndex(clamped);
    },
    [currentIndex, flushPendingProgress, stopAllAudio, totalQuestions]
  );

  // Left/Right arrow keyboard navigation (disabled while typing inside input/textarea or modal open)
  useEffect(() => {
    if (!hasStarted) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (showExitModal || showSubmitModal || showStrokeOrderModal || showPaletteSheet) return;
      const target = e.target as HTMLElement | null;
      if (target) {
        const tag = target.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable) {
          return;
        }
      }
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        goToIndex(currentIndex - 1);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        goToIndex(currentIndex + 1);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    currentIndex,
    goToIndex,
    hasStarted,
    showExitModal,
    showPaletteSheet,
    showStrokeOrderModal,
    showSubmitModal,
  ]);

  if (!targetQuiz) {
    return (
      <div className="min-h-dvh bg-canvas flex items-center justify-center p-4">
        <Card padding="lg" className="text-center space-y-3 max-w-md w-full">
          <h2 className="text-lg font-semibold text-ink">Paket Kuis Tidak Ditemukan</h2>
          <Button onClick={() => navigate('/siswa/latihan')}>Kembali ke Latihan</Button>
        </Card>
      </div>
    );
  }

  const handleStartExam = () => {
    submittedRef.current = false;
    if (isPreview) {
      setHasStarted(true);
      return;
    }

    const newAttempt = dbActions.createAttempt(targetQuiz.id, studentIdForAttempt);
    setCurrentAttemptId(newAttempt.id);
    setActiveDeadlineAt(newAttempt.deadlineAt || null);
    setActiveStartedAt(newAttempt.startedAt);
    setCurrentIndex(0);
    setAnswers({});
    setFlagged([]);
    setSecondsRemaining(
      isUnlimitedTime ? 0 : computeRemainingSecondsFromDeadline(newAttempt.deadlineAt)
    );
    setHasStarted(true);
    showToast('Simulasi ujian dimulai.');
  };

  const updateAnswer = (nextVal: QuizAnswerValue) => {
    const updated = { ...answers, [currentIndex]: nextVal };
    latestAnswersRef.current = updated;
    setAnswers(updated);

    if (!currentAttemptId || isPreview) return;

    const kind = currentQ ? getQuestionKind(currentQ) : 'multiple_choice';
    if (kind === 'pinyin_type') {
      dirtyPendingSaveRef.current = true;
      if (debounceTimerRef.current !== null) {
        window.clearTimeout(debounceTimerRef.current);
      }
      debounceTimerRef.current = window.setTimeout(() => {
        debounceTimerRef.current = null;
        dirtyPendingSaveRef.current = false;
        if (!submittedRef.current && currentAttemptId) {
          dbActions.updateAttemptProgress(
            currentAttemptId,
            latestAnswersRef.current,
            latestFlaggedRef.current,
            getElapsedSec()
          );
        }
      }, 600);
    } else {
      if (debounceTimerRef.current !== null) {
        window.clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
      dirtyPendingSaveRef.current = false;
      dbActions.updateAttemptProgress(currentAttemptId, updated, flagged, getElapsedSec());
    }
  };

  const toggleFlag = () => {
    const nextFlagged = flagged.includes(currentIndex)
      ? flagged.filter((i) => i !== currentIndex)
      : [...flagged, currentIndex];
    latestFlaggedRef.current = nextFlagged;
    setFlagged(nextFlagged);

    if (currentAttemptId && !isPreview) {
      if (debounceTimerRef.current !== null) {
        window.clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
      dirtyPendingSaveRef.current = false;
      dbActions.updateAttemptProgress(currentAttemptId, answers, nextFlagged, getElapsedSec());
    }
  };

  const handlePlayListeningOrTts = async () => {
    if (!currentQ) return;
    if (audioStatus === 'playing') {
      stopAllAudio();
      return;
    }

    const limit = currentQ.replayLimit ?? 0;
    const used = replayCounts[currentIndex] || 0;
    if (limit > 0 && used >= limit) {
      showToast(`Batas putar audio (${limit}x) untuk soal ini sudah habis.`);
      return;
    }

    const ttsText = getSpeechTextForQuestion(currentQ, 'exam') || '';
    if (!ttsText && !currentQ.audioAttachment?.blobKey) {
      return;
    }

    setReplayCounts((prev) => ({ ...prev, [currentIndex]: used + 1 }));

    if (currentQ.audioAttachment?.blobKey) {
      setAudioStatus('loading');
      try {
        const blob = await downloadPrivateFileBlob(
          currentQ.audioAttachment.blobKey,
          currentQ.audioAttachment.name,
          'materials'
        );
        if (blob) {
          const url = URL.createObjectURL(blob);
          stopAllAudio();
          activeObjectUrlRef.current = url;
          const audio = new Audio(url);
          connectElementToBoostedAudio(audio);
          audioRef.current = audio;
          audio.onplay = () => setAudioStatus('playing');
          audio.onended = () => stopAllAudio();
          audio.onerror = () => stopAllAudio();
          await audio.play();
          setAudioStatus('playing');
          return;
        }
      } catch {
        setAudioStatus('idle');
      }
    }

    if (ttsText) {
      setAudioStatus('loading');
      await speakChineseText(ttsText, {
        rate: 0.9,
        onStart: () => setAudioStatus('playing'),
        onEnd: () => setAudioStatus('idle'),
        onError: () => setAudioStatus('idle'),
      });
    } else {
      setAudioStatus('idle');
      showToast('Audio belum tersedia pada perangkat ini.');
    }
  };

  const formatTimer = (totalSeconds: number) => {
    const hrs = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = totalSeconds % 60;
    if (hrs > 0) {
      return `${hrs}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
    }
    return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  };

  const answeredCount = questions.filter((_, idx) => isExamAnswerPresent(answers[idx])).length;
  const unansweredCount = totalQuestions - answeredCount;

  if (!hasStarted) {
    return (
      <ExamIntroView
        quiz={targetQuiz}
        totalQuestions={totalQuestions}
        onStart={handleStartExam}
        onBack={() => navigate('/siswa/latihan')}
      />
    );
  }

  return (
    <div className="min-h-dvh bg-canvas text-ink flex flex-col font-sans select-none">
      <header className="sticky top-0 z-40 bg-surface border-b border-line pt-safe px-3 sm:px-6 py-2 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Button
            size="sm"
            variant="secondary"
            icon="logout"
            onClick={() => setShowExitModal(true)}
            aria-label="Keluar simulasi"
          >
            <span className="hidden sm:inline">Keluar</span>
          </Button>

          <div className="hidden sm:block border-l border-line pl-3 min-w-0">
            <h2 className="font-semibold text-xs text-ink truncate max-w-xs">{targetQuiz.title}</h2>
            <p className="text-xs text-ink-muted">{targetQuiz.hskLevel}</p>
          </div>
        </div>

        {!isUnlimitedTime && (
          <div className="flex items-center gap-1.5 bg-canvas px-3 py-1.5 rounded-lg border border-line shrink-0">
            <span className="material-symbols-outlined text-[16px] text-primary">timer</span>
            <span className="text-xs font-semibold text-ink tabular-nums">
              {formatTimer(secondsRemaining)}
            </span>
          </div>
        )}

        <div className="flex items-center gap-1.5 shrink-0">
          <Button
            size="sm"
            variant="secondary"
            icon="grid_view"
            className="lg:hidden"
            onClick={() => setShowPaletteSheet(true)}
            aria-label="Palet nomor soal"
          >
            <span className="tabular-nums">
              {answeredCount}/{totalQuestions}
            </span>
          </Button>

          <Button size="sm" icon="task_alt" onClick={() => setShowSubmitModal(true)}>
            <span className="hidden sm:inline">Kumpulkan</span>
            <span className="sm:hidden">Selesai</span>
          </Button>
        </div>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto p-4 sm:p-6 pb-28 lg:pb-8 space-y-5">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <div className="lg:col-span-2 space-y-4">
            {currentQ && (
              <ExamQuestionBody
                question={currentQ}
                currentIndex={currentIndex}
                totalQuestions={totalQuestions}
                answer={answers[currentIndex]}
                isFlagged={flagged.includes(currentIndex)}
                showPinyin={showPinyin}
                usedReplay={replayCounts[currentIndex] || 0}
                shuffledWordPool={shuffledWordPool}
                audioStatus={audioStatus}
                onTogglePinyin={() => setShowPinyin((prev) => !prev)}
                onOpenStrokeOrder={() => setShowStrokeOrderModal(true)}
                onPlayAudio={handlePlayListeningOrTts}
                onStopAudio={stopAllAudio}
                onConsumeReplay={() =>
                  setReplayCounts((prev) => ({
                    ...prev,
                    [currentIndex]: (prev[currentIndex] || 0) + 1,
                  }))
                }
                onToggleFlag={toggleFlag}
                onUpdateAnswer={updateAnswer}
                onPrev={() => goToIndex(currentIndex - 1)}
                onNext={() => goToIndex(currentIndex + 1)}
              />
            )}
          </div>

          <ExamPalette
            questions={questions}
            answers={answers}
            flagged={flagged}
            currentIndex={currentIndex}
            answeredCount={answeredCount}
            showSheet={showPaletteSheet}
            onSelectIndex={goToIndex}
            onCloseSheet={() => setShowPaletteSheet(false)}
          />
        </div>
      </main>

      <div className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-surface border-t border-line px-4 py-2.5 pb-safe flex items-center justify-between gap-2">
        <Button
          size="md"
          variant="secondary"
          icon="chevron_left"
          disabled={currentIndex === 0}
          onClick={() => goToIndex(currentIndex - 1)}
          className="min-h-[44px]"
        >
          Sebelumnya
        </Button>

        <button
          type="button"
          onClick={() => setShowPaletteSheet(true)}
          aria-label="Buka palet nomor soal"
          className="min-h-[44px] px-3 rounded-lg text-xs font-semibold text-primary tabular-nums cursor-pointer"
        >
          {currentIndex + 1} / {totalQuestions}
        </button>

        {currentIndex === totalQuestions - 1 ? (
          <Button
            size="md"
            icon="task_alt"
            onClick={() => setShowSubmitModal(true)}
            className="min-h-[44px]"
          >
            Kumpulkan
          </Button>
        ) : (
          <Button
            size="md"
            onClick={() => goToIndex(currentIndex + 1)}
            className="min-h-[44px]"
          >
            Berikutnya
          </Button>
        )}
      </div>

      <ExamExitModal
        isOpen={showExitModal}
        answeredCount={answeredCount}
        totalQuestions={totalQuestions}
        allowExitResume={targetQuiz.allowExitResume}
        onClose={() => setShowExitModal(false)}
        onSaveAndExit={() => {
          flushPendingProgress();
          stopAllAudio();
          showToast('Progres tersimpan. Timer tetap berjalan.');
          navigate('/siswa/latihan');
        }}
        onSubmitNow={confirmSubmitNow}
      />

      <ExamSubmitModal
        isOpen={showSubmitModal}
        answeredCount={answeredCount}
        unansweredCount={unansweredCount}
        flaggedCount={flagged.length}
        onClose={() => setShowSubmitModal(false)}
        onConfirmSubmit={confirmSubmitNow}
      />

      <ExamStrokeOrderModal
        isOpen={showStrokeOrderModal}
        character={
          currentQ?.options?.[0]?.text?.charAt(0) || currentQ?.stemHanzi?.charAt(0) || '字'
        }
        onClose={() => setShowStrokeOrderModal(false)}
      />
    </div>
  );
};
