import React, { useMemo, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  PageHeader,
  ScrollArea,
  SegmentedControl,
} from '../components/ui';
import { SplitView } from '../components/mobile/ActionBars';
import { ConfirmModal } from '../components/ConfirmModal';
import { useAuth } from '../context/AuthContext';
import { useAiRepo, useLessonRepo, useDb } from '../store';
import type { AiReportEntity } from '../store/types';
import { getTodayAiUsageCount } from '../services/ai';
import { getClassAiConsent } from '../store/aiConsentStore';
import { AiTransparencySheet, GUIDING_PRINCIPLE_TEXT } from '../components/ai/AiTransparencySheet';
import { LessonWizardSheet } from '../components/ai/LessonWizardSheet';
import { LessonEditorPane } from '../components/ai/LessonEditorPane';
import { QuestionGeneratorView } from '../components/ai/QuestionGeneratorView';
import { AiHistoryTransparencyView } from '../components/ai/AiHistoryTransparencyView';
import { ClassAiConsentPanel } from '../components/ai/ClassAiConsentPanel';
import { AiSimulationBanner } from '../components/ai/AiSimulationBanner';

type AiTab = 'pelajaran' | 'soal' | 'izin' | 'transparansi';

export const GuruAiScreen: React.FC = () => {
  const { id: routeLessonId } = useParams<{ id?: string }>();
  const location = useLocation();
  const navigate = useNavigate();
  const { user } = useAuth();
  const teacherId = user?.id || 'guru';

  const lessonRepo = useLessonRepo();
  const aiRepo = useAiRepo();
  const lessons = lessonRepo.list();
  const runs = aiRepo.listRuns();
  const reports = aiRepo.listReports();
  const questionBank = aiRepo.listQuestionBank();
  const aiSettings = aiRepo.getSettings();
  const aiEnabled = useDb((db) => db.aiSettings?.enabled ?? true);
  const classes = useDb((db) => db.classes);
  const consentAudit = useDb((db) => db.aiConsentAudit || []);
  const tutorShares = useDb((db) => db.tutorShares || []);
  const tutorTopics = useMemo(
    () =>
      Array.from(
        new Set(
          runs
            .filter((r) => r.feature === 'tutor_chat' && r.status === 'success')
            .map((r) => r.inputSummary.replace(/^Tutor Xiao Bao\s*\([^)]*\):\s*/i, '').trim())
            .filter(Boolean)
        )
      ).slice(0, 10),
    [runs]
  );

  const initialTab: AiTab = location.pathname.includes('/guru/ai/soal')
    ? 'soal'
    : location.pathname.includes('/guru/ai/riwayat')
    ? 'transparansi'
    : 'pelajaran';

  const [activeTab, setActiveTab] = useState<AiTab>(initialTab);
  const [selectedLessonId, setSelectedLessonId] = useState<string | null>(
    routeLessonId || lessons[0]?.id || null
  );
  const [showWizard, setShowWizard] = useState(false);
  const [questionPrefillLessonId, setQuestionPrefillLessonId] = useState<string | undefined>(undefined);
  const [deleteTargetId, setDeleteTargetId] = useState<string | null>(null);
  const [transparencyCtx, setTransparencyCtx] = useState<{
    open: boolean;
    targetType?: AiReportEntity['targetType'];
    targetId?: string;
    targetTitle?: string;
    runId?: string;
  }>({ open: false });

  const stats = useMemo(() => aiRepo.getOversightStats(), [aiRepo, lessons, runs, reports, questionBank]);
  const selectedLesson = useMemo(
    () => lessons.find((l) => l.id === selectedLessonId) || null,
    [lessons, selectedLessonId]
  );

  const todayUsage = getTodayAiUsageCount(teacherId);
  const quota = aiSettings?.dailyQuota ?? 30;

  if (!aiEnabled) {
    return (
      <div className="space-y-4">
        <PageHeader
          title="Asisten AI Guru"
          subtitle="Fitur Asisten AI sedang dinonaktifkan di Pengaturan Portal."
        />
        <Card padding="lg" className="text-center space-y-3">
          <span className="material-symbols-outlined text-[32px] text-ink-subtle">auto_awesome</span>
          <p className="text-sm text-ink-muted">
            Aktifkan kembali Asisten AI melalui menu Pengaturan jika Anda ingin menyusun draf pelajaran atau soal berbantuan AI.
          </p>
          <Button onClick={() => navigate('/guru/pengaturan')}>Buka Pengaturan</Button>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title="Asisten AI Guru"
        subtitle={`${GUIDING_PRINCIPLE_TEXT} · Kuota hari ini ${todayUsage}/${quota}`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant="secondary"
              icon="smart_toy"
              onClick={() => navigate('/guru/asisten')}
            >
              Chat Asisten
            </Button>
            <Button
              size="sm"
              variant="ghost"
              icon="info"
              onClick={() => setTransparencyCtx({ open: true })}
            >
              Panduan AI
            </Button>
            {activeTab === 'pelajaran' && (
              <Button size="sm" icon="auto_awesome" onClick={() => setShowWizard(true)}>
                Buat Rencana AI
              </Button>
            )}
          </div>
        }
      />

      <AiSimulationBanner
        role="guru"
        userId={teacherId}
        compact
        onLoaded={() => setSelectedLessonId((prev) => prev || 'sim-lesson-work-meeting')}
        onCleared={() => {
          if (selectedLessonId?.startsWith('sim-')) {
            setSelectedLessonId(null);
          }
        }}
      />

      <SegmentedControl<AiTab>
        value={activeTab}
        onChange={(tab) => {
          setActiveTab(tab);
          if (tab === 'soal') navigate('/guru/ai/soal', { replace: true });
          else if (tab === 'transparansi') navigate('/guru/ai/riwayat', { replace: true });
          else if (tab === 'pelajaran') navigate('/guru/ai', { replace: true });
        }}
        items={[
          { id: 'pelajaran', label: 'Rancang Pelajaran', icon: 'edit_note', count: lessons.length },
          { id: 'soal', label: 'Buat Soal', icon: 'quiz', count: questionBank.length },
          { id: 'izin', label: 'Izin AI Siswa', icon: 'lock_open', count: classes.filter((c) => getClassAiConsent(c.id).enabled).length || undefined },
          {
            id: 'transparansi',
            label: 'Riwayat & Transparansi',
            icon: 'verified_user',
            count: reports.filter((r) => r.status === 'open').length || undefined,
          },
        ]}
      />

      {activeTab === 'pelajaran' && (
        <SplitView
          hasSelection={Boolean(selectedLesson)}
          onClearSelection={() => setSelectedLessonId(null)}
          backLabel="Daftar Rencana Pelajaran"
          list={
            <Card padding="sm" className="space-y-2.5">
              <div className="flex items-center justify-between px-1">
                <h3 className="text-sm font-semibold text-ink">Rencana Pelajaran ({lessons.length})</h3>
                <Button size="sm" variant="secondary" icon="add" onClick={() => setShowWizard(true)}>
                  Baru
                </Button>
              </div>

              {lessons.length === 0 ? (
                <div className="p-4 text-center space-y-2">
                  <p className="text-xs text-ink-muted">Belum ada rencana pelajaran.</p>
                  <Button size="sm" icon="auto_awesome" onClick={() => setShowWizard(true)}>
                    Buat Draf Pertama
                  </Button>
                </div>
              ) : (
                <ScrollArea maxHeight="520px" restoreKey="guru-ai-lessons" ariaLabel="Daftar rencana pelajaran AI">
                  <div className="space-y-2 pr-0.5">
                    {lessons.map((item) => {
                      const active = selectedLesson?.id === item.id;
                      return (
                        <div
                          key={item.id}
                          className={`p-3 rounded-xl border transition-colors ${
                            active
                              ? 'bg-primary-soft border-primary-border'
                              : 'bg-canvas border-line hover:border-line-strong'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => setSelectedLessonId(item.id)}
                            className="w-full text-left space-y-1 cursor-pointer"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-sm font-semibold text-ink line-clamp-1">{item.title}</span>
                              <Badge
                                tone={
                                  item.status === 'approved'
                                    ? 'success'
                                    : item.status === 'in_review'
                                    ? 'warning'
                                    : 'neutral'
                                }
                              >
                                {item.status === 'approved'
                                  ? 'Disetujui'
                                  : item.status === 'in_review'
                                  ? 'Review'
                                  : 'Draf'}
                              </Badge>
                            </div>
                            <p className="text-xs text-ink-muted">
                              {item.hskLevel} · {item.durationMinutes} mnt · {item.phases.length} fase
                            </p>
                          </button>
                          <div className="flex justify-end pt-1">
                            <button
                              type="button"
                              onClick={() => setDeleteTargetId(item.id)}
                              className="text-xs text-ink-subtle hover:text-danger cursor-pointer"
                            >
                              Hapus
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </ScrollArea>
              )}
            </Card>
          }
          detail={
            selectedLesson ? (
              <LessonEditorPane
                lesson={selectedLesson}
                teacherId={teacherId}
                onSave={(updated, opts) => lessonRepo.save(updated, opts)}
                onApprove={(lessonId, checklist) =>
                  lessonRepo.transitionStatus(lessonId, 'approved', checklist)
                }
                onMarkInReview={(lessonId) => lessonRepo.transitionStatus(lessonId, 'in_review')}
                onRestoreVersion={(lessonId, ver) => lessonRepo.restoreVersion(lessonId, ver)}
                onGenerateQuestionsFromLesson={(lesson) => {
                  setQuestionPrefillLessonId(lesson.id);
                  setActiveTab('soal');
                }}
                onOpenTransparency={(ctx) =>
                  setTransparencyCtx({
                    open: true,
                    targetType: ctx.targetType,
                    targetId: ctx.targetId,
                    targetTitle: ctx.targetTitle,
                    runId: ctx.runId,
                  })
                }
              />
            ) : (
              <EmptyState
                icon="edit_note"
                title="Pilih atau Buat Rencana Pelajaran"
                description="Gunakan Asisten AI untuk menyusun draf terstruktur 4–5 fase lengkap dengan kosakata bernada diakritik, lalu tinjau sebelum dibagikan ke siswa."
                action={{ label: 'Buat Rencana Pelajaran AI', onClick: () => setShowWizard(true) }}
              />
            )
          }
        />
      )}

      {activeTab === 'soal' && (
        <QuestionGeneratorView
          lessons={lessons}
          questionBank={questionBank}
          teacherId={teacherId}
          initialLessonId={questionPrefillLessonId}
          onSaveToBank={(items, ctx) => aiRepo.upsertBank(items, ctx)}
          onUpdateBankItem={(id, patch) => aiRepo.updateBankItem(id, patch)}
          onDeleteBankItem={(id) => aiRepo.removeBankItem(id)}
          onOpenTransparency={(ctx) =>
            setTransparencyCtx({
              open: true,
              targetType: ctx.targetType,
              targetId: ctx.targetId,
              targetTitle: ctx.targetTitle,
              runId: ctx.runId,
            })
          }
        />
      )}

      {activeTab === 'izin' && (
        <ClassAiConsentPanel classes={classes} teacherName={user?.name || 'Pengajar'} />
      )}

      {activeTab === 'transparansi' && (
        <AiHistoryTransparencyView
          runs={runs}
          reports={reports}
          stats={stats}
          classes={classes}
          classConsents={classes.map((c) => getClassAiConsent(c.id))}
          consentAudit={consentAudit}
          tutorTopics={tutorTopics}
          tutorShares={tutorShares}
          onResolveReport={(id) => aiRepo.resolveReport(id)}
          onOpenTransparency={(ctx) =>
            setTransparencyCtx({
              open: true,
              targetType: ctx?.targetType,
              targetId: ctx?.targetId,
              targetTitle: ctx?.targetTitle,
              runId: ctx?.runId,
            })
          }
        />
      )}

      <LessonWizardSheet
        isOpen={showWizard}
        onClose={() => setShowWizard(false)}
        defaultEducationLevel={aiSettings?.defaultEducationLevel || 'sma'}
        teacherId={teacherId}
        onDraftReady={({ snapshot, runId, classId }) => {
          const saved = lessonRepo.save(
            {
              ...snapshot,
              classId,
              status: 'draft_ai',
              source: 'ai',
              aiRunId: runId,
              aiInitialSnapshot: snapshot,
            },
            { note: 'Draf AI awal dibuat melalui Wizard' }
          );
          setSelectedLessonId(saved.id);
          setActiveTab('pelajaran');
        }}
      />

      <AiTransparencySheet
        isOpen={transparencyCtx.open}
        onClose={() => setTransparencyCtx({ open: false })}
        viewerRole="guru"
        targetContext={
          transparencyCtx.targetId
            ? {
                targetType: transparencyCtx.targetType || 'lesson',
                targetId: transparencyCtx.targetId,
                targetTitle: transparencyCtx.targetTitle || 'Hasil Asisten AI',
                runId: transparencyCtx.runId,
              }
            : undefined
        }
        onSubmitReport={(rep) => aiRepo.submitReport(rep)}
      />

      <ConfirmModal
        isOpen={Boolean(deleteTargetId)}
        title="Hapus Rencana Pelajaran"
        message="Rencana pelajaran yang dihapus tidak dapat dipulihkan dari daftar. Lanjutkan?"
        confirmLabel="Hapus"
        onCancel={() => setDeleteTargetId(null)}
        onConfirm={() => {
          if (deleteTargetId) {
            lessonRepo.remove(deleteTargetId);
            if (selectedLessonId === deleteTargetId) setSelectedLessonId(null);
          }
          setDeleteTargetId(null);
        }}
      />
    </div>
  );
};
