import React, { useState } from 'react';
import { Badge, Button, Card, FormField, Input, Select, Textarea } from '../ui';
import type { QuizQuestion } from '../../types';

interface QuestionReviewCardProps {
  question: QuizQuestion;
  index: number;
  isRegenerating?: boolean;
  onUpdate: (patch: Partial<QuizQuestion>) => void;
  onApprove: () => void;
  onReject: () => void;
  onRegenerateOne?: (source: 'gemini' | 'simulation') => void;
  onReport?: () => void;
}

export const QuestionReviewCard: React.FC<QuestionReviewCardProps> = ({
  question,
  index,
  isRegenerating = false,
  onUpdate,
  onApprove,
  onReject,
  onRegenerateOne,
  onReport,
}) => {
  const [editing, setEditing] = useState(false);

  const statusBadge =
    question.reviewStatus === 'approved'
      ? { label: 'Disetujui Guru', tone: 'success' as const }
      : question.reviewStatus === 'rejected'
      ? { label: 'Ditolak', tone: 'danger' as const }
      : { label: 'Draf AI (Menunggu Cek)', tone: 'warning' as const };

  const hasIssues = Boolean(question.aiIssues && question.aiIssues.length > 0);
  const confidencePct =
    typeof question.aiConfidence === 'number' ? Math.round(question.aiConfidence * 100) : null;

  return (
    <Card padding="md" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold text-ink-subtle tabular-nums">Soal #{index + 1}</span>
          <Badge tone={statusBadge.tone}>{statusBadge.label}</Badge>
          <span className="text-xs text-ink-muted">
            {question.section} · {question.type}
            {hasIssues ? ` · ${question.aiIssues?.length} catatan cek` : ''}
            {confidencePct !== null ? ` · ${confidencePct}%` : ''}
            {question.editedFromAi ? ' · Disunting' : ''}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <Button size="sm" variant="ghost" icon={editing ? 'check' : 'edit'} onClick={() => setEditing(!editing)}>
            {editing ? 'Selesai' : 'Sunting'}
          </Button>
          {onReport && (
            <Button size="sm" variant="ghost" icon="flag" onClick={onReport} aria-label="Laporkan soal ini" />
          )}
        </div>
      </div>

      {hasIssues && (
        <div className="p-2.5 rounded-lg bg-warning-soft border border-warning-border text-warning text-xs space-y-1">
          <p className="font-semibold">Catatan Pemeriksaan Otomatis:</p>
          <ul className="list-disc pl-4 space-y-0.5">
            {question.aiIssues?.map((issue, idx) => (
              <li key={idx}>{issue}</li>
            ))}
          </ul>
        </div>
      )}

      {!editing ? (
        <div className="space-y-2">
          <p className="font-chinese text-base text-ink leading-relaxed">{question.sentenceChinese}</p>
          {question.sentencePinyin && (
            <p className="text-xs text-ink-muted">{question.sentencePinyin}</p>
          )}
          {question.ttsText && (
            <p className="text-xs text-ink-muted bg-canvas px-3 py-2 rounded-lg border border-line">
              <strong className="text-ink font-medium">Naskah Audio:</strong> {question.ttsText}
            </p>
          )}
          {question.translation && (
            <p className="text-xs text-ink-muted italic">{question.translation}</p>
          )}

          {question.options && question.options.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
              {question.options.map((opt, oIdx) => {
                const isCorrect = oIdx === question.correctIndex;
                return (
                  <div
                    key={oIdx}
                    className={`px-3 py-2 rounded-lg border text-xs flex items-center justify-between gap-2 ${
                      isCorrect
                        ? 'bg-success-soft border-success-border text-success font-semibold'
                        : 'bg-canvas border-line text-ink'
                    }`}
                  >
                    <span className="font-chinese text-sm">
                      {String.fromCharCode(65 + oIdx)}. {opt.text}
                    </span>
                    {opt.pinyin && <span className="text-xs text-ink-muted">{opt.pinyin}</span>}
                  </div>
                );
              })}
            </div>
          )}

          {question.arrangedWords && question.arrangedWords.length > 0 && (
            <div className="flex flex-wrap gap-1.5 pt-1">
              {question.arrangedWords.map((w, wIdx) => (
                <span key={wIdx} className="px-2.5 py-1 rounded-lg bg-canvas border border-line font-chinese text-sm">
                  {w}
                </span>
              ))}
            </div>
          )}

          {question.acceptedPinyin && question.acceptedPinyin.length > 0 && (
            <p className="text-xs text-ink-muted">
              Jawaban Pinyin diterima: <strong className="text-ink font-medium">{question.acceptedPinyin.join(', ')}</strong>
            </p>
          )}

          <p className="text-xs text-ink-muted bg-canvas p-2.5 rounded-lg border border-line leading-relaxed">
            <strong className="text-ink font-medium">Pembahasan:</strong> {question.explanation}
          </p>
        </div>
      ) : (
        <div className="space-y-3 pt-1 border-t border-line">
          <FormField label="Kalimat soal (Hanzi)">
            <Input
              value={question.sentenceChinese}
              onChange={(e) => onUpdate({ sentenceChinese: e.target.value, editedFromAi: true })}
              className="font-chinese"
            />
          </FormField>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <FormField label="Pinyin kalimat (tanda nada)">
              <Input
                value={question.sentencePinyin}
                onChange={(e) => onUpdate({ sentencePinyin: e.target.value, editedFromAi: true })}
              />
            </FormField>
            <FormField label="Terjemahan">
              <Input
                value={question.translation}
                onChange={(e) => onUpdate({ translation: e.target.value, editedFromAi: true })}
              />
            </FormField>
          </div>
          {question.options && question.options.length > 0 && (
            <div className="space-y-2">
              <FormField label="Opsi jawaban & kunci">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {question.options.map((opt, oIdx) => (
                    <div key={oIdx} className="flex items-center gap-1.5">
                      <Input
                        value={opt.text}
                        onChange={(e) => {
                          const nextOpts = question.options.map((o, k) =>
                            k === oIdx ? { ...o, text: e.target.value } : o
                          );
                          onUpdate({ options: nextOpts, editedFromAi: true });
                        }}
                        className="font-chinese"
                      />
                    </div>
                  ))}
                </div>
              </FormField>
              <FormField label="Kunci jawaban benar">
                <Select
                  value={String(question.correctIndex)}
                  onChange={(e) => onUpdate({ correctIndex: Number(e.target.value), editedFromAi: true })}
                >
                  {question.options.map((opt, oIdx) => (
                    <option key={oIdx} value={String(oIdx)}>
                      Opsi {String.fromCharCode(65 + oIdx)}: {opt.text}
                    </option>
                  ))}
                </Select>
              </FormField>
            </div>
          )}
          <FormField label="Pembahasan (maks 70 kata)">
            <Textarea
              rows={2}
              value={question.explanation}
              onChange={(e) => onUpdate({ explanation: e.target.value, editedFromAi: true })}
            />
          </FormField>
        </div>
      )}

      <div className="pt-2 border-t border-line flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant={question.reviewStatus === 'approved' ? 'primary' : 'secondary'}
            icon="check_circle"
            onClick={onApprove}
          >
            Setujui
          </Button>
          <Button
            size="sm"
            variant={question.reviewStatus === 'rejected' ? 'danger' : 'ghost'}
            icon="cancel"
            onClick={onReject}
          >
            Tolak
          </Button>
        </div>

        {onRegenerateOne && (
          <div className="flex flex-wrap items-center gap-1.5">
            <Button
              size="sm"
              variant="ghost"
              icon="science"
              loading={isRegenerating}
              onClick={() => onRegenerateOne('simulation')}
            >
              Ulang Simulasi
            </Button>
            <Button
              size="sm"
              variant="ghost"
              icon="refresh"
              loading={isRegenerating}
              onClick={() => onRegenerateOne('gemini')}
            >
              Ulang Gemini
            </Button>
          </div>
        )}
      </div>
    </Card>
  );
};
