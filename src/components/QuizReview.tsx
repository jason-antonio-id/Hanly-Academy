import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AttemptEntity,
  computeQuizScore,
  FlashcardType,
  formatStudentAnswerLabel,
  getAttemptVisibility,
  getQuestionCorrectLabel,
  getQuestionKind,
  getQuizUnapprovedAiQuestions,
  GradeAttemptOptions,
  isQuestionAnswerCorrect,
  MessageQuestionContext,
  QuestionGradeOverride,
  QuizEntity,
  StudentEntity,
  useDb,
} from '../store/db';
import { showToast } from '../utils/toast';
import { getSpeechTextForQuestion, speakChineseText } from '../utils/chineseAudio';
import { ListeningAudioPlayer } from './exam/ListeningAudioPlayer';
import { QuizReviewHero } from './quiz/QuizReviewHero';
import { QuizReviewSaveModal } from './quiz/QuizReviewSaveModal';
import { TeacherGradeEditor } from './quiz/TeacherGradeEditor';
import { Badge, Button, Card } from './ui';
import { ScrollChips } from './mobile/ActionBars';
import { XiaoBaoFab } from './ai/XiaoBaoFab';
import {
  getRawAnswer,
  isAnswerPresent,
  isQuestionKeyReady,
  resolveReviewQuestions,
} from './quiz/quizReviewHelpers';
import { usePersistentDraft } from '../hooks/usePersistentDraft';

interface TeacherGradeDraft {
  feedbackInput: string;
  draftScore: number;
  draftPercentage: number;
  draftOverrides: Record<number, QuestionGradeOverride>;
  adjustmentReason: string;
}

interface QuizReviewProps {
  quiz: QuizEntity;
  attempt: AttemptEntity;
  student?: StudentEntity;
  userRole: 'siswa' | 'guru';
  onBack?: () => void;
  onGradeSubmit?: (feedback: string, options?: GradeAttemptOptions, releaseToStudent?: boolean) => void;
}

export const QuizReview: React.FC<QuizReviewProps> = ({
  quiz,
  attempt,
  student,
  userRole,
  onBack,
  onGradeSubmit,
}) => {
  const navigate = useNavigate();
  const { db } = useDb();
  const teacherName = db.teacherProfile?.name || 'Pengajar';
  const teacherRole = db.teacherProfile?.titleRole || 'Pengajar Mandarin';
  const [filterMode, setFilterMode] = useState<'semua' | 'benar' | 'salah' | 'ragu'>('semua');
  const [activeQuestionIdx, setActiveQuestionIdx] = useState(0);
  const teacherId = db.teacherProfile?.id || 'guru';
  const [gradeDraft, setGradeDraft, { clearDraft: clearGradeDraft }] =
    usePersistentDraft<TeacherGradeDraft | null>(
      `quiz-grade:${attempt.id}`,
      null,
      { userId: teacherId, enabled: userRole === 'guru' }
    );

  const feedbackInput = gradeDraft?.feedbackInput ?? attempt.feedback ?? '';
  const draftScore = gradeDraft?.draftScore ?? attempt.score;
  const draftPercentage = gradeDraft?.draftPercentage ?? attempt.percentage;
  const draftOverrides = gradeDraft?.draftOverrides ?? attempt.questionOverrides ?? {};
  const adjustmentReason = gradeDraft?.adjustmentReason ?? attempt.manualAdjustment?.reason ?? '';

  const updateGradeDraft = (patch: Partial<TeacherGradeDraft>) => {
    setGradeDraft((prev) => ({
      feedbackInput: prev?.feedbackInput ?? attempt.feedback ?? '',
      draftScore: prev?.draftScore ?? attempt.score,
      draftPercentage: prev?.draftPercentage ?? attempt.percentage,
      draftOverrides: prev?.draftOverrides ?? attempt.questionOverrides ?? {},
      adjustmentReason: prev?.adjustmentReason ?? attempt.manualAdjustment?.reason ?? '',
      ...patch,
    }));
  };

  const setFeedbackInput = (v: string) => updateGradeDraft({ feedbackInput: v });
  const setAdjustmentReason = (v: string) => updateGradeDraft({ adjustmentReason: v });
  const [saveFlashcardType, setSaveFlashcardType] = useState<FlashcardType | null>(null);

  const visibility =
    userRole === 'guru'
      ? { canSeeScore: true, canSeeReview: true }
      : getAttemptVisibility(attempt, quiz);

  const questions = useMemo(
    () => resolveReviewQuestions(quiz.questions || [], userRole, attempt.revealedKeys),
    [quiz.questions, userRole, attempt.revealedKeys]
  );
  const totalQuestions = questions.length;
  const unapprovedDraftCount = useMemo(
    () => (userRole === 'guru' ? getQuizUnapprovedAiQuestions(quiz.questions || []).length : 0),
    [quiz.questions, userRole]
  );

  const autoResult = useMemo(
    () => computeQuizScore({ questions }, attempt.answers || {}),
    [questions, attempt.answers]
  );
  const maxPoints = autoResult.totalPoints || 100;

  const activeOverrides = userRole === 'guru' ? draftOverrides : attempt.questionOverrides;

  const getQKeyReady = (idx: number) =>
    userRole === 'guru' || isQuestionKeyReady(questions[idx], idx, attempt.revealedKeys);
  const isAttemptGraded = attempt.status === 'dinilai';
  const isGradedPerfect = isAttemptGraded && attempt.percentage === 100;

  const getIsQuestionOutcomeKnown = (idx: number) => {
    if (activeOverrides?.[idx]) return true;
    if (getQKeyReady(idx)) return true;
    return isGradedPerfect && isAnswerPresent(getRawAnswer(attempt.answers, idx));
  };

  const getAutoCorrect = (idx: number) => {
    const q = questions[idx];
    if (!q) return false;
    return isQuestionAnswerCorrect(q, getRawAnswer(attempt.answers, idx));
  };

  const getIsQuestionCorrect = (idx: number) => {
    const override = activeOverrides?.[idx];
    if (override) return override.isCorrect;
    if (getQKeyReady(idx)) return getAutoCorrect(idx);
    if (isGradedPerfect && isAnswerPresent(getRawAnswer(attempt.answers, idx))) return true;
    return false;
  };

  const autoCorrectCount = questions.filter((_, idx) => getAutoCorrect(idx)).length;
  const allOutcomesKnown =
    totalQuestions > 0 && questions.every((_, idx) => getIsQuestionOutcomeKnown(idx));
  const correctCount = questions.filter((_, idx) => getIsQuestionCorrect(idx)).length;
  const wrongCount = questions.filter(
    (_, idx) => getIsQuestionOutcomeKnown(idx) && !getIsQuestionCorrect(idx)
  ).length;
  const isAllCorrectSummary =
    totalQuestions > 0 &&
    (correctCount === totalQuestions || (isGradedPerfect && wrongCount === 0));

  const overrideCount = Object.keys(draftOverrides).length;
  const isManuallyModified =
    overrideCount > 0 ||
    draftScore !== autoResult.score ||
    draftPercentage !== autoResult.percentage ||
    Boolean(adjustmentReason.trim());

  const handlePercentageEdit = (nextPct: number) => {
    updateGradeDraft({
      draftPercentage: nextPct,
      draftScore: Math.round((nextPct / 100) * maxPoints),
    });
  };

  const handleScoreEdit = (nextScore: number) => {
    updateGradeDraft({
      draftScore: nextScore,
      draftPercentage: maxPoints > 0 ? Math.min(100, Math.round((nextScore / maxPoints) * 100)) : 0,
    });
  };

  const handleToggleQuestionOverride = (qIdx: number) => {
    const autoCorrect = getAutoCorrect(qIdx);
    const currentEffective = getIsQuestionCorrect(qIdx);
    const nextCorrect = !currentEffective;
    const nextMap = { ...draftOverrides };
    if (nextCorrect === autoCorrect) {
      delete nextMap[qIdx];
    } else {
      nextMap[qIdx] = { isCorrect: nextCorrect };
    }
    const recalc = computeQuizScore({ questions }, attempt.answers || {}, nextMap);
    updateGradeDraft({
      draftOverrides: nextMap,
      draftScore: recalc.score,
      draftPercentage: recalc.percentage,
    });
  };

  const handleResetDraftToAuto = () => {
    clearGradeDraft();
    showToast('Nilai draf dikembalikan ke hitungan otomatis sistem.');
  };

  const handleCommitGrade = (releaseToStudent: boolean) => {
    if (!onGradeSubmit) return;
    const shouldReset =
      overrideCount === 0 &&
      draftScore === autoResult.score &&
      draftPercentage === autoResult.percentage &&
      !adjustmentReason.trim();

    onGradeSubmit(
      feedbackInput || `Sudah diperiksa oleh ${teacherName}`,
      {
        score: draftScore,
        percentage: draftPercentage,
        questionOverrides: draftOverrides,
        adjustmentReason: adjustmentReason.trim() || undefined,
        resetToAuto: shouldReset,
      },
      releaseToStudent
    );
    clearGradeDraft();
  };

  const handlePlayAudio = (ttsText: string) => {
    void speakChineseText(ttsText, { rate: 0.9 });
  };

  const safeIdx = totalQuestions > 0 ? Math.min(activeQuestionIdx, totalQuestions - 1) : 0;
  const currentQ = questions[safeIdx];
  const currentUserAnswer = getRawAnswer(attempt.answers, safeIdx);
  const hasAnswered = isAnswerPresent(currentUserAnswer);
  const keyReady = getQKeyReady(safeIdx);
  const outcomeKnown = getIsQuestionOutcomeKnown(safeIdx);
  const isCurrentCorrect = currentQ && outcomeKnown ? getIsQuestionCorrect(safeIdx) : false;
  const isCurrentOverridden = Boolean(activeOverrides?.[safeIdx]);
  const currentPoints = currentQ?.points ?? 10;
  const qKind = currentQ ? getQuestionKind(currentQ) : 'multiple_choice';
  const rawCorrectIndex = Number(currentQ?.correctIndex ?? -1);
  const correctIndex =
    rawCorrectIndex >= 0
      ? rawCorrectIndex
      : isGradedPerfect && isCurrentCorrect && typeof currentUserAnswer === 'number'
      ? currentUserAnswer
      : -1;
  const reviewSpeechText = currentQ ? getSpeechTextForQuestion(currentQ, 'review') : null;

  const previewAttempt: AttemptEntity =
    userRole === 'guru'
      ? {
          ...attempt,
          score: draftScore,
          percentage: draftPercentage,
          questionOverrides: overrideCount > 0 ? draftOverrides : undefined,
        }
      : attempt;

  const handleOpenChatWithQuestion = () => {
    if (!currentQ) return;
    const draftQuestionContext: MessageQuestionContext = {
      quizId: quiz.id,
      quizTitle: quiz.title,
      questionNumber: safeIdx + 1,
      sentenceChinese: currentQ.sentenceChinese || currentQ.stemHanzi || '',
      sentencePinyin: currentQ.sentencePinyin || '',
      translation: currentQ.translation || '',
      options: currentQ.options || [],
      correctIndex: currentQ.correctIndex ?? 0,
      studentAnswer: typeof currentUserAnswer === 'number' ? currentUserAnswer : undefined,
      explanation: currentQ.explanation || '',
    };
    navigate('/siswa/chat', { state: { draftQuestionContext } });
  };

  const kindLabel =
    qKind === 'arrange_words'
      ? 'Susun Kalimat'
      : qKind === 'pinyin_type'
      ? 'Ketik Pinyin'
      : qKind === 'listening'
      ? 'Menyimak'
      : currentQ?.type || 'Pilihan Ganda';

  const statusTone = !outcomeKnown
    ? isAttemptGraded
      ? 'primary'
      : 'warning'
    : isCurrentCorrect
    ? 'success'
    : hasAnswered
    ? 'danger'
    : 'warning';

  const statusText = !outcomeKnown
    ? isAttemptGraded
      ? 'Sudah Dinilai'
      : 'Menunggu penilaian'
    : isCurrentCorrect
    ? `Benar (+${currentPoints})`
    : hasAnswered
    ? 'Salah (0 Poin)'
    : 'Kosong (0 Poin)';

  return (
    <div className={`space-y-5 min-w-0 ${userRole === 'guru' && onGradeSubmit ? 'pb-24 sm:pb-0' : ''}`}>
      {onBack && (
        <Button variant="ghost" size="sm" icon="arrow_back" onClick={onBack}>
          Kembali ke Riwayat
        </Button>
      )}

      <QuizReviewHero quiz={quiz} attempt={previewAttempt} student={student} userRole={userRole} />

      {userRole === 'guru' && onGradeSubmit && (
        <TeacherGradeEditor
          score={draftScore}
          percentage={draftPercentage}
          maxPoints={maxPoints}
          autoScore={autoResult.score}
          autoPercentage={autoResult.percentage}
          autoCorrectCount={autoCorrectCount}
          totalQuestions={totalQuestions}
          overrideCount={overrideCount}
          isManuallyModified={isManuallyModified}
          adjustmentReason={adjustmentReason}
          feedback={feedbackInput}
          showAnswersAfter={quiz.showAnswersAfter}
          releasedAt={attempt.releasedAt}
          onChangeScore={handleScoreEdit}
          onChangePercentage={handlePercentageEdit}
          onChangeReason={setAdjustmentReason}
          onChangeFeedback={setFeedbackInput}
          onResetToAuto={handleResetDraftToAuto}
          onSubmit={handleCommitGrade}
        />
      )}

      {userRole === 'siswa' && !visibility.canSeeReview ? (
        <Card padding="lg" className="space-y-3">
          <div className="flex items-start gap-3">
            <span className="material-symbols-outlined text-[22px] text-primary shrink-0 mt-0.5">
              {!visibility.canSeeScore ? 'hourglass_top' : 'visibility_off'}
            </span>
            <div className="space-y-1 min-w-0">
              <h3 className="text-base font-semibold text-ink">
                {!visibility.canSeeScore
                  ? 'Menunggu Penilaian Guru'
                  : 'Pembahasan Tidak Ditampilkan'}
              </h3>
              <p className="text-sm text-ink-muted leading-relaxed">
                {!visibility.canSeeScore
                  ? 'Lembar jawaban Anda sudah tersimpan. Nilai dan kunci jawaban akan muncul setelah guru merilis hasil evaluasi.'
                  : 'Pengajar mengatur kuis ini agar tidak menampilkan pembahasan maupun kunci jawaban setelah pengerjaan.'}
              </p>
            </div>
          </div>
        </Card>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div className="lg:col-span-8 min-w-0 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 min-w-0">
              <ScrollChips
                value={filterMode}
                onChange={(v) => setFilterMode(v as typeof filterMode)}
                items={[
                  { id: 'semua', label: 'Semua', count: totalQuestions },
                  { id: 'benar', label: 'Benar', count: correctCount },
                  { id: 'salah', label: 'Salah', count: wrongCount },
                  { id: 'ragu', label: 'Ragu', count: attempt.flagged?.length || 0 },
                ]}
              />
              <span className="text-xs text-ink-muted tabular-nums shrink-0">
                Soal {safeIdx + 1} dari {totalQuestions}
              </span>
            </div>

            {totalQuestions > 0 && (
              <div
                aria-label="Navigasi nomor soal"
                className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar min-w-0"
              >
                {questions.map((q, qIdx) => {
                  const isSelected = safeIdx === qIdx;
                  const qOutcomeKnown = getIsQuestionOutcomeKnown(qIdx);
                  const isCorrect = qOutcomeKnown ? getIsQuestionCorrect(qIdx) : false;
                  const isAnswered = isAnswerPresent(getRawAnswer(attempt.answers, qIdx));
                  const isFlagged = attempt.flagged?.includes(qIdx);
                  const isFilteredOut =
                    (filterMode === 'benar' && (!qOutcomeKnown || !isCorrect)) ||
                    (filterMode === 'salah' && (!qOutcomeKnown || isCorrect)) ||
                    (filterMode === 'ragu' && !isFlagged);

                  let pillTone = 'bg-surface text-ink border-line hover:border-line-strong';
                  if (!qOutcomeKnown) {
                    pillTone = isAttemptGraded
                      ? 'bg-primary-soft text-primary border-primary-border'
                      : 'bg-warning-soft text-warning border-warning-border';
                  } else if (isCorrect) {
                    pillTone = 'bg-success-soft text-success border-success-border font-semibold';
                  } else if (isAnswered) {
                    pillTone = 'bg-danger-soft text-danger border-danger-border font-semibold';
                  }

                  return (
                    <button
                      key={q.id || qIdx}
                      type="button"
                      onClick={() => setActiveQuestionIdx(qIdx)}
                      className={`relative shrink-0 min-w-[40px] h-10 px-2.5 rounded-lg border text-xs flex items-center justify-center transition-all cursor-pointer tap-press tabular-nums ${pillTone} ${
                        isSelected ? 'ring-2 ring-primary' : ''
                      } ${isFilteredOut ? 'opacity-35' : ''}`}
                    >
                      <span>{qIdx + 1}</span>
                      {isFlagged && (
                        <span className="w-1.5 h-1.5 rounded-full bg-warning absolute top-1 right-1" />
                      )}
                    </button>
                  );
                })}
              </div>
            )}

            {unapprovedDraftCount > 0 && userRole === 'guru' && (
              <div className="px-3.5 py-2.5 rounded-xl bg-canvas border border-line text-xs text-ink-muted">
                Catatan: {unapprovedDraftCount} soal draf AI tidak dimasukkan ke daftar penilaian ini.
              </div>
            )}

            {currentQ && (
              <Card padding="lg" className="space-y-4 sm:space-y-5 min-w-0">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-3.5">
                  <div className="flex flex-wrap items-center gap-2 min-w-0">
                    <span className="w-8 h-8 rounded-lg bg-primary text-white flex items-center justify-center font-semibold text-xs tabular-nums shrink-0">
                      {safeIdx + 1}
                    </span>
                    <span className="text-xs font-medium text-ink-muted">{kindLabel}</span>
                    <Badge tone={statusTone}>{statusText}</Badge>
                    {isCurrentOverridden && <Badge tone="primary">Koreksi Guru</Badge>}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {qKind !== 'listening' && reviewSpeechText && (
                      <Button
                        size="sm"
                        variant="secondary"
                        icon="volume_up"
                        onClick={() => handlePlayAudio(reviewSpeechText)}
                      >
                        Audio
                      </Button>
                    )}

                    {userRole === 'siswa' && (
                      <>
                        <Button
                          size="sm"
                          variant="secondary"
                          icon="bookmark_add"
                          onClick={() => setSaveFlashcardType('kosakata')}
                        >
                          Kata Sulit
                        </Button>
                        <Button
                          size="sm"
                          variant="secondary"
                          icon="quiz"
                          onClick={() => setSaveFlashcardType('soal')}
                        >
                          Simpan Soal
                        </Button>
                      </>
                    )}
                  </div>
                </div>

                {(qKind === 'listening' || currentQ.audioAttachment) && (
                  <ListeningAudioPlayer
                    questionKey={`review-${attempt.id}-${safeIdx}`}
                    audioAttachment={currentQ.audioAttachment}
                    ttsText={reviewSpeechText || ''}
                    title={currentQ.audioAttachment?.name || 'Audio Soal Menyimak'}
                  />
                )}

                <div className="space-y-2 min-w-0">
                  <p className="font-chinese font-semibold text-xl sm:text-2xl text-ink leading-relaxed break-words">
                    {currentQ.sentenceChinese || currentQ.stemHanzi}
                  </p>
                  {currentQ.sentencePinyin && (
                    <p className="text-xs text-primary font-medium break-words">
                      {currentQ.sentencePinyin}
                    </p>
                  )}
                  {currentQ.translation && (
                    <p className="text-xs text-ink-muted bg-canvas p-3 rounded-lg border border-line break-words">
                      {currentQ.translation}
                    </p>
                  )}
                </div>

                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-ink-muted">Perbandingan Jawaban</span>

                    {userRole === 'guru' && onGradeSubmit && (
                      <div
                        role="group"
                        aria-label="Status kebenaran soal"
                        className="inline-flex rounded-lg border border-line bg-canvas p-0.5 shrink-0"
                      >
                        <button
                          type="button"
                          aria-pressed={isCurrentCorrect}
                          onClick={() => {
                            if (!isCurrentCorrect) handleToggleQuestionOverride(safeIdx);
                          }}
                          className={`px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer transition-colors ${
                            isCurrentCorrect
                              ? 'bg-success text-white'
                              : 'text-ink-muted hover:text-ink'
                          }`}
                        >
                          Benar
                        </button>
                        <button
                          type="button"
                          aria-pressed={!isCurrentCorrect}
                          onClick={() => {
                            if (isCurrentCorrect) handleToggleQuestionOverride(safeIdx);
                          }}
                          className={`px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer transition-colors ${
                            !isCurrentCorrect
                              ? 'bg-danger text-white'
                              : 'text-ink-muted hover:text-ink'
                          }`}
                        >
                          Salah
                        </button>
                      </div>
                    )}
                  </div>

                  <div
                    className={`p-3.5 rounded-xl border text-xs space-y-1 min-w-0 ${
                      !outcomeKnown
                        ? isAttemptGraded
                          ? 'bg-primary-soft border-primary-border text-ink'
                          : 'bg-warning-soft border-warning-border text-ink'
                        : isCurrentCorrect
                        ? 'bg-success-soft border-success-border text-ink'
                        : hasAnswered
                        ? 'bg-danger-soft border-danger-border text-ink'
                        : 'bg-warning-soft border-warning-border text-ink'
                    }`}
                  >
                    <p className="text-ink-muted">Jawaban Siswa</p>
                    <p className="font-medium text-sm text-ink break-words">
                      {formatStudentAnswerLabel(currentQ, currentUserAnswer)}
                    </p>
                  </div>

                  {keyReady ? (
                    <div className="p-3.5 rounded-xl border bg-success-soft border-success-border text-xs space-y-1 min-w-0">
                      <p className="text-ink-muted">Kunci Resmi</p>
                      <p className="font-semibold text-sm text-success break-words">
                        {getQuestionCorrectLabel(currentQ)}
                      </p>
                    </div>
                  ) : isGradedPerfect && isCurrentCorrect ? (
                    <div className="p-3.5 rounded-xl border bg-success-soft border-success-border text-xs space-y-1 min-w-0">
                      <p className="text-ink-muted">Kunci Resmi</p>
                      <p className="font-semibold text-sm text-success break-words">
                        {formatStudentAnswerLabel(currentQ, currentUserAnswer)} · Sesuai Penilaian (100% Benar)
                      </p>
                    </div>
                  ) : isAttemptGraded ? (
                    <div className="p-3.5 rounded-xl border bg-canvas border-line text-xs text-ink">
                      Evaluasi telah dinilai oleh pengajar (skor akhir {attempt.percentage}%).
                    </div>
                  ) : (
                    <div className="p-3.5 rounded-xl border bg-warning-soft border-warning-border text-xs text-ink">
                      Menunggu penilaian — kunci jawaban resmi akan tersedia setelah sinkronisasi selesai.
                    </div>
                  )}
                </div>

                {(qKind === 'multiple_choice' || qKind === 'listening') &&
                  currentQ.options.length > 0 && (
                    <div className="space-y-3">
                      {currentQ.options.map((opt, optIdx) => {
                        const isUserChoice = hasAnswered && currentUserAnswer === optIdx;
                        const isCorrectAnswer =
                          (keyReady && optIdx === correctIndex) ||
                          (isGradedPerfect && isCurrentCorrect && isUserChoice);
                        let optBg = 'bg-canvas border-line text-ink';
                        if (isCorrectAnswer) {
                          optBg = 'bg-success-soft border-success-border text-ink';
                        } else if (isUserChoice && outcomeKnown) {
                          optBg = 'bg-danger-soft border-danger-border text-ink';
                        } else if (isUserChoice) {
                          optBg = 'bg-primary-soft border-primary-border text-ink';
                        }

                        return (
                          <div
                            key={optIdx}
                            className={`p-3.5 rounded-xl border flex items-center justify-between text-xs gap-2 min-w-0 ${optBg}`}
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <span
                                className={`w-7 h-7 rounded-lg flex items-center justify-center font-semibold text-xs shrink-0 ${
                                  isCorrectAnswer
                                    ? 'bg-success text-white'
                                    : isUserChoice && outcomeKnown
                                    ? 'bg-danger text-white'
                                    : 'bg-surface border border-line text-ink'
                                }`}
                              >
                                {String.fromCharCode(65 + optIdx)}
                              </span>
                              <div className="min-w-0">
                                <span className="font-semibold text-sm font-chinese block break-words">
                                  {opt.text}
                                </span>
                                {opt.pinyin && (
                                  <span className="text-xs text-ink-muted block break-words">
                                    {opt.pinyin}
                                  </span>
                                )}
                              </div>
                            </div>

                            <div className="shrink-0">
                              {isUserChoice && isCorrectAnswer && (
                                <Badge tone="success">Pilihan Tepat</Badge>
                              )}
                              {isUserChoice && !isCorrectAnswer && (
                                <Badge tone={outcomeKnown ? 'danger' : 'primary'}>Pilihan Siswa</Badge>
                              )}
                              {isCorrectAnswer && !isUserChoice && (
                                <Badge tone="success">Kunci Resmi</Badge>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                {keyReady && currentQ.explanation && (
                  <div className="p-4 rounded-xl bg-canvas border border-line space-y-1.5 min-w-0">
                    <div className="flex items-center gap-1.5 text-primary font-medium text-xs">
                      <span className="material-symbols-outlined text-[16px]">school</span>
                      <span>Pembahasan {teacherName}</span>
                    </div>
                    <p className="text-sm text-ink leading-relaxed break-words">
                      {currentQ.explanation}
                    </p>
                  </div>
                )}

                <div className="flex items-center justify-between gap-3 pt-3 border-t border-line">
                  <Button
                    variant="secondary"
                    disabled={safeIdx === 0}
                    onClick={() => setActiveQuestionIdx(Math.max(0, safeIdx - 1))}
                  >
                    Sebelumnya
                  </Button>
                  <Button
                    disabled={safeIdx >= totalQuestions - 1}
                    onClick={() => setActiveQuestionIdx(Math.min(totalQuestions - 1, safeIdx + 1))}
                  >
                    Berikutnya
                  </Button>
                </div>
              </Card>
            )}
          </div>

          <div className="lg:col-span-4 min-w-0 space-y-4 lg:sticky lg:top-20">
            <Card padding="md" className="space-y-3">
              <div className="flex items-center justify-between gap-2 border-b border-line pb-3">
                <h4 className="text-sm font-semibold text-ink">Ringkasan Jawaban</h4>
                <span className="text-xs text-ink-muted tabular-nums">
                  {allOutcomesKnown
                    ? `${correctCount} Benar · ${wrongCount} Salah`
                    : isAttemptGraded
                    ? `Skor ${attempt.percentage}% · Dinilai`
                    : `${correctCount} Benar · ${wrongCount} Salah`}
                </span>
              </div>

              {isAllCorrectSummary && (
                <div className="p-3 rounded-xl bg-success-soft border border-success-border text-xs font-medium text-success">
                  Semua jawaban benar! Seluruh butir soal terjawab dengan tepat.
                </div>
              )}

              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-lg bg-primary-soft text-primary border border-primary-border flex items-center justify-center font-semibold text-base shrink-0">
                  {teacherName.slice(0, 1).toUpperCase()}
                </div>
                <div className="min-w-0">
                  <h4 className="text-sm font-semibold text-ink truncate">{teacherName}</h4>
                  <p className="text-xs text-primary truncate">{teacherRole}</p>
                </div>
              </div>

              {userRole === 'siswa' && (
                <div className="space-y-2 pt-2 border-t border-line">
                  <p className="text-xs text-ink-muted">
                    Masih bingung dengan Soal #{safeIdx + 1}? Kirim kartu soal ini ke Chat Laoshi.
                  </p>
                  <Button fullWidth icon="chat" onClick={handleOpenChatWithQuestion}>
                    Tanya ke Laoshi
                  </Button>
                </div>
              )}

              {userRole === 'guru' && (
                <p className="text-xs text-ink-muted pt-2 border-t border-line leading-relaxed">
                  Gunakan kontrol Benar / Salah pada tiap soal atau ubah persentase nilai pada panel penilaian di atas.
                </p>
              )}
            </Card>
          </div>
        </div>
      )}

      <QuizReviewSaveModal
        saveType={saveFlashcardType}
        studentId={student?.id}
        quiz={quiz}
        currentQ={currentQ}
        activeQuestionIdx={safeIdx}
        hasAnswered={hasAnswered}
        currentUserAnswer={currentUserAnswer}
        onClose={() => setSaveFlashcardType(null)}
      />
      {userRole === 'siswa' && <XiaoBaoFab topicHint={currentQ?.sentenceChinese || quiz.title} />}
    </div>
  );
};
