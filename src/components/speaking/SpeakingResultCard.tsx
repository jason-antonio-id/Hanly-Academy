import React from 'react';
import { Badge, Button, Card } from '../ui';
import type { AiSpeechOutput } from '../../services/ai';

interface SpeakingResultCardProps {
  result: AiSpeechOutput;
  requestedReview: boolean;
  onRequestTeacherReview: () => void;
}

export const SpeakingResultCard: React.FC<SpeakingResultCardProps> = ({
  result,
  requestedReview,
  onRequestTeacherReview,
}) => {
  const scoreRange = result.estimatedScore || result.rangeScore;
  const confidenceVal = result.overallConfidence ?? result.confidence;
  const toneNotes = result.toneFlags?.length ? result.toneFlags : result.toneNotes;

  return (
    <Card padding="md" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Badge tone="neutral">Perkiraan AI, bukan penilaian resmi</Badge>
        <span className="text-lg font-semibold text-primary tabular-nums">
          Kisaran {scoreRange.low}–{scoreRange.high}
        </span>
      </div>

      {confidenceVal < 0.5 && (
        <div className="p-3 rounded-xl bg-warning-soft border border-warning-border space-y-2 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="warning">Hasil belum pasti</Badge>
            <span className="text-ink-muted tabular-nums">
              Keyakinan {Math.round(confidenceVal * 100)}%
            </span>
          </div>
          <p className="font-medium text-ink">
            Audio mungkin kurang jelas atau terlalu singkat. Anda bisa meminta Laoshi mendengarkan langsung.
          </p>
          <Button
            size="sm"
            variant={requestedReview ? 'ghost' : 'secondary'}
            icon={requestedReview ? 'check' : 'chat'}
            disabled={requestedReview}
            onClick={onRequestTeacherReview}
          >
            {requestedReview ? 'Permintaan Terkirim ke Laoshi' : 'Minta Laoshi mendengarkan'}
          </Button>
        </div>
      )}

      {(result.transcriptHanzi || result.transcript) && (
        <div className="p-3 rounded-xl bg-canvas border border-line space-y-1 text-xs">
          <p className="font-semibold text-ink">Transkrip Terdengar:</p>
          <p className="font-chinese text-base text-ink">{result.transcriptHanzi || result.transcript}</p>
          <p className="text-ink-muted">{result.transcriptPinyin || result.pinyinGuess}</p>
        </div>
      )}

      {result.wordMatches && result.wordMatches.length > 0 && (
        <div className="space-y-1.5">
          <p className="text-xs font-semibold text-ink">Kecocokan per Kata:</p>
          <div className="flex flex-wrap gap-2">
            {result.wordMatches.map((wm, idx) => {
              const toneClass =
                wm.status === 'match'
                  ? 'bg-success-soft border-success-border text-ink'
                  : wm.status === 'close'
                  ? 'bg-warning-soft border-warning-border text-ink'
                  : 'bg-danger-soft border-danger-border text-ink';
              return (
                <div key={idx} className={`px-2.5 py-1.5 rounded-lg border text-xs ${toneClass}`}>
                  <p className="font-chinese font-semibold text-sm">{wm.word}</p>
                  {(wm.pinyin || wm.expectedPinyin) && (
                    <p className="text-xs text-ink-muted">{wm.pinyin || wm.expectedPinyin}</p>
                  )}
                  {wm.note && <p className="text-xs text-ink-muted mt-0.5">{wm.note}</p>}
                </div>
              );
            })}
          </div>
        </div>
      )}

      <p className="text-sm text-ink leading-relaxed">{result.fluencyNote}</p>

      {toneNotes && toneNotes.length > 0 && (
        <div className="space-y-1 text-xs">
          <p className="font-semibold text-ink">Catatan Nada:</p>
          <ul className="list-disc pl-5 space-y-1 text-ink-muted">
            {toneNotes.map((note, idx) => (
              <li key={idx}>{note}</li>
            ))}
          </ul>
        </div>
      )}

      {result.tips && result.tips.length > 0 && (
        <div className="p-3 rounded-xl bg-canvas border border-line text-xs space-y-1">
          <p className="font-semibold text-ink">Tips Perbaikan:</p>
          <ul className="list-disc pl-5 space-y-0.5 text-ink-muted">
            {result.tips.slice(0, 3).map((tip, idx) => (
              <li key={idx}>{tip}</li>
            ))}
          </ul>
        </div>
      )}
    </Card>
  );
};
