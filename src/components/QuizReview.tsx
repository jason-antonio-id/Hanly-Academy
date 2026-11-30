import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AttemptEntity,
  computeQuizScore,
  FlashcardType,
  formatStudentAnswerLabel,
  getQuestionCorrectLabel,
  getQuestionKind,
  GradeAttemptOptions,
  isQuestionAnswerCorrect,
  MessageQuestionContext,
  QuestionGradeOverride,
  QuizAnswerValue,
  QuizEntity,
  StudentEntity,
  useDb,
} from '../store/db';
import { showToast } from '../utils/toast';
import { ListeningAudioPlayer } from './exam/ListeningAudioPlayer';
import { QuizReviewHero } from './quiz/QuizReviewHero';
import { QuizReviewSaveModal } from './quiz/QuizReviewSaveModal';
import { TeacherGradeEditor } from './quiz/TeacherGradeEditor';
import { Badge, Button, Card, Sheet } from './ui';
import { ScrollChips } from './mobile/ActionBars';
import { XiaoBaoFab } from './ai/XiaoBaoFab';
import { getRawAnswer, isAnswerPresent, resolveReviewQuestions } from './quiz/quizReviewHelpers';

interface QuizReviewProps {
  quiz: QuizEntity;
  attempt: AttemptEntity;
  student?: StudentEntity;
  userRole: 'siswa' | 'guru';
  onBack?: () => void;
  onGradeSubmit?: (feedback: string, options?: GradeAttemptOptions) => void;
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
  const [feedbackInput, setFeedbackInput] = useState(attempt.feedback || '');
  const [draftScore, setDraftScore] = useState(attempt.score);
  const [draftPercentage, setDraftPercentage] = useState(attempt.percentage);
  const [draftOverrides, setDraftOverrides] = useState<Record<number, QuestionGradeOverride>>(
    attempt.questionOverrides || {}
  );
  const [adjustmentReason, setAdjustmentReason] = useState(attempt.manualAdjustment?.reason || '');
  const [saveFlashcardType, setSaveFlashcardType] = useState<FlashcardType | null>(null);
  const [showPaletteSheet, setShowPaletteSheet] = useState(false);

  // Sync draft state whenever attempt updates (cross-tab sync or saving without closing sheet)
  useEffect(() => {
    setFeedbackInput(attempt.feedback || '');
    setDraftScore(attempt.score);
    setDraftPercentage(attempt.percentage);
    setDraftOverrides(attempt.questionOverrides || {});
    setAdjustmentReason(attempt.manualAdjustment?.reason || '');
  }, [attempt.id, attempt.feedback, attempt.score, attempt.percentage, attempt.questionOverrides, attempt.manualAdjustment]);

  const questions = useMemo(
    () => resolveReviewQuestions(quiz.questions || [], userRole, attempt.revealedKeys),
    [quiz.questions, userRole, attempt.revealedKeys]
  );
  const totalQuestions = questions.length;

  const autoResult = useMemo(
    () => computeQuizScore({ questions }, attempt.answers || {}),
    [questions, attempt.answers]
  );
  const maxPoints = autoResult.totalPoints || 100;

  const activeOverrides = userRole === 'guru' ? draftOverrides : attempt.questionOverrides;

  const getAutoCorrect = (idx: number) => {
    const q = questions[idx];
    if (!q) return false;
    return isQuestionAnswerCorrect(q, getRawAnswer(attempt.answers, idx));
  };

  const getIsQuestionCorrect = (idx: number) => {
    const override = activeOverrides?.[idx];
    if (override) return override.isCorrect;
    return getAutoCorrect(idx);
  };

  const correctCount = questions.filter((_, idx) => getIsQuestionCorrect(idx)).length;
  const wrongCount = totalQuestions - correctCount;

  const overrideCount = Object.keys(draftOverrides).length;
  const isManuallyModified =
    overrideCount > 0 ||
    draftScore !== autoResult.score ||
    draftPercentage !== autoResult.percentage ||
    Boolean(adjustmentReason.trim());

  const handlePercentageEdit = (nextPct: number) => {
    setDraftPercentage(nextPct);
    setDraftScore(Math.round((nextPct / 100) * maxPoints));
  };

  const handleScoreEdit = (nextScore: number) => {
    setDraftScore(nextScore);
    setDraftPercentage(maxPoints > 0 ? Math.min(100, Math.round((nextScore / maxPoints) * 100)) : 0);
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
    setDraftOverrides(nextMap);
    const recalc = computeQuizScore(quiz, attempt.answers || {}, nextMap);
    setDraftScore(recalc.score);
    setDraftPercentage(recalc.percentage);
  };

  const handleResetDraftToAuto = () => {
    setDraftOverrides({});
    setDraftScore(autoResult.score);
    setDraftPercentage(autoResult.percentage);
    setAdjustmentReason('');
    showToast('Nilai draf dikembalikan ke hitungan otomatis sistem. Klik Simpan & Rilis Nilai.');
  };

  const handleCommitGrade = () => {
    if (!onGradeSubmit) return;
    const shouldReset =
      overrideCount === 0 &&
      draftScore === autoResult.score &&
      draftPercentage === autoResult.percentage &&
      !adjustmentReason.trim();

    onGradeSubmit(feedbackInput || `Sudah diperiksa oleh ${teacherName}`, {
      score: draftScore,
      percentage: draftPercentage,
      questionOverrides: draftOverrides,
      adjustmentReason: adjustmentReason.trim() || undefined,
      resetToAuto: shouldReset,
    });
  };

  const handlePlayAudio = (ttsText: string) => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(ttsText);
      utterance.lang = 'zh-CN';
      utterance.rate = 0.9;
      window.speechSynthesis.speak(utterance);
    } else {
      showToast('Browser tidak mendukung pemutaran suara.');
    }
  };

  const currentQ = questions[activeQuestionIdx] || questions[0];
  const currentUserAnswer = getRawAnswer(attempt.answers, activeQuestionIdx);
  const hasAnswered = isAnswerPresent(currentUserAnswer);
  const isCurrentCorrect = currentQ ? getIsQuestionCorrect(activeQuestionIdx) : false;
  const isCurrentOverridden = Boolean(activeOverrides?.[activeQuestionIdx]);
  const currentPoints = currentQ?.points ?? 10;
  const qKind = currentQ ? getQuestionKind(currentQ) : 'multiple_choice';
  const correctIndex = Number(currentQ?.correctIndex ?? 0);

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
      questionNumber: activeQuestionIdx + 1,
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

  const renderPaletteGrid = (closeSheetOnSelect = false) => (
    <div className="grid grid-cols-5 gap-2">
      {questions.map((_, qIdx) => {
        const isSelected = activeQuestionIdx === qIdx;
        const isCorrect = getIsQuestionCorrect(qIdx);
        const isAnswered = isAnswerPresent(getRawAnswer(attempt.answers, qIdx));
        const isFlagged = attempt.flagged?.includes(qIdx);
        const isFilteredOut =
          (filterMode === 'benar' && !isCorrect) ||
          (filterMode === 'salah' && isCorrect) ||
          (filterMode === 'ragu' && !isFlagged);

        let cellColor = 'bg-canvas text-ink border-line';
        if (isCorrect) cellColor = 'bg-success-soft text-success border-success-border font-semibold';
        else if (isAnswered) cellColor = 'bg-primary-soft text-primary-dark border-primary-border font-semibold';

        if (isSelected) cellColor += ' ring-2 ring-primary';
        if (isFilteredOut) cellColor += ' opacity-35';

        return (
          <button
            key={qIdx}
            type="button"
            onClick={() => {
              setActiveQuestionIdx(qIdx);
              if (closeSheetOnSelect) setShowPaletteSheet(false);
            }}
            className={`min-h-[44px] rounded-lg border flex flex-col items-center justify-center text-xs transition-all relative cursor-pointer tap-press ${cellColor}`}
          >
            <span>{qIdx + 1}</span>
            {isFlagged && (
              <span className="w-1.5 h-1.5 rounded-full bg-warning absolute top-1 right-1" />
            )}
          </button>
        );
      })}
    </div>
  );

  const kindLabel =
    qKind === 'arrange_words'
      ? 'Susun Kalimat'
      : qKind === 'pinyin_type'
      ? 'Ketik Pinyin'
      : qKind === 'listening'
      ? 'Menyimak (Listening)'
      : currentQ?.type || 'Pilihan Ganda';

  return (
    <div className="space-y-5">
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
          overrideCount={overrideCount}
          isManuallyModified={isManuallyModified}
          adjustmentReason={adjustmentReason}
          feedback={feedbackInput}
          onChangeScore={handleScoreEdit}
          onChangePercentage={handlePercentageEdit}
          onChangeReason={setAdjustmentReason}
          onChangeFeedback={setFeedbackInput}
          onResetToAuto={handleResetDraftToAuto}
          onSubmit={handleCommitGrade}
        />
      )}

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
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

        <div className="flex items-center justify-between gap-2">
          <span className="text-xs text-ink-muted tabular-nums">
            Soal {activeQuestionIdx + 1} dari {totalQuestions}
          </span>
          <Button
            size="sm"
            variant="secondary"
            icon="grid_view"
            className="lg:hidden"
            onClick={() => setShowPaletteSheet(true)}
          >
            Pilih Nomor
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="lg:col-span-2 space-y-4">
          {currentQ && (
            <Card padding="lg" className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="w-8 h-8 rounded-lg bg-primary text-white flex items-center justify-center font-semibold text-xs tabular-nums">
                    {activeQuestionIdx + 1}
                  </span>
                  <span className="text-xs font-medium text-ink-muted">{kindLabel}</span>
                  <Badge tone={isCurrentCorrect ? 'success' : hasAnswered ? 'danger' : 'warning'}>
                    {isCurrentCorrect
                      ? `Benar (+${currentPoints})`
                      : hasAnswered
                      ? 'Salah (0 Poin)'
                      : 'Kosong (0 Poin)'}
                  </Badge>
                  {isCurrentOverridden && <Badge tone="primary">Koreksi Guru</Badge>}
                </div>

                <div className="flex items-center gap-2">
                  {qKind !== 'listening' && (
                    <Button
                      size="sm"
                      variant="secondary"
                      icon="volume_up"
                      onClick={() =>
                        handlePlayAudio(
                          currentQ.fullSentenceSpeech || currentQ.sentenceChinese || currentQ.stemHanzi || ''
                        )
                      }
                    >
                      Audio
                    </Button>
                  )}

                  {userRole === 'siswa' && (
                    <>
                      <Button size="sm" variant="secondary" icon="bookmark_add" onClick={() => setSaveFlashcardType('kosakata')}>
                        Kata Sulit
                      </Button>
                      <Button size="sm" variant="secondary" icon="quiz" onClick={() => setSaveFlashcardType('soal')}>
                        Simpan Soal
                      </Button>
                    </>
                  )}
                </div>
              </div>

              {(qKind === 'listening' || currentQ.audioAttachment) && (
                <ListeningAudioPlayer
                  questionKey={`review-${attempt.id}-${activeQuestionIdx}`}
                  audioAttachment={currentQ.audioAttachment}
                  ttsText={
                    currentQ.ttsText ||
                    currentQ.fullSentenceSpeech ||
                    currentQ.sentenceChinese ||
                    currentQ.stemHanzi ||
                    ''
                  }
                  title={currentQ.audioAttachment?.name || 'Audio Soal Menyimak'}
                />
              )}

              <div className="space-y-2">
                <p className="font-chinese font-semibold text-2xl text-ink leading-relaxed">
                  {currentQ.sentenceChinese || currentQ.stemHanzi}
                </p>
                {currentQ.sentencePinyin && (
                  <p className="text-xs text-primary font-medium">{currentQ.sentencePinyin}</p>
                )}
                {currentQ.translation && (
                  <p className="text-xs text-ink-muted bg-canvas p-3 rounded-lg border border-line">
                    {currentQ.translation}
                  </p>
                )}
              </div>

              <div
                className={`p-4 rounded-xl border space-y-2 text-xs ${
                  isCurrentCorrect
                    ? 'bg-success-soft border-success-border text-ink'
                    : hasAnswered
                    ? 'bg-danger-soft border-danger-border text-ink'
                    : 'bg-warning-soft border-warning-border text-ink'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-semibold">
                    {isCurrentCorrect
                      ? `Jawaban Benar (+${currentPoints} Poin)`
                      : hasAnswered
                      ? 'Jawaban Salah (0 Poin)'
                      : 'Belum Dijawab (0 Poin)'}
                  </p>

                  {userRole === 'guru' && onGradeSubmit && (
                    <Button
                      size="sm"
                      variant={isCurrentCorrect ? 'secondary' : 'primary'}
                      icon={isCurrentCorrect ? 'close' : 'check'}
                      onClick={() => handleToggleQuestionOverride(activeQuestionIdx)}
                    >
                      {isCurrentCorrect ? 'Tandai Salah (0 Poin)' : `Tandai Benar (+${currentPoints} Poin)`}
                    </Button>
                  )}
                </div>
                <p className="text-ink-muted">
                  Jawaban Siswa:{' '}
                  <span className="font-medium text-ink">
                    {formatStudentAnswerLabel(currentQ, currentUserAnswer)}
                  </span>
                </p>
                <p className="text-ink-muted">
                  Kunci Resmi:{' '}
                  <span className="font-medium text-success">
                    {getQuestionCorrectLabel(currentQ)}
                  </span>
                </p>
              </div>

              {(qKind === 'multiple_choice' || qKind === 'listening') && currentQ.options.length > 0 && (
                <div className="space-y-2">
                  {currentQ.options.map((opt, optIdx) => {
                    const isUserChoice = hasAnswered && currentUserAnswer === optIdx;
                    const isCorrectAnswer = optIdx === correctIndex;
                    let optBg = 'bg-canvas border-line text-ink';
                    if (isCorrectAnswer) {
                      optBg = 'bg-success-soft border-success-border text-ink';
                    } else if (isUserChoice) {
                      optBg = 'bg-danger-soft border-danger-border text-ink';
                    }

                    return (
                      <div
                        key={optIdx}
                        className={`p-3.5 rounded-xl border flex items-center justify-between text-xs gap-2 ${optBg}`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span
                            className={`w-7 h-7 rounded-lg flex items-center justify-center font-semibold text-xs shrink-0 ${
                              isCorrectAnswer
                                ? 'bg-success text-white'
                                : isUserChoice
                                ? 'bg-danger text-white'
                                : 'bg-surface border border-line text-ink'
                            }`}
                          >
                            {String.fromCharCode(65 + optIdx)}
                          </span>
                          <div className="min-w-0">
                            <span className="font-semibold text-sm font-chinese block">{opt.text}</span>
                            {opt.pinyin && <span className="text-xs text-ink-muted block">{opt.pinyin}</span>}
                          </div>
                        </div>

                        <div className="shrink-0">
                          {isUserChoice && isCorrectAnswer && <Badge tone="success">Pilihan Tepat</Badge>}
                          {isUserChoice && !isCorrectAnswer && <Badge tone="danger">Pilihan Siswa</Badge>}
                          {isCorrectAnswer && !isUserChoice && <Badge tone="success">Kunci Resmi</Badge>}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              <div className="p-4 rounded-xl bg-canvas border border-line space-y-1.5">
                <div className="flex items-center gap-1.5 text-primary font-medium text-xs">
                  <span className="material-symbols-outlined text-[16px]">school</span>
                  <span>Pembahasan {teacherName}</span>
                </div>
                <p className="text-sm text-ink leading-relaxed">{currentQ.explanation}</p>
              </div>

              <div className="flex items-center justify-between gap-3 pt-3 border-t border-line">
                <Button
                  variant="secondary"
                  disabled={activeQuestionIdx === 0}
                  onClick={() => setActiveQuestionIdx(Math.max(0, activeQuestionIdx - 1))}
                >
                  Sebelumnya
                </Button>
                <Button
                  disabled={activeQuestionIdx === totalQuestions - 1}
                  onClick={() => setActiveQuestionIdx(Math.min(totalQuestions - 1, activeQuestionIdx + 1))}
                >
                  Berikutnya
                </Button>
              </div>
            </Card>
          )}
        </div>

        <div className="space-y-4">
          <Card padding="md" className="hidden lg:block space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-semibold text-ink">Palet Nomor Soal</h4>
              <span className="text-xs text-ink-muted tabular-nums">
                {correctCount} Benar · {wrongCount} Salah
              </span>
            </div>
            {renderPaletteGrid(false)}
          </Card>

          <Card padding="md" className="space-y-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-lg bg-primary-soft text-primary border border-primary-border flex items-center justify-center font-semibold text-base shrink-0">
                {teacherName.slice(0, 1).toUpperCase()}
              </div>
              <div>
                <h4 className="text-sm font-semibold text-ink">{teacherName}</h4>
                <p className="text-xs text-primary">{teacherRole}</p>
              </div>
            </div>

            {userRole === 'siswa' && (
              <div className="space-y-2 pt-2 border-t border-line">
                <p className="text-xs text-ink-muted">
                  Masih bingung dengan Soal #{activeQuestionIdx + 1}? Kirim kartu soal ini ke Chat Laoshi.
                </p>
                <Button fullWidth icon="chat" onClick={handleOpenChatWithQuestion}>
                  Tanya ke Laoshi
                </Button>
              </div>
            )}

            {userRole === 'guru' && (
              <p className="text-xs text-ink-muted pt-2 border-t border-line leading-relaxed">
                Gunakan tombol koreksi pada tiap soal atau ubah persentase nilai di panel atas bila terjadi kendala sistem.
              </p>
            )}
          </Card>
        </div>
      </div>

      <Sheet
        isOpen={showPaletteSheet}
        onClose={() => setShowPaletteSheet(false)}
        title={`Palet Nomor Soal (${correctCount} Benar · ${wrongCount} Salah)`}
      >
        {renderPaletteGrid(true)}
      </Sheet>

      <QuizReviewSaveModal
        saveType={saveFlashcardType}
        studentId={student?.id}
        quiz={quiz}
        currentQ={currentQ}
        activeQuestionIdx={activeQuestionIdx}
        hasAnswered={hasAnswered}
        currentUserAnswer={currentUserAnswer}
        onClose={() => setSaveFlashcardType(null)}
      />
      {userRole === 'siswa' && <XiaoBaoFab topicHint={currentQ?.sentenceChinese || quiz.title} />}
    </div>
  );
};
