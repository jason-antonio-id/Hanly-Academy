import React, { useState } from 'react';
import { motion, SectionReveal, useMotionSafe } from '../../lib/motion';
import { quizQuestions } from '../../data/quizData';
import {
  getDisplayTranslationForQuestion,
  getSpeechTextForQuestion,
  shouldShowSentencePinyinForQuestion,
  speakChineseText,
} from '../../utils/chineseAudio';

export const QuizPreviewSection: React.FC = () => {
  const shouldReduceMotion = useMotionSafe();
  const [quizIdx, setQuizIdx] = useState(0);
  const [selectedOption, setSelectedOption] = useState<number | null>(null);
  const [isAnswered, setIsAnswered] = useState(false);
  const [quizScore, setQuizScore] = useState(0);
  const [showResult, setShowResult] = useState(false);
  const [showPinyin, setShowPinyin] = useState(true);
  const [isPlayingAudio, setIsPlayingAudio] = useState(false);

  const currentQ = quizQuestions[quizIdx];

  const handleSelectOption = (index: number) => {
    if (isAnswered) return;
    setSelectedOption(index);
    setIsAnswered(true);
    if (index === currentQ.correctIndex) {
      setQuizScore((prev) => prev + 1);
    }
  };

  const handleNextQuestion = () => {
    if (quizIdx + 1 < quizQuestions.length) {
      setQuizIdx((prev) => prev + 1);
      setSelectedOption(null);
      setIsAnswered(false);
    } else {
      setShowResult(true);
    }
  };

  const handleRestartQuiz = () => {
    setQuizIdx(0);
    setSelectedOption(null);
    setIsAnswered(false);
    setQuizScore(0);
    setShowResult(false);
  };

  const previewPhase = isAnswered ? 'review' : 'exam';
  const previewSpeechText = currentQ
    ? getSpeechTextForQuestion(currentQ, previewPhase)
    : null;
  const previewTranslation = currentQ
    ? getDisplayTranslationForQuestion(currentQ, previewPhase)
    : null;
  const canShowPreviewPinyin =
    Boolean(currentQ) && showPinyin && shouldShowSentencePinyinForQuestion(currentQ, previewPhase);

  const handlePlayAudio = () => {
    if (!previewSpeechText) return;
    setIsPlayingAudio(true);
    void speakChineseText(previewSpeechText, {
      rate: 0.85,
      onStart: () => setIsPlayingAudio(true),
      onEnd: () => setIsPlayingAudio(false),
      onError: () => setIsPlayingAudio(false),
    });
  };

  return (
    <section id="latihan" className="py-10 sm:py-14 bg-surface border-y border-line">
      <SectionReveal className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="text-left sm:text-center mb-6 sm:mb-8">
          <div className="chinese-seal text-[12px] font-chinese mb-2">互动练习</div>
          <h2 className="text-[20px] leading-[1.3] sm:text-2xl lg:text-3xl font-semibold text-ink">
            Coba Latihan HSK 3 Interaktif
          </h2>
          <p className="mt-2 text-[14px] leading-[1.65] sm:text-[15px] text-ink-muted">
            Uji pemahamanmu langsung di peramban tanpa perlu mendaftar dulu.
          </p>
        </div>

        <div className="bg-canvas rounded-xl p-4 sm:p-6 border border-line">
          {!showResult ? (
            <>
              {/* Compact Header Row: Meta on left, small Pinyin & Audio icon buttons on right */}
              <div className="flex items-center justify-between gap-2 pb-3 border-b border-line">
                <div className="min-w-0 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[12px]">
                  <span className="font-semibold text-primary">HSK 3 · {currentQ.type}</span>
                  <span aria-hidden="true" className="text-ink-muted">·</span>
                  <span className="font-medium text-ink-muted tabular-nums">
                    Soal {quizIdx + 1}/{quizQuestions.length}
                  </span>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {previewSpeechText && (
                    <button
                      type="button"
                      onClick={handlePlayAudio}
                      aria-label="Dengarkan pelafalan kalimat"
                      title="Dengarkan audio"
                      className={`w-11 h-11 sm:w-auto sm:px-3 rounded-[10px] border inline-flex items-center justify-center gap-1.5 text-[13px] font-semibold transition-colors cursor-pointer tap-press ${
                        isPlayingAudio
                          ? 'bg-primary-soft border-primary-border text-primary'
                          : 'bg-surface border-line text-ink hover:text-primary'
                      }`}
                    >
                      <span className="material-symbols-outlined text-[20px] text-primary">
                        volume_up
                      </span>
                      <span className="hidden sm:inline">{isPlayingAudio ? 'Putar...' : 'Audio'}</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => setShowPinyin((prev) => !prev)}
                    aria-label={showPinyin ? 'Sembunyikan Pinyin' : 'Tampilkan Pinyin'}
                    aria-pressed={showPinyin}
                    title={showPinyin ? 'Sembunyikan Pinyin' : 'Tampilkan Pinyin'}
                    className={`w-11 h-11 sm:w-auto sm:px-3 rounded-[10px] border inline-flex items-center justify-center gap-1.5 text-[13px] font-semibold transition-colors cursor-pointer tap-press ${
                      showPinyin
                        ? 'bg-primary-soft border-primary-border text-primary'
                        : 'bg-surface border-line text-ink hover:text-primary'
                    }`}
                  >
                    <span className="material-symbols-outlined text-[20px]">translate</span>
                    <span className="hidden sm:inline">{showPinyin ? 'Pinyin' : 'Tampilkan'}</span>
                  </button>
                </div>
              </div>

              {/* Thin Progress Bar */}
              <div className="w-full bg-surface-muted h-1 rounded-full mt-3 overflow-hidden">
                <div
                  className="bg-primary h-full transition-all duration-300"
                  style={{ width: `${((quizIdx + 1) / quizQuestions.length) * 100}%` }}
                />
              </div>

              {/* Prompt Card */}
              <div className="mt-4 space-y-3 sm:space-y-4">
                <div className="bg-surface rounded-xl p-4 sm:p-5 border border-line space-y-1.5">
                  <div className="text-[12px] font-medium text-ink-muted">
                    Lengkapi kalimat berikut
                  </div>
                  <div className="font-chinese text-[20px] sm:text-2xl font-semibold text-ink leading-[1.45]">
                    {currentQ.sentenceChinese}
                  </div>
                  {canShowPreviewPinyin && currentQ.sentencePinyin && (
                    <div className="text-[12px] sm:text-[13px] font-medium text-primary">
                      {currentQ.sentencePinyin}
                    </div>
                  )}
                  {previewTranslation && (
                    <div className="text-[13px] sm:text-sm text-ink-muted">
                      &ldquo;{previewTranslation}&rdquo;
                    </div>
                  )}
                </div>

                {/* Single-column 48px option rows on phones; 2 columns on sm+ */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 sm:gap-3">
                  {currentQ.options.map((opt, optIdx) => {
                    const isSelected = selectedOption === optIdx;
                    const isCorrect = optIdx === currentQ.correctIndex;

                    let btnStyle =
                      'bg-surface border-line text-ink hover:border-primary hover:bg-primary-soft/40';
                    let letterStyle = 'bg-surface-muted text-ink';

                    if (isAnswered) {
                      if (isCorrect) {
                        btnStyle = 'bg-success-soft border-success text-success font-semibold';
                        letterStyle = 'bg-success text-surface';
                      } else if (isSelected) {
                        btnStyle = 'bg-primary-soft border-primary text-primary font-semibold';
                        letterStyle = 'bg-primary text-surface';
                      } else {
                        btnStyle = 'bg-surface/60 border-line text-ink-muted opacity-70';
                        letterStyle = 'bg-surface-muted text-ink-muted';
                      }
                    }

                    return (
                      <button
                        key={optIdx}
                        type="button"
                        onClick={() => handleSelectOption(optIdx)}
                        disabled={isAnswered}
                        className={`w-full min-h-[48px] px-3.5 py-2.5 rounded-xl border transition-colors text-left flex items-center justify-between gap-2 cursor-pointer tap-press ${btnStyle}`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span
                            className={`w-7 h-7 rounded-lg font-semibold text-[12px] flex items-center justify-center shrink-0 transition-colors ${letterStyle}`}
                          >
                            {String.fromCharCode(65 + optIdx)}
                          </span>
                          <div className="min-w-0 truncate">
                            <span className="font-chinese text-[15px] sm:text-base font-semibold">
                              {opt.text}
                            </span>
                            {showPinyin && opt.pinyin && (
                              <span className="text-[12px] text-ink-muted ml-1.5 font-normal">
                                ({opt.pinyin})
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="shrink-0">
                          {isAnswered && isCorrect && (
                            <span className="material-symbols-outlined text-[18px] text-success">
                              check_circle
                            </span>
                          )}
                          {isAnswered && isSelected && !isCorrect && (
                            <span className="material-symbols-outlined text-[18px] text-primary">
                              cancel
                            </span>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Compact Feedback Card */}
                {isAnswered && (
                  <motion.div
                    aria-live="polite"
                    initial={{ opacity: 0, y: shouldReduceMotion ? 0 : 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: shouldReduceMotion ? 0.01 : 0.2 }}
                    className={`p-3.5 sm:p-4 rounded-xl border ${
                      selectedOption === currentQ.correctIndex
                        ? 'bg-success-soft border-success-border text-ink'
                        : 'bg-primary-soft border-primary-border text-ink'
                    }`}
                  >
                    <div className="flex items-start gap-2.5">
                      <span
                        className={`material-symbols-outlined text-[18px] shrink-0 mt-0.5 ${
                          selectedOption === currentQ.correctIndex ? 'text-success' : 'text-primary'
                        }`}
                      >
                        {selectedOption === currentQ.correctIndex ? 'check_circle' : 'info'}
                      </span>
                      <div className="space-y-1 min-w-0">
                        <div className="font-semibold text-[13px]">
                          {selectedOption === currentQ.correctIndex
                            ? 'Tepat sekali (+1 poin)'
                            : `Kunci: ${String.fromCharCode(65 + currentQ.correctIndex)} · ${
                                currentQ.options[currentQ.correctIndex].text
                              }`}
                        </div>
                        <p className="text-[13px] leading-[1.55] text-ink-muted">
                          {currentQ.explanation}
                        </p>
                      </div>
                    </div>
                  </motion.div>
                )}

                {isAnswered && (
                  <div className="flex justify-end pt-1">
                    <button
                      type="button"
                      onClick={handleNextQuestion}
                      className="w-full sm:w-auto h-[44px] min-h-[44px] inline-flex items-center justify-center gap-2 px-4 rounded-[10px] font-semibold text-[14px] bg-primary text-surface hover:bg-primary-dark transition-colors cursor-pointer tap-press"
                    >
                      <span>
                        {quizIdx + 1 < quizQuestions.length ? 'Soal berikutnya' : 'Lihat hasil'}
                      </span>
                      <span className="material-symbols-outlined text-[18px]">arrow_forward</span>
                    </button>
                  </div>
                )}
              </div>
            </>
          ) : (
            <motion.div
              initial={{ opacity: 0, scale: shouldReduceMotion ? 1 : 0.98 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: shouldReduceMotion ? 0.01 : 0.2 }}
              className="text-center py-4 sm:py-6 space-y-4"
            >
              <div className="space-y-1">
                <h3 className="text-[16px] sm:text-xl font-semibold text-ink">
                  Latihan Mandiri Selesai
                </h3>
                <p className="text-[13px] text-ink-muted">
                  Skor latihan HSK 3 kamu:
                </p>
              </div>

              <div className="max-w-xs mx-auto p-4 rounded-xl bg-surface border border-line space-y-1.5">
                <div className="text-[28px] sm:text-4xl font-semibold text-primary tabular-nums">
                  {quizScore} / {quizQuestions.length}
                </div>
                <div className="text-[13px] font-semibold text-ink tabular-nums">
                  Nilai: {Math.round((quizScore / quizQuestions.length) * 100)}%
                </div>
                <p className="text-[12.5px] text-ink-muted leading-[1.5]">
                  {quizScore === 5
                    ? 'Penguasaan tata bahasa dan kosakata HSK 3 kamu sangat kuat.'
                    : quizScore >= 3
                    ? 'Bagus! Terus asah ketelitian struktur kalimat.'
                    : 'Tetap semangat! Gabung waitlist untuk materi pendalaman HSK 3.'}
                </p>
              </div>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={handleRestartQuiz}
                  className="w-full sm:w-auto h-[44px] min-h-[44px] inline-flex items-center justify-center gap-1.5 px-4 rounded-[10px] font-semibold text-[14px] bg-transparent border border-line text-ink hover:border-primary hover:text-primary transition-colors cursor-pointer tap-press"
                >
                  <span className="material-symbols-outlined text-[18px]">refresh</span>
                  <span>Ulangi latihan</span>
                </button>
                <a
                  href="#waitlist"
                  className="w-full sm:w-auto h-[44px] min-h-[44px] inline-flex items-center justify-center gap-1.5 px-4 rounded-[10px] font-semibold text-[14px] bg-primary text-surface hover:bg-primary-dark transition-colors tap-press"
                >
                  <span>Gabung waitlist</span>
                  <span className="material-symbols-outlined text-[18px]">arrow_forward</span>
                </a>
              </div>
            </motion.div>
          )}
        </div>
      </SectionReveal>
    </section>
  );
};
