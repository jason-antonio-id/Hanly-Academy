import React from 'react';
import { Button, Card, FormField, Input, Textarea } from '../ui';
import {
  LessonPhaseActivityRole,
  LessonPlanPhase,
  LessonVocabItem,
} from '../../store/types';
import { AiLessonSectionKey, AiSectionRefineAction } from '../../services/ai';

const ROLE_META: Record<LessonPhaseActivityRole, { label: string; desc: string }> = {
  A: { label: 'A · Guru Aktif', desc: 'Guru memodelkan / menjelaskan' },
  I: { label: 'I · Siswa Mandiri', desc: 'Siswa berlatih / berpasangan' },
  AI: { label: 'AI · Bantu Latihan', desc: 'Latihan pelafalan / kartu kata' },
};

interface LessonVocabCardProps {
  vocabulary: LessonVocabItem[];
  onAddVocab: () => void;
  onUpdateVocab: (idx: number, patch: Partial<LessonVocabItem>) => void;
  onRemoveVocab: (idx: number) => void;
}

export const LessonVocabCard: React.FC<LessonVocabCardProps> = ({
  vocabulary,
  onAddVocab,
  onUpdateVocab,
  onRemoveVocab,
}) => (
  <Card padding="md" className="space-y-3">
    <div className="flex items-center justify-between gap-2">
      <h3 className="text-base font-semibold text-ink">Kosakata Inti ({vocabulary.length})</h3>
      <Button size="sm" variant="secondary" icon="add" onClick={onAddVocab}>
        Tambah Kata
      </Button>
    </div>
    <div className="space-y-2.5">
      {vocabulary.map((vocab, idx) => (
        <div
          key={idx}
          className="p-3 rounded-xl bg-canvas border border-line grid grid-cols-1 sm:grid-cols-12 gap-2 items-center"
        >
          <div className="sm:col-span-3">
            <Input
              value={vocab.hanzi}
              onChange={(e) => onUpdateVocab(idx, { hanzi: e.target.value })}
              placeholder="Hanzi"
              className="font-chinese"
            />
          </div>
          <div className="sm:col-span-3">
            <Input
              value={vocab.pinyin}
              onChange={(e) => onUpdateVocab(idx, { pinyin: e.target.value })}
              placeholder="Pinyin bertanda nada"
            />
          </div>
          <div className="sm:col-span-5">
            <Input
              value={vocab.meaning}
              onChange={(e) => onUpdateVocab(idx, { meaning: e.target.value })}
              placeholder="Arti dalam Bahasa Indonesia"
            />
          </div>
          <div className="sm:col-span-1 flex justify-end">
            <Button
              size="sm"
              variant="ghost"
              icon="close"
              onClick={() => onRemoveVocab(idx)}
              aria-label="Hapus kosakata"
            />
          </div>
        </div>
      ))}
    </div>
  </Card>
);

interface LessonPhasesCardProps {
  phases: LessonPlanPhase[];
  durationMinutes: number;
  totalPhaseMinutes: number;
  durationValid: boolean;
  refiningKey: string | null;
  onAddPhase: () => void;
  onMovePhase: (index: number, delta: -1 | 1) => void;
  onUpdatePhase: (idx: number, patch: Partial<LessonPlanPhase>) => void;
  onRemovePhase: (idx: number) => void;
  onRefinePhase: (section: AiLessonSectionKey, action: AiSectionRefineAction, phaseId: string) => void;
}

export const LessonPhasesCard: React.FC<LessonPhasesCardProps> = ({
  phases,
  durationMinutes,
  totalPhaseMinutes,
  durationValid,
  refiningKey,
  onAddPhase,
  onMovePhase,
  onUpdatePhase,
  onRemovePhase,
  onRefinePhase,
}) => (
  <Card padding="md" className="space-y-3">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div>
        <h3 className="text-base font-semibold text-ink">Alur Aktivitas Sesi</h3>
        <p className={`text-xs mt-0.5 ${durationValid ? 'text-success' : 'text-warning font-medium'}`}>
          Total durasi fase: {totalPhaseMinutes} / {durationMinutes} menit
          {!durationValid && ' (Sesuaikan agar tepat sama dengan durasi sesi)'}
        </p>
      </div>
      <Button size="sm" variant="secondary" icon="add" onClick={onAddPhase}>
        Tambah Fase
      </Button>
    </div>

    <div className="space-y-3">
      {phases.map((phase, idx) => (
        <div key={phase.id} className="p-3.5 rounded-xl bg-canvas border border-line space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 flex-1 min-w-[200px]">
              <span className="text-xs font-semibold text-ink-subtle tabular-nums">#{idx + 1}</span>
              <Input
                value={phase.title}
                onChange={(e) => onUpdatePhase(idx, { title: e.target.value })}
              />
            </div>
            <div className="flex items-center gap-1.5">
              <Input
                type="number"
                min={5}
                max={120}
                value={phase.durationMinutes}
                onChange={(e) =>
                  onUpdatePhase(idx, { durationMinutes: Math.max(5, Number(e.target.value) || 5) })
                }
                className="w-20 text-center"
              />
              <span className="text-xs text-ink-muted">mnt</span>
              <Button
                size="sm"
                variant="ghost"
                icon="arrow_upward"
                disabled={idx === 0}
                onClick={() => onMovePhase(idx, -1)}
                aria-label="Naikkan fase"
              />
              <Button
                size="sm"
                variant="ghost"
                icon="arrow_downward"
                disabled={idx === phases.length - 1}
                onClick={() => onMovePhase(idx, 1)}
                aria-label="Turunkan fase"
              />
              <Button
                size="sm"
                variant="ghost"
                icon="delete"
                disabled={phases.length <= 1}
                onClick={() => onRemovePhase(idx)}
                aria-label="Hapus fase"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-ink-muted">Peran aktivitas:</span>
            {(['A', 'I', 'AI'] as LessonPhaseActivityRole[]).map((role) => (
              <button
                key={role}
                type="button"
                onClick={() => onUpdatePhase(idx, { role })}
                title={ROLE_META[role].desc}
                className={`min-h-[34px] px-2.5 rounded-lg border text-xs font-medium cursor-pointer transition-colors ${
                  phase.role === role
                    ? 'bg-primary-soft text-primary border-primary-border font-semibold'
                    : 'bg-surface text-ink-muted border-line hover:text-ink'
                }`}
              >
                {ROLE_META[role].label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <FormField label="Langkah guru">
              <Textarea
                rows={2}
                value={phase.teacherSteps}
                onChange={(e) => onUpdatePhase(idx, { teacherSteps: e.target.value })}
              />
            </FormField>
            <FormField label="Aktivitas siswa">
              <Textarea
                rows={2}
                value={phase.studentActivity}
                onChange={(e) => onUpdatePhase(idx, { studentActivity: e.target.value })}
              />
            </FormField>
          </div>

          <FormField label="Target kalimat Mandarin">
            <Input
              value={phase.targetMandarin}
              onChange={(e) => onUpdatePhase(idx, { targetMandarin: e.target.value })}
              className="font-chinese"
            />
          </FormField>

          <div className="flex flex-wrap items-center justify-end gap-1.5">
            <Button
              size="sm"
              variant="ghost"
              disabled={refiningKey !== null}
              onClick={() => onRefinePhase('phases', 'shorten', phase.id)}
            >
              Persingkat fase
            </Button>
            <Button
              size="sm"
              variant="ghost"
              disabled={refiningKey !== null}
              onClick={() => onRefinePhase('phases', 'simplify', phase.id)}
            >
              Sederhanakan
            </Button>
          </div>
        </div>
      ))}
    </div>
  </Card>
);
