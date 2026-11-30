import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import { useDb, dbActions, filterApprovedStudentQuestions, QuizAnswerValue, getQuestionKind } from '../store/db';
import { useAuth } from '../context/AuthContext';
import {
  ExamExitModal,
  ExamSubmitModal,
  ExamStrokeOrderModal,
} from '../components/exam/ExamModals';
import { ExamIntroView } from '../components/exam/ExamIntroView';
import { ExamPalette, isExamAnswerPresent } from '../components/exam/ExamPalette';
import { ExamQuestionBody } from '../components/exam/ExamQuestionBody';
import { showToast } from '../utils/toast';
import { downloadPrivateFileBlob } from '../lib/supabase/repos/storageRepo';
import { isSupabaseConfigured } from '../lib/supabase/client';
import { Button, Card } from '../components/ui';
import { isAppOnline } from '../lib/sync/connectivity';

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
      (s) => (user?.studentId && s.id === user.studentId) || s.email.toLowerCase() === (user?.email || '').toLowerCase()
    ) || students[0];

  const existingRunningAttempt = attempts.find(
    (a) =>
      targetQuiz &&
      a.quizId === targetQuiz.id &&
      a.studentId === currentStudent.id &&
      a.status === 'berjalan'
  );

  const [hasStarted, setHasStarted] = useState(isPreview || Boolean(existingRunningAttempt));
  const [currentAttemptId, setCurrentAttemptId] = useState<string | null>(
    existingRunningAttempt?.id || null
  );

  const [currentIndex, setCurrentIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<number, QuizAnswerValue>>(
    existingRunningAttempt?.answers || {}
  );
  const [flagged, setFlagged] = useState<number[]>(existingRunningAttempt?.flagged || []);
  const [showPinyin, setShowPinyin] = useState(true);
  const [replayCounts, setReplayCounts] = useState<Record<number, number>>({});
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [secondsRemaining, setSecondsRemaining] = useState<number>(() => {
    if (existingRunningAttempt?.deadlineAt) {
      const diffSec = Math.floor(
        (new Date(existingRunningAttempt.deadlineAt).getTime() - Date.now()) / 1000
      );
      return Math.max(0, diffSec);
    }
    return (targetQuiz?.timeLimitMinutes || 20) * 60;
  });

  const [showExitModal, setShowExitModal] = useState(false);
  const [showSubmitModal, setShowSubmitModal] = useState(false);
  const [showStrokeOrderModal, setShowStrokeOrderModal] = useState(false);
  const [showPaletteSheet, setShowPaletteSheet] = useState(false);

  const confirmSubmitNow = () => {
    if (!isPreview && currentAttemptId && targetQuiz) {
      const timeSpent = targetQuiz.timeLimitMinutes * 60 - secondsRemaining;
      const offline = !isAppOnline() || (typeof navigator !== 'undefined' && navigator.onLine === false);
      dbActions.submitAttempt(currentAttemptId, answers, flagged, Math.max(0, timeSpent), {
        dikerjakanOffline: offline,
      });
      showToast(
        offline
          ? 'Jawaban disimpan offline dan akan disinkronkan saat tersambung.'
          : isSupabaseConfigured
          ? 'Lembar jawaban dikirim untuk dinilai server.'
          : 'Lembar jawaban berhasil dikumpulkan.'
      );
    }
    setShowSubmitModal(false);
    navigate('/siswa/latihan');
  };

  const confirmSubmitRef = useRef(confirmSubmitNow);
  confirmSubmitRef.current = confirmSubmitNow;

  useEffect(() => {
    if (!hasStarted || isPreview) return;
    if (targetQuiz?.timeLimitMinutes === 0) return;

    const interval = setInterval(() => {
      setSecondsRemaining((prev) => {
        if (prev <= 1) {
          clearInterval(interval);
          showToast('Waktu habis. Jawaban otomatis dikumpulkan.');
          confirmSubmitRef.current();
          return 0;
        }
        if (prev === 300) showToast('Waktu pengerjaan tersisa 5 menit.');
        else if (prev === 60) showToast('Peringatan: Waktu tersisa 1 menit.');
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(interval);
  }, [hasStarted, isPreview, targetQuiz?.id]);

  useEffect(() => {
    return () => {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current = null;
      }
    };
  }, [currentIndex]);

  const rawQuestions = targetQuiz?.questions || [];
  const questions = isPreview ? rawQuestions : filterApprovedStudentQuestions(rawQuestions);
  const totalQuestions = questions.length;
  const currentQ = questions[currentIndex] || questions[0];

  const shuffledWordPool = useMemo(() => {
    if (!currentQ || getQuestionKind(currentQ) !== 'arrange_words') return [];
    const words = (currentQ.arrangedWords || []).map((w) => w.trim()).filter(Boolean);
    return deterministicShuffle(words, currentIndex);
  }, [currentQ, currentIndex]);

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
    if (isPreview) {
      setHasStarted(true);
      return;
    }

    const newAttempt = dbActions.createAttempt(targetQuiz.id, currentStudent.id);
    setCurrentAttemptId(newAttempt.id);
    setAnswers({});
    setFlagged([]);
    setSecondsRemaining(targetQuiz.timeLimitMinutes > 0 ? targetQuiz.timeLimitMinutes * 60 : 1200);
    setHasStarted(true);
    showToast('Simulasi ujian dimulai.');
  };

  const updateAnswer = (nextVal: QuizAnswerValue) => {
    const updated = { ...answers, [currentIndex]: nextVal };
    setAnswers(updated);

    if (currentAttemptId && !isPreview) {
      const timeSpent = targetQuiz.timeLimitMinutes * 60 - secondsRemaining;
      dbActions.updateAttemptProgress(currentAttemptId, updated, flagged, Math.max(0, timeSpent));
    }
  };

  const toggleFlag = () => {
    const nextFlagged = flagged.includes(currentIndex)
      ? flagged.filter((i) => i !== currentIndex)
      : [...flagged, currentIndex];
    setFlagged(nextFlagged);

    if (currentAttemptId && !isPreview) {
      const timeSpent = targetQuiz.timeLimitMinutes * 60 - secondsRemaining;
      dbActions.updateAttemptProgress(currentAttemptId, answers, nextFlagged, Math.max(0, timeSpent));
    }
  };

  const handlePlayListeningOrTts = async () => {
    if (!currentQ) return;
    const limit = currentQ.replayLimit ?? 0;
    const used = replayCounts[currentIndex] || 0;
    if (limit > 0 && used >= limit) {
      showToast(`Batas putar audio (${limit}x) untuk soal ini sudah habis.`);
      return;
    }

    setReplayCounts((prev) => ({ ...prev, [currentIndex]: used + 1 }));

    if (currentQ.audioAttachment?.blobKey) {
      try {
        const blob = await downloadPrivateFileBlob(
          currentQ.audioAttachment.blobKey,
          currentQ.audioAttachment.name,
          'materials'
        );
        if (blob) {
          const url = URL.createObjectURL(blob);
          if (audioRef.current) audioRef.current.pause();
          const audio = new Audio(url);
          audioRef.current = audio;
          audio.onended = () => URL.revokeObjectURL(url);
          await audio.play();
          return;
        }
      } catch {}
    }

    const ttsText =
      currentQ.ttsText || currentQ.fullSentenceSpeech || currentQ.sentenceChinese || currentQ.stemHanzi || '';
    if (typeof window !== 'undefined' && 'speechSynthesis' in window && ttsText) {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(ttsText);
      utterance.lang = 'zh-CN';
      utterance.rate = 0.88;
      window.speechSynthesis.speak(utterance);
    } else {
      showToast('Audio belum tersedia pada perangkat ini.');
    }
  };

  const formatTimer = (totalSeconds: number) => {
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = totalSeconds % 60;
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

        <div className="flex items-center gap-1.5 bg-canvas px-3 py-1.5 rounded-lg border border-line shrink-0">
          <span className="material-symbols-outlined text-[16px] text-primary">timer</span>
          <span className="text-xs font-semibold text-ink tabular-nums">
            {targetQuiz.timeLimitMinutes > 0 ? formatTimer(secondsRemaining) : 'Bebas'}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <Button
            size="sm"
            variant="secondary"
            icon="grid_view"
            className="lg:hidden"
            onClick={() => setShowPaletteSheet(true)}
            aria-label="Palet nomor soal"
          >
            <span className="tabular-nums">{answeredCount}/{totalQuestions}</span>
          </Button>

          <Button size="sm" icon="task_alt" onClick={() => setShowSubmitModal(true)}>
            <span className="hidden sm:inline">Kumpulkan</span>
            <span className="sm:hidden">Selesai</span>
          </Button>
        </div>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto p-4 sm:p-6 pb-24 lg:pb-8 space-y-5">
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
                onTogglePinyin={() => setShowPinyin((prev) => !prev)}
                onOpenStrokeOrder={() => setShowStrokeOrderModal(true)}
                onPlayAudio={handlePlayListeningOrTts}
                onConsumeReplay={() =>
                  setReplayCounts((prev) => ({
                    ...prev,
                    [currentIndex]: (prev[currentIndex] || 0) + 1,
                  }))
                }
                onToggleFlag={toggleFlag}
                onUpdateAnswer={updateAnswer}
                onPrev={() => setCurrentIndex(Math.max(0, currentIndex - 1))}
                onNext={() => setCurrentIndex(Math.min(totalQuestions - 1, currentIndex + 1))}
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
            onSelectIndex={setCurrentIndex}
            onCloseSheet={() => setShowPaletteSheet(false)}
          />
        </div>
      </main>

      <div className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-surface border-t border-line px-4 py-2.5 pb-safe flex items-center justify-between gap-2">
        <Button
          size="sm"
          variant="secondary"
          icon="chevron_left"
          disabled={currentIndex === 0}
          onClick={() => setCurrentIndex(Math.max(0, currentIndex - 1))}
        >
          Sebelumnya
        </Button>

        <button
          type="button"
          onClick={() => setShowPaletteSheet(true)}
          className="min-h-[44px] px-3 rounded-lg text-xs font-semibold text-primary tabular-nums cursor-pointer"
        >
          {currentIndex + 1} / {totalQuestions}
        </button>

        {currentIndex === totalQuestions - 1 ? (
          <Button size="sm" icon="task_alt" onClick={() => setShowSubmitModal(true)}>
            Kumpulkan
          </Button>
        ) : (
          <Button
            size="sm"
            onClick={() => setCurrentIndex(Math.min(totalQuestions - 1, currentIndex + 1))}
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
        character={currentQ?.options?.[0]?.text?.charAt(0) || currentQ?.stemHanzi?.charAt(0) || '字'}
        onClose={() => setShowStrokeOrderModal(false)}
      />
    </div>
  );
};
