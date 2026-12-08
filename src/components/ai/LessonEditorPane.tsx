import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Badge, Button, Card, FormField, Input } from '../ui';
import { LessonApproveSheet, LessonHistorySheet } from './LessonEditorModals';
import { LessonPhasesCard, LessonVocabCard } from './LessonVocabPhasesCards';
import { StickyActionBar } from '../mobile/ActionBars';
import { RichTextEditor } from '../RichTextEditor';
import {
  EDUCATION_LEVEL_LABELS,
  LessonPlanEntity,
  LessonPlanPhase,
  LessonPlanSnapshot,
  LessonVocabItem,
} from '../../store/types';
import {
  aiGateway,
  AiLessonSectionKey,
  AiSectionRefineAction,
  checkLessonDurationSum,
  runSimulatedLessonRefinement,
} from '../../services/ai';
import { createUniqueId } from '../../lib/id';
import { plainText } from '../../lib/sanitize';
import { AiBadge } from './AiTransparencySheet';
import { createLessonSyllabusAttachment, downloadLessonSyllabusFile } from './LessonPrintExport';

interface LessonEditorPaneProps {
  lesson: LessonPlanEntity;
  teacherId?: string;
  onSave: (
    updated: LessonPlanEntity,
    options?: { note?: string }
  ) => LessonPlanEntity;
  onApprove: (
    lessonId: string,
    checklist: NonNullable<LessonPlanEntity['approvedChecklist']>
  ) => void;
  onMarkInReview: (lessonId: string) => void;
  onRestoreVersion: (lessonId: string, version: number) => void;
  onGenerateQuestionsFromLesson: (lesson: LessonPlanEntity) => void;
  onOpenTransparency: (context: {
    targetType: 'lesson';
    targetId: string;
    targetTitle: string;
    runId?: string;
  }) => void;
}

export const LessonEditorPane: React.FC<LessonEditorPaneProps> = ({
  lesson,
  teacherId = 'tea-1',
  onSave,
  onApprove,
  onMarkInReview,
  onRestoreVersion,
  onGenerateQuestionsFromLesson,
  onOpenTransparency,
}) => {
  const navigate = useNavigate();
  const [draft, setDraft] = useState<LessonPlanEntity>(lesson);
  const [dirty, setDirty] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [refiningKey, setRefiningKey] = useState<string | null>(null);
  const [showApproveModal, setShowApproveModal] = useState(false);
  const [showHistoryModal, setShowHistoryModal] = useState(false);
  const [isExportingAgenda, setIsExportingAgenda] = useState(false);
  const [refineSource, setRefineSource] = useState<'gemini' | 'simulation'>('gemini');

  const [checkObjectives, setCheckObjectives] = useState(
    lesson.approvedChecklist?.objectivesChecked ?? false
  );
  const [checkMandarin, setCheckMandarin] = useState(
    lesson.approvedChecklist?.mandarinAccurate ?? false
  );
  const [checkPacing, setCheckPacing] = useState(
    lesson.approvedChecklist?.pacingBalanced ?? false
  );

  useEffect(() => {
    setDraft(lesson);
    setDirty(false);
    setCheckObjectives(lesson.approvedChecklist?.objectivesChecked ?? false);
    setCheckMandarin(lesson.approvedChecklist?.mandarinAccurate ?? false);
    setCheckPacing(lesson.approvedChecklist?.pacingBalanced ?? false);
  }, [lesson]);

  const showNotice = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(null), 3500);
  };

  const durationCheck = checkLessonDurationSum(draft.phases, draft.durationMinutes);

  const updateSnapshotField = <K extends keyof LessonPlanSnapshot>(
    key: K,
    value: LessonPlanSnapshot[K]
  ) => {
    setDraft((prev) => ({ ...prev, [key]: value }));
    setDirty(true);
  };

  const handleSaveDraft = (note = 'Disunting oleh guru') => {
    const saved = onSave(draft, { note });
    setDraft(saved);
    setDirty(false);
    showNotice('Perubahan rencana pelajaran tersimpan.');
    return saved;
  };

  const handleRefine = async (
    section: AiLessonSectionKey,
    action: AiSectionRefineAction,
    phaseId?: string
  ) => {
    const busyKey = `${section}:${phaseId || 'all'}:${action}`;
    setRefiningKey(busyKey);
    try {
      const payload = {
        snapshot: draft,
        section,
        phaseId,
        action,
      };
      const res =
        refineSource === 'simulation'
          ? await runSimulatedLessonRefinement(payload, { teacherId })
          : await aiGateway.refineLessonSection(payload, { teacherId });
      const nextDraft: LessonPlanEntity = {
        ...draft,
        ...res.data,
      };
      setDraft(nextDraft);
      const saved = onSave(nextDraft, {
        note: `Perbarui bagian (${action} · ${refineSource === 'simulation' ? 'Simulasi' : 'Gemini AI'})`,
      });
      setDraft(saved);
      setDirty(false);
      showNotice(
        refineSource === 'simulation'
          ? 'Bagian diperbarui dengan data simulasi (tanpa kuota API).'
          : 'Bagian berhasil diperbarui melalui Gemini AI.'
      );
    } catch (err) {
      showNotice(err instanceof Error ? err.message : 'Gagal memperbarui bagian dengan AI.');
    } finally {
      setRefiningKey(null);
    }
  };

  const handleMovePhase = (index: number, delta: -1 | 1) => {
    const targetIdx = index + delta;
    if (targetIdx < 0 || targetIdx >= draft.phases.length) return;
    const next = [...draft.phases];
    const [moved] = next.splice(index, 1);
    next.splice(targetIdx, 0, moved);
    updateSnapshotField('phases', next);
  };

  const handlePhaseChange = (idx: number, patch: Partial<LessonPlanPhase>) => {
    const next = draft.phases.map((p, i) => (i === idx ? { ...p, ...patch } : p));
    updateSnapshotField('phases', next);
  };

  const handleAddPhase = () => {
    const nextPhase: LessonPlanPhase = {
      id: createUniqueId('phase'),
      title: 'Aktivitas Tambahan',
      durationMinutes: 10,
      role: 'I',
      teacherSteps: 'Berikan instruksi singkat dan contoh.',
      studentActivity: 'Siswa berlatih berpasangan.',
      targetMandarin: '请再练习一遍。',
    };
    updateSnapshotField('phases', [...draft.phases, nextPhase]);
  };

  const handleRemovePhase = (idx: number) => {
    if (draft.phases.length <= 1) return;
    updateSnapshotField(
      'phases',
      draft.phases.filter((_, i) => i !== idx)
    );
  };

  const handleVocabChange = (idx: number, patch: Partial<LessonVocabItem>) => {
    const next = draft.vocabulary.map((v, i) => (i === idx ? { ...v, ...patch } : v));
    updateSnapshotField('vocabulary', next);
  };

  const handleAddVocab = () => {
    updateSnapshotField('vocabulary', [
      ...draft.vocabulary,
      { hanzi: '', pinyin: '', meaning: '', exampleHanzi: '' },
    ]);
  };

  const handleShareAsMaterial = () => {
    const saved = dirty ? handleSaveDraft('Simpan sebelum bagikan materi') : draft;
    if (saved.status !== 'approved') {
      showNotice('Setujui rencana pelajaran terlebih dahulu sebelum dibagikan ke siswa.');
      setShowApproveModal(true);
      return;
    }
    const vocabLines = saved.vocabulary
      .map((v) => `<li><strong>${v.hanzi}</strong> (${v.pinyin}) — ${v.meaning}</li>`)
      .join('');
    const prefillHtml = `<p><strong>Fokus Tata Bahasa:</strong> ${plainText(saved.grammarFocus)}</p><p><strong>Kosakata Inti:</strong></p><ul>${vocabLines}</ul><p><strong>Tugas Rumah:</strong> ${plainText(saved.homeworkSuggestion)}</p>`;
    navigate('/guru/materi/baru', {
      state: {
        prefillMaterial: {
          title: saved.title,
          hanzi: saved.vocabulary[0]?.hanzi || saved.topic,
          level: saved.hskLevel,
          category: 'Tata Bahasa',
          description: prefillHtml,
          aiAssisted: saved.source === 'ai',
          aiRunId: saved.aiRunId,
          classId: saved.classId,
        },
      },
    });
  };

  const handleUseInAgenda = async () => {
    const saved = dirty ? handleSaveDraft('Simpan sebelum pakai di agenda') : draft;
    if (saved.status !== 'approved') {
      showNotice('Setujui rencana pelajaran terlebih dahulu sebelum dipasang ke agenda kelas.');
      setShowApproveModal(true);
      return;
    }
    setIsExportingAgenda(true);
    try {
      const attachment = await createLessonSyllabusAttachment(saved);
      navigate('/guru/jadwal', {
        state: {
          prefillAgenda: {
            title: saved.title,
            topic: saved.topic,
            notes: `Fokus tata bahasa: ${plainText(saved.grammarFocus)}\nTugas rumah: ${plainText(saved.homeworkSuggestion)}`,
            classId: saved.classId,
            attachments: [attachment],
          },
        },
      });
    } finally {
      setIsExportingAgenda(false);
    }
  };

  const statusBadge =
    draft.status === 'approved'
      ? { label: 'Disetujui Guru', tone: 'success' as const }
      : draft.status === 'in_review'
      ? { label: 'Dalam Review Guru', tone: 'warning' as const }
      : { label: 'Draf AI (Belum Disetujui)', tone: 'warning' as const };

  return (
    <div className="space-y-4 pb-20 lg:pb-4">
      {toastMsg && (
        <div className="p-3 rounded-xl bg-primary-soft border border-primary-border text-primary text-xs font-medium flex items-center gap-2">
          <span className="material-symbols-outlined text-[18px]">info</span>
          <span>{toastMsg}</span>
        </div>
      )}

      {/* Header Metadata Card */}
      <Card padding="md" className="space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1 min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone={statusBadge.tone}>{statusBadge.label}</Badge>
              <Badge tone="neutral">{draft.hskLevel}</Badge>
              <Badge tone="neutral">{EDUCATION_LEVEL_LABELS[draft.educationLevel] || draft.educationLevel}</Badge>
              <Badge tone="neutral">{draft.durationMinutes} Menit</Badge>
              {typeof draft.editRatio === 'number' && draft.source === 'ai' && (
                <Badge tone="neutral">
                  Disunting {Math.round(draft.editRatio * 100)}% oleh guru
                </Badge>
              )}
              {draft.source === 'ai' && (
                <AiBadge
                  label={draft.status === 'approved' ? 'Dibantu AI, dicek guru' : 'Draf AI'}
                  variant={draft.status === 'approved' ? 'approved' : 'draft'}
                  onClick={() =>
                    onOpenTransparency({
                      targetType: 'lesson',
                      targetId: draft.id,
                      targetTitle: draft.title,
                      runId: draft.aiRunId,
                    })
                  }
                />
              )}
            </div>
            <p className="text-xs text-ink-muted">
              Gaya mengajar: {draft.teachingStyle} · Fokus: {draft.focusSkills.join(', ')}
              {draft.reviewedBy && draft.reviewedAt ? ` · Disetujui oleh ${draft.reviewedBy} (${draft.reviewedAt})` : ''}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            <Button
              size="sm"
              variant={refineSource === 'simulation' ? 'secondary' : 'ghost'}
              icon="science"
              onClick={() => setRefineSource('simulation')}
            >
              Simulasi
            </Button>
            <Button
              size="sm"
              variant={refineSource === 'gemini' ? 'primary' : 'ghost'}
              icon="auto_awesome"
              onClick={() => setRefineSource('gemini')}
            >
              Gemini AI
            </Button>
            <Button size="sm" variant="ghost" icon="history" onClick={() => setShowHistoryModal(true)}>
              Riwayat ({draft.history?.length || 1})
            </Button>
            <Button size="sm" variant="ghost" icon="download" onClick={() => downloadLessonSyllabusFile(draft)}>
              Ekspor Silabus
            </Button>
          </div>
        </div>

        <FormField label="Judul rencana pelajaran">
          <Input
            value={draft.title}
            onChange={(e) => updateSnapshotField('title', e.target.value)}
          />
        </FormField>
      </Card>

      {/* Objectives */}
      <Card padding="md" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-base font-semibold text-ink">Tujuan Pembelajaran</h3>
          <div className="flex items-center gap-1.5">
            <Button
              size="sm"
              variant="ghost"
              disabled={refiningKey !== null}
              onClick={() => handleRefine('objectives', 'shorten')}
            >
              Persingkat
            </Button>
            <Button
              size="sm"
              variant="ghost"
              disabled={refiningKey !== null}
              onClick={() => handleRefine('objectives', 'regenerate')}
            >
              Tambah / Segarkan
            </Button>
          </div>
        </div>
        <div className="space-y-2">
          {draft.objectives.map((obj, idx) => (
            <div key={idx} className="flex items-center gap-2">
              <Input
                value={obj}
                onChange={(e) => {
                  const next = draft.objectives.map((item, i) => (i === idx ? e.target.value : item));
                  updateSnapshotField('objectives', next);
                }}
              />
              {draft.objectives.length > 1 && (
                <Button
                  size="sm"
                  variant="ghost"
                  icon="delete"
                  onClick={() =>
                    updateSnapshotField(
                      'objectives',
                      draft.objectives.filter((_, i) => i !== idx)
                    )
                  }
                  aria-label="Hapus tujuan"
                />
              )}
            </div>
          ))}
        </div>
      </Card>

      <LessonVocabCard
        vocabulary={draft.vocabulary}
        onAddVocab={handleAddVocab}
        onUpdateVocab={handleVocabChange}
        onRemoveVocab={(idx) =>
          updateSnapshotField(
            'vocabulary',
            draft.vocabulary.filter((_, i) => i !== idx)
          )
        }
      />

      {/* Grammar Focus */}
      <Card padding="md" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-base font-semibold text-ink">Fokus Tata Bahasa</h3>
          <div className="flex flex-wrap items-center gap-1.5">
            <Button size="sm" variant="ghost" disabled={refiningKey !== null} onClick={() => handleRefine('grammarFocus', 'simplify')}>
              Sederhanakan
            </Button>
            <Button size="sm" variant="ghost" disabled={refiningKey !== null} onClick={() => handleRefine('grammarFocus', 'shorten')}>
              Persingkat
            </Button>
            <Button size="sm" variant="ghost" disabled={refiningKey !== null} onClick={() => handleRefine('grammarFocus', 'lengthen')}>
              Perpanjang
            </Button>
          </div>
        </div>
        <RichTextEditor
          value={draft.grammarFocus}
          onChange={(val) => updateSnapshotField('grammarFocus', val)}
          minHeight="90px"
        />
      </Card>

      <LessonPhasesCard
        phases={draft.phases}
        durationMinutes={draft.durationMinutes}
        totalPhaseMinutes={durationCheck.totalMinutes}
        durationValid={durationCheck.valid}
        refiningKey={refiningKey}
        onAddPhase={handleAddPhase}
        onMovePhase={handleMovePhase}
        onUpdatePhase={handlePhaseChange}
        onRemovePhase={handleRemovePhase}
        onRefinePhase={handleRefine}
      />

      {/* Reflection & Homework */}
      <Card padding="md" className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-ink">Refleksi Penutup</h3>
            <Button size="sm" variant="ghost" disabled={refiningKey !== null} onClick={() => handleRefine('closingReflection', 'shorten')}>
              Persingkat
            </Button>
          </div>
          <RichTextEditor
            value={draft.closingReflection}
            onChange={(val) => updateSnapshotField('closingReflection', val)}
            minHeight="80px"
          />
        </div>
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-ink">Saran Tugas Rumah</h3>
            <Button size="sm" variant="ghost" disabled={refiningKey !== null} onClick={() => handleRefine('homeworkSuggestion', 'shorten')}>
              Persingkat
            </Button>
          </div>
          <RichTextEditor
            value={draft.homeworkSuggestion}
            onChange={(val) => updateSnapshotField('homeworkSuggestion', val)}
            minHeight="80px"
          />
        </div>
      </Card>

      {/* Action Bar */}
      <StickyActionBar className="flex-wrap justify-between rounded-xl border border-line lg:static">
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" icon="save" onClick={() => handleSaveDraft()}>
            {dirty ? 'Simpan Perubahan' : 'Tersimpan'}
          </Button>
          {draft.status === 'draft_ai' && (
            <Button variant="ghost" icon="visibility" onClick={() => onMarkInReview(draft.id)}>
              Tandai Dalam Review
            </Button>
          )}
          <Button
            variant={draft.status === 'approved' ? 'secondary' : 'primary'}
            icon="verified"
            onClick={() => setShowApproveModal(true)}
          >
            {draft.status === 'approved' ? 'Disetujui Guru' : 'Tinjau & Setujui'}
          </Button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" icon="quiz" onClick={() => onGenerateQuestionsFromLesson(draft)}>
            Buat Soal
          </Button>
          <Button variant="secondary" icon="menu_book" onClick={handleShareAsMaterial}>
            Bagikan ke Siswa
          </Button>
          <Button variant="secondary" icon="calendar_add_on" loading={isExportingAgenda} onClick={handleUseInAgenda}>
            Pakai di Agenda
          </Button>
        </div>
      </StickyActionBar>

      <LessonApproveSheet
        isOpen={showApproveModal}
        onClose={() => setShowApproveModal(false)}
        durationValid={durationCheck.valid}
        totalPhaseMinutes={durationCheck.totalMinutes}
        targetMinutes={draft.durationMinutes}
        checkObjectives={checkObjectives}
        checkMandarin={checkMandarin}
        checkPacing={checkPacing}
        onChangeObjectives={setCheckObjectives}
        onChangeMandarin={setCheckMandarin}
        onChangePacing={setCheckPacing}
        onConfirmApprove={() => {
          if (dirty) handleSaveDraft('Simpan sebelum persetujuan');
          onApprove(draft.id, {
            objectivesChecked: checkObjectives,
            mandarinAccurate: checkMandarin,
            pacingBalanced: checkPacing,
          });
          setShowApproveModal(false);
          showNotice('Rencana pelajaran disetujui dan siap dibagikan ke siswa.');
        }}
      />

      <LessonHistorySheet
        isOpen={showHistoryModal}
        onClose={() => setShowHistoryModal(false)}
        history={draft.history}
        onRestoreVersion={(version) => {
          onRestoreVersion(draft.id, version);
          setShowHistoryModal(false);
          showNotice(`Versi #${version} dipulihkan.`);
        }}
      />
    </div>
  );
};
