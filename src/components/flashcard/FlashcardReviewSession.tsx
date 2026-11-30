import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { FlashcardEntity, FlashcardType, Sm2Rating } from '../../store/db';
import { showToast } from '../../utils/toast';
import { motion, useMotionSafe } from '../../lib/motion';
import { Badge, Button, Card, EmptyState, IconButton, SegmentedControl } from '../ui';

type SpeechRecCtor = new () => {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((ev: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
};

function getSpeechRecognitionCtor(): SpeechRecCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecCtor;
    webkitSpeechRecognition?: SpeechRecCtor;
  };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

interface FlashcardReviewSessionProps {
  cards: FlashcardEntity[];
  allTypeCards: FlashcardEntity[];
  activeType: FlashcardType;
  hasSpeakingCoach: boolean;
  onRate: (cardId: string, rating: Sm2Rating) => void;
  onAddNew: () => void;
}

export const FlashcardReviewSession: React.FC<FlashcardReviewSessionProps> = ({
  cards,
  allTypeCards,
  activeType,
  hasSpeakingCoach,
  onRate,
  onAddNew,
}) => {
  const navigate = useNavigate();
  const reduced = useMotionSafe();
  const [reviewStyle, setReviewStyle] = useState<'flip' | 'quiz'>('flip');
  const [flipped, setFlipped] = useState(false);
  const [cardIndex, setCardIndex] = useState(0);
  const [quizChoice, setQuizChoice] = useState<string | null>(null);
  const [sessionReviewed, setSessionReviewed] = useState(0);
  const [sessionGood, setSessionGood] = useState(0);

  const speechCtor = useMemo(() => getSpeechRecognitionCtor(), []);
  const [listening, setListening] = useState(false);
  const [spokenResult, setSpokenResult] = useState<{ transcript: string; matched: boolean } | null>(null);

  const safeIndex = cards.length > 0 ? cardIndex % cards.length : 0;
  const activeCard = cards[safeIndex] || null;

  const speakChinese = (text: string) => {
    if (!text) return;
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = 'zh-CN';
      u.rate = 0.85;
      window.speechSynthesis.speak(u);
    } else {
      showToast('Browser tidak mendukung pemutaran suara.');
    }
  };

  const handlePracticeSpeech = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!speechCtor || !activeCard || listening) return;
    const targetText = activeCard.kalimat?.hanzi || activeCard.soal?.hanzi || activeCard.hanzi;
    setSpokenResult(null);
    setListening(true);
    try {
      const rec = new speechCtor();
      rec.lang = 'zh-CN';
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      rec.onresult = (ev) => {
        const transcript = ev.results?.[0]?.[0]?.transcript?.trim() || '';
        const cleanT = transcript.replace(/[\s。，？！.,?!]/g, '');
        const cleanRef = targetText.replace(/[\s。，？！.,?!]/g, '');
        const matched = cleanT.length > 0 && (cleanT.includes(cleanRef) || cleanRef.includes(cleanT));
        setSpokenResult({ transcript, matched });
        setListening(false);
      };
      rec.onerror = () => {
        setListening(false);
        showToast('Tidak dapat mengenali suara. Coba ucapkan lebih jelas.');
      };
      rec.onend = () => setListening(false);
      rec.start();
    } catch {
      setListening(false);
      showToast('Fitur mikrofon tidak tersedia di perangkat ini.');
    }
  };

  const quizChoices = useMemo(() => {
    if (!activeCard) return [];
    if (activeType === 'soal' && activeCard.soal?.options && activeCard.soal.options.length > 0) {
      return activeCard.soal.options.map((o) => (o.pinyin ? `${o.text} (${o.pinyin})` : o.text));
    }
    const correct = activeCard.kalimat?.meaningId || activeCard.meaningId || activeCard.meaning;
    const distractors = allTypeCards
      .filter((c) => c.id !== activeCard.id)
      .map((c) => c.kalimat?.meaningId || c.meaningId || c.meaning)
      .filter((m, idx, arr) => m && m !== correct && arr.indexOf(m) === idx)
      .slice(0, 3);
    const all = [correct, ...distractors];
    return all.sort((a, b) => a.localeCompare(b));
  }, [activeCard, activeType, allTypeCards]);

  const handleRateCard = (rating: Sm2Rating) => {
    if (!activeCard) return;
    onRate(activeCard.id, rating);
    setSessionReviewed((n) => n + 1);
    if (rating >= 2) setSessionGood((n) => n + 1);
    setFlipped(false);
    setQuizChoice(null);
    setSpokenResult(null);
    setCardIndex((i) => (cards.length > 1 ? i % (cards.length - 1) : 0));
  };

  if (!activeCard) {
    if (sessionReviewed > 0) {
      return (
        <Card padding="lg" className="text-center space-y-3">
          <div className="w-11 h-11 rounded-full bg-success-soft text-success mx-auto flex items-center justify-center">
            <span className="material-symbols-outlined text-[24px]">task_alt</span>
          </div>
          <h3 className="text-base font-semibold text-ink">Sesi Tinjauan Selesai</h3>
          <p className="text-xs text-ink-muted">
            Kamu meninjau {sessionReviewed} kartu ({sessionGood} dikuasai baik/mudah).
          </p>
          <div className="flex justify-center gap-2">
            <Button
              size="sm"
              variant="secondary"
              onClick={() => {
                setSessionReviewed(0);
                setSessionGood(0);
              }}
            >
              Tutup Ringkasan
            </Button>
          </div>
        </Card>
      );
    }
    return (
      <EmptyState
        icon="check_circle"
        title="Tidak Ada Kartu Jatuh Tempo"
        description="Semua kartu di dek ini sudah ditinjau hari ini, atau tambahkan kartu baru."
        action={
          <Button size="sm" icon="add" onClick={onAddNew}>
            Tambah Kartu
          </Button>
        }
      />
    );
  }

  const speechText = activeCard.kalimat?.hanzi || activeCard.soal?.hanzi || activeCard.hanzi;
  const frontMeaning = activeCard.kalimat?.meaningId || activeCard.meaningId || activeCard.meaning;
  const correctAnswerLabel = activeCard.soal?.correctAnswer || frontMeaning;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs text-ink-muted tabular-nums">
          Kartu {safeIndex + 1} dari {cards.length}
          {sessionReviewed > 0 ? ` · ${sessionReviewed} ditinjau sesi ini` : ''}
        </span>
        {(quizChoices.length >= 2 || activeType === 'soal') && (
          <SegmentedControl
            value={reviewStyle}
            onChange={(next) => {
              setReviewStyle(next);
              setFlipped(false);
              setQuizChoice(null);
            }}
            items={[
              { id: 'flip', label: 'Balik Kartu' },
              { id: 'quiz', label: 'Kuis Cepat' },
            ]}
          />
        )}
      </div>

      <motion.div
        onClick={() => {
          if (reviewStyle === 'flip') setFlipped((f) => !f);
        }}
        animate={reduced ? undefined : { scale: flipped ? 1.004 : 1 }}
        transition={{ duration: 0.16 }}
        className={`bg-surface rounded-xl border border-line p-5 sm:p-8 min-h-[230px] flex flex-col items-center justify-center text-center relative ${
          reviewStyle === 'flip' ? 'cursor-pointer select-none' : ''
        }`}
      >
        <div className="w-full flex items-center justify-between gap-2 mb-4">
          <Badge tone="neutral">
            {activeType === 'kosakata' ? 'Kosakata' : activeType === 'kalimat' ? 'Kalimat' : 'Soal'}
          </Badge>
          <div className="flex items-center gap-1.5">
            {hasSpeakingCoach && activeType !== 'soal' && (
              <Button
                size="sm"
                variant="secondary"
                icon="record_voice_over"
                onClick={(e) => {
                  e.stopPropagation();
                  navigate(
                    `/siswa/latihan/ucapan?text=${encodeURIComponent(speechText)}&pinyin=${encodeURIComponent(
                      activeCard.pinyin
                    )}`
                  );
                }}
              >
                AI Coach
              </Button>
            )}
            {speechCtor && activeType !== 'soal' && (
              <Button
                size="sm"
                variant={listening ? 'primary' : 'secondary'}
                icon={listening ? 'hearing' : 'mic'}
                onClick={handlePracticeSpeech}
              >
                {listening ? 'Mendengar...' : 'Ucapkan'}
              </Button>
            )}
            <IconButton
              icon="volume_up"
              label="Putar audio Mandarin"
              variant="surface"
              onClick={(e) => {
                e.stopPropagation();
                speakChinese(speechText);
              }}
            />
          </div>
        </div>

        {reviewStyle === 'quiz' ? (
          <div className="w-full max-w-lg space-y-4 text-left">
            <div className="text-center space-y-1.5">
              {activeType === 'soal' && activeCard.soal?.questionPrompt && (
                <p className="text-xs font-medium text-ink-muted">{activeCard.soal.questionPrompt}</p>
              )}
              <p className="font-chinese font-semibold text-2xl sm:text-3xl text-ink">{speechText}</p>
              {activeType === 'soal' && activeCard.soal?.pinyin && (
                <p className="text-xs text-primary">{activeCard.soal.pinyin}</p>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {quizChoices.map((opt) => {
                const isPicked = quizChoice === opt;
                const isRight =
                  opt === correctAnswerLabel ||
                  correctAnswerLabel.includes(opt) ||
                  opt.includes(correctAnswerLabel);
                let toneCls = 'bg-canvas border-line text-ink hover:border-primary/60';
                if (quizChoice) {
                  if (isRight) toneCls = 'bg-success-soft border-success-border text-ink font-medium';
                  else if (isPicked) toneCls = 'bg-danger-soft border-danger-border text-ink';
                }
                return (
                  <button
                    key={opt}
                    type="button"
                    disabled={Boolean(quizChoice)}
                    onClick={() => {
                      setQuizChoice(opt);
                      setFlipped(true);
                    }}
                    className={`min-h-[44px] px-3 py-2 rounded-lg border text-xs text-left transition-colors cursor-pointer ${toneCls}`}
                  >
                    {opt}
                  </button>
                );
              })}
            </div>

            {quizChoice && (
              <div className="p-3 rounded-lg bg-canvas border border-line text-xs space-y-1">
                <p className="font-semibold text-ink">Jawaban: {correctAnswerLabel}</p>
                {(activeCard.soal?.explanation || activeCard.kalimat?.grammarNote || activeCard.example) && (
                  <p className="text-ink-muted">
                    {activeCard.soal?.explanation || activeCard.kalimat?.grammarNote || activeCard.example}
                  </p>
                )}
              </div>
            )}
          </div>
        ) : !flipped ? (
          <div className="space-y-2.5 max-w-lg">
            <p className="text-xs text-ink-muted">Sisi Depan · Ketuk untuk melihat jawaban</p>
            {activeType === 'soal' && activeCard.soal?.questionPrompt && (
              <p className="text-sm font-medium text-ink">{activeCard.soal.questionPrompt}</p>
            )}
            <p
              className={`font-chinese font-semibold text-ink ${
                activeType === 'kosakata' ? 'text-4xl sm:text-5xl' : 'text-xl sm:text-2xl leading-relaxed'
              }`}
            >
              {speechText}
            </p>
            {activeType === 'soal' && activeCard.soal?.options && activeCard.soal.options.length > 0 && (
              <div className="grid grid-cols-2 gap-1.5 pt-2 text-left">
                {activeCard.soal.options.slice(0, 4).map((opt, idx) => (
                  <div key={idx} className="px-2.5 py-1.5 rounded-lg bg-canvas border border-line text-xs">
                    <span className="font-medium mr-1">{String.fromCharCode(65 + idx)}.</span>
                    <span className="font-chinese">{opt.text}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-2.5 max-w-lg">
            {activeType === 'soal' ? (
              <>
                <Badge tone="success">Kunci: {correctAnswerLabel}</Badge>
                {activeCard.soal?.userAnswer && (
                  <p className="text-xs text-ink-muted">Jawaban sebelumnya: {activeCard.soal.userAnswer}</p>
                )}
                <p className="font-chinese text-lg font-semibold text-ink">{speechText}</p>
                {(activeCard.soal?.explanation || activeCard.example) && (
                  <p className="text-xs text-ink-muted bg-canvas p-3 rounded-lg border border-line text-left leading-relaxed">
                    {activeCard.soal?.explanation || activeCard.example}
                  </p>
                )}
              </>
            ) : (
              <>
                <p className="text-base font-medium text-primary">{activeCard.kalimat?.pinyin || activeCard.pinyin}</p>
                <p className="font-chinese font-semibold text-2xl sm:text-3xl text-ink">{speechText}</p>
                <p className="text-base font-semibold text-ink">{frontMeaning}</p>
                {(activeCard.kalimat?.grammarNote || activeCard.example) && (
                  <p className="text-xs text-ink-muted bg-canvas p-3 rounded-lg border border-line">
                    {activeCard.kalimat?.grammarNote || activeCard.example}
                  </p>
                )}
              </>
            )}
          </div>
        )}

        {speechCtor && spokenResult && (
          <div
            onClick={(e) => e.stopPropagation()}
            className="mt-4 px-3 py-2 rounded-lg border border-line bg-canvas flex items-center gap-2 text-xs"
          >
            <span className="text-ink-muted">
              Terdengar: <span className="font-chinese font-semibold text-ink">{spokenResult.transcript || '—'}</span>
            </span>
            <Badge tone={spokenResult.matched ? 'success' : 'warning'}>
              {spokenResult.matched ? 'Cocok' : 'Coba lagi'}
            </Badge>
          </div>
        )}
      </motion.div>

      {flipped && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          {[
            { rating: 0 as Sm2Rating, label: 'Lagi', sub: 'Ulangi hari ini', variant: 'danger' as const },
            { rating: 1 as Sm2Rating, label: 'Sulit', sub: 'Interval pendek', variant: 'secondary' as const },
            { rating: 2 as Sm2Rating, label: 'Baik', sub: 'Interval standar', variant: 'primary' as const },
            { rating: 3 as Sm2Rating, label: 'Mudah', sub: 'Interval panjang', variant: 'secondary' as const },
          ].map((btn) => (
            <button
              key={btn.rating}
              type="button"
              onClick={() => handleRateCard(btn.rating)}
              className={`min-h-[48px] p-2.5 rounded-xl border text-center cursor-pointer tap-press transition-colors ${
                btn.variant === 'primary'
                  ? 'bg-primary text-white border-primary hover:bg-primary-dark'
                  : btn.variant === 'danger'
                  ? 'bg-primary-soft text-primary-dark border-primary-border hover:bg-primary hover:text-white'
                  : 'bg-surface text-ink border-line hover:bg-canvas'
              }`}
            >
              <p className="text-sm font-semibold">{btn.label}</p>
              <p className={`text-xs ${btn.variant === 'primary' ? 'text-white/80' : 'text-ink-muted'}`}>{btn.sub}</p>
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
