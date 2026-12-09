import React, { useState } from 'react';
import { QuizAnswerValue, getQuestionKind } from '../../store/db';
import { QuizQuestion } from '../../types';
import {
  getDisplayTranslationForQuestion,
  getSpeechTextForQuestion,
  shouldShowSentencePinyinForQuestion,
} from '../../utils/chineseAudio';
import { RichText } from '../RichText';
import { Button, Card, IconButton, Input } from '../ui';
import { ListeningAudioPlayer } from './ListeningAudioPlayer';

interface ExamQuestionBodyProps {
  question: QuizQuestion;
  currentIndex: number;
  totalQuestions: number;
  answer: QuizAnswerValue | undefined;
  isFlagged: boolean;
  showPinyin: boolean;
  usedReplay: number;
  shuffledWordPool: string[];
  audioStatus?: 'idle' | 'loading' | 'playing';
  onTogglePinyin: () => void;
  onOpenStrokeOrder: () => void;
  onPlayAudio: () => void;
  onStopAudio?: () => void;
  onConsumeReplay?: () => void;
  onToggleFlag: () => void;
  onUpdateAnswer: (val: QuizAnswerValue) => void;
  onPrev: () => void;
  onNext: () => void;
}

export const ExamQuestionBody: React.FC<ExamQuestionBodyProps> = ({
  question,
  currentIndex,
  totalQuestions,
  answer,
  isFlagged,
  showPinyin,
  usedReplay,
  shuffledWordPool,
  audioStatus = 'idle',
  onTogglePinyin,
  onOpenStrokeOrder,
  onPlayAudio,
  onStopAudio,
  onConsumeReplay,
  onToggleFlag,
  onUpdateAnswer,
  onPrev,
  onNext,
}) => {
  const [externalPlaySignal, setExternalPlaySignal] = useState(0);
  const [listeningStatus, setListeningStatus] = useState<'idle' | 'loading' | 'playing'>('idle');
  const qKind = getQuestionKind(question);
  const currentArr: string[] = Array.isArray(answer) ? answer : [];
  const currentTyped: string = typeof answer === 'string' ? answer : '';
  const maxReplay = question.replayLimit ?? 0;
  const examSpeechText = getSpeechTextForQuestion(question, 'exam');
  const examTranslation = getDisplayTranslationForQuestion(question, 'exam');
  const canShowSentencePinyin =
    showPinyin && shouldShowSentencePinyinForQuestion(question, 'exam') && Boolean(question.sentencePinyin);
  const canShowExamAudioButton =
    qKind === 'listening'
      ? Boolean(examSpeechText || question.audioAttachment)
      : Boolean(examSpeechText);

  const effectiveAudioStatus = qKind === 'listening' ? listeningStatus : audioStatus;
  const isLimitReached = maxReplay > 0 && usedReplay >= maxReplay && effectiveAudioStatus === 'idle';

  const usedCounts = new Map<string, number>();
  currentArr.forEach((w) => usedCounts.set(w, (usedCounts.get(w) || 0) + 1));
  const poolAvailability = shuffledWordPool.map((w) => {
    const rem = usedCounts.get(w) || 0;
    if (rem > 0) {
      usedCounts.set(w, rem - 1);
      return { word: w, used: true };
    }
    return { word: w, used: false };
  });

  const handleListenButtonClick = () => {
    if (qKind === 'listening') {
      setExternalPlaySignal((s) => s + 1);
      return;
    }
    if (effectiveAudioStatus === 'playing' && onStopAudio) {
      onStopAudio();
      return;
    }
    onPlayAudio();
  };

  return (
    <Card padding="lg" className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="w-8 h-8 rounded-lg bg-primary text-surface flex items-center justify-center font-semibold text-sm tabular-nums shrink-0">
            {currentIndex + 1}
          </span>
          <div className="min-w-0">
            <span className="text-xs font-medium text-primary block truncate">
              {qKind === 'arrange_words'
                ? 'Susun Kalimat'
                : qKind === 'pinyin_type'
                ? 'Ketik Pinyin'
                : qKind === 'listening'
                ? 'Menyimak (Listening)'
                : question.type || 'Pilihan Ganda'}
            </span>
            <span className="text-xs text-ink-muted block tabular-nums">
              Bobot: {question.points || 10} Poin
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {canShowExamAudioButton && (
            <Button
              size="sm"
              variant={effectiveAudioStatus === 'playing' ? 'primary' : 'soft'}
              icon={
                effectiveAudioStatus === 'loading'
                  ? 'progress_activity'
                  : effectiveAudioStatus === 'playing'
                  ? 'stop'
                  : 'volume_up'
              }
              disabled={isLimitReached || effectiveAudioStatus === 'loading'}
              onClick={handleListenButtonClick}
              aria-label={
                effectiveAudioStatus === 'playing'
                  ? 'Berhenti memutar audio soal'
                  : effectiveAudioStatus === 'loading'
                  ? 'Memuat audio soal'
                  : 'Dengarkan soal'
              }
            >
              {effectiveAudioStatus === 'loading'
                ? 'Memuat...'
                : effectiveAudioStatus === 'playing'
                ? 'Berhenti'
                : 'Dengarkan soal'}
            </Button>
          )}

          <Button
            size="sm"
            variant={showPinyin ? 'secondary' : 'ghost'}
            onClick={onTogglePinyin}
          >
            Pinyin
          </Button>

          <IconButton
            icon="draw"
            label="Panduan goresan Hanzi"
            size="sm"
            variant="ghost"
            onClick={onOpenStrokeOrder}
          />

          <IconButton
            icon="flag"
            label="Tandai ragu-ragu"
            size="sm"
            variant={isFlagged ? 'soft' : 'ghost'}
            onClick={onToggleFlag}
          />
        </div>
      </div>

      {qKind === 'listening' && (
        <ListeningAudioPlayer
          questionKey={question.id || `q-${currentIndex}`}
          audioAttachment={question.audioAttachment}
          ttsText={examSpeechText || ''}
          maxReplay={maxReplay}
          usedReplay={usedReplay}
          onConsumeReplay={onConsumeReplay}
          externalPlaySignal={externalPlaySignal}
          onPlaybackStateChange={setListeningStatus}
        />
      )}

      <div className="space-y-2">
        <div className="font-chinese font-semibold text-2xl sm:text-3xl text-ink leading-relaxed break-words">
          <RichText html={question.sentenceChinese || question.stemHanzi || ''} renderBlankSlot />
        </div>
        {canShowSentencePinyin && (
          <p className="text-sm text-primary-dark font-medium leading-relaxed">{question.sentencePinyin}</p>
        )}
        {examTranslation && (
          <p className="text-xs sm:text-sm text-ink-muted bg-canvas p-3 rounded-lg border border-line leading-relaxed">
            {examTranslation}
          </p>
        )}
      </div>

      {(qKind === 'multiple_choice' || qKind === 'listening') && (
        <div className="space-y-2.5">
          {question.options.map((opt, idx) => {
            const isSelected = answer === idx;
            return (
              <button
                key={idx}
                type="button"
                onClick={() => onUpdateAnswer(idx)}
                className={`w-full min-h-[52px] p-3.5 rounded-xl border text-left flex items-center justify-between gap-3 transition-colors cursor-pointer tap-press ${
                  isSelected
                    ? 'bg-primary-soft border-primary text-primary-dark font-semibold'
                    : 'bg-canvas border-line text-ink hover:border-primary/50 hover:bg-surface'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    className={`w-8 h-8 rounded-lg flex items-center justify-center font-semibold text-xs shrink-0 ${
                      isSelected
                        ? 'bg-primary text-surface'
                        : 'bg-surface border border-line text-ink'
                    }`}
                  >
                    {String.fromCharCode(65 + idx)}
                  </span>
                  <div className="min-w-0">
                    <span className="font-chinese font-semibold text-base sm:text-lg block">{opt.text}</span>
                    {showPinyin && opt.pinyin && (
                      <span className="text-xs text-ink-muted block font-sans">{opt.pinyin}</span>
                    )}
                  </div>
                </div>

                {isSelected && (
                  <span className="material-symbols-outlined text-primary shrink-0">check_circle</span>
                )}
              </button>
            );
          })}
        </div>
      )}

      {qKind === 'arrange_words' && (
        <div className="space-y-4">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs text-ink-muted">
              <span>Susunan kalimat jawabanmu (ketuk kata untuk menghapus):</span>
              {currentArr.length > 0 && (
                <button
                  type="button"
                  onClick={() => onUpdateAnswer([])}
                  className="text-primary font-medium hover:underline cursor-pointer min-h-[44px] px-2"
                >
                  Reset
                </button>
              )}
            </div>
            <div className="min-h-[56px] p-3 rounded-xl border border-line bg-canvas flex flex-wrap items-center gap-2">
              {currentArr.length === 0 ? (
                <span className="text-xs text-ink-subtle">
                  Ketuk kata-kata di bawah untuk menyusun kalimat Mandarin...
                </span>
              ) : (
                currentArr.map((w, idx) => (
                  <button
                    key={`${w}-${idx}`}
                    type="button"
                    onClick={() => onUpdateAnswer(currentArr.filter((_, i) => i !== idx))}
                    className="min-h-[44px] px-3 py-1.5 rounded-lg bg-primary text-surface font-chinese text-base font-medium cursor-pointer tap-press"
                  >
                    {w}
                  </button>
                ))
              )}
            </div>
          </div>

          <div className="space-y-1.5">
            <span className="text-xs text-ink-muted block">Pilihan kata tersedia:</span>
            <div className="flex flex-wrap gap-2">
              {poolAvailability.map(({ word, used }, idx) => (
                <button
                  key={`${word}-${idx}`}
                  type="button"
                  disabled={used}
                  onClick={() => onUpdateAnswer([...currentArr, word])}
                  className={`min-h-[44px] px-3.5 py-2 rounded-lg border font-chinese text-base font-medium transition-colors cursor-pointer tap-press ${
                    used
                      ? 'bg-surface-muted border-line text-ink-subtle opacity-40 cursor-not-allowed'
                      : 'bg-surface border-line text-ink hover:border-primary'
                  }`}
                >
                  {word}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {qKind === 'pinyin_type' && (
        <div className="space-y-2">
          <label className="block text-sm font-medium text-ink">
            Ketik Pinyin yang tepat
          </label>
          <Input
            value={currentTyped}
            onChange={(e) => onUpdateAnswer(e.target.value)}
            placeholder="Contoh: ni3 hao3 atau nǐ hǎo"
          />
          <p className="text-xs text-ink-muted">
            Tulis dengan tanda nada (nǐ hǎo) atau angka nada 1–4 (ni3 hao3). Spasi bersifat opsional.
          </p>
        </div>
      )}

      <div className="hidden lg:flex items-center justify-between pt-3 border-t border-line">
        <Button variant="secondary" disabled={currentIndex === 0} onClick={onPrev}>
          Soal Sebelumnya
        </Button>
        <Button disabled={currentIndex === totalQuestions - 1} onClick={onNext}>
          Soal Berikutnya
        </Button>
      </div>
    </Card>
  );
};
