import React, { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Button,
  Card,
  Chip,
  EmptyState,
  FormField,
  Input,
  Select,
  Switch,
  Textarea,
} from '../ui';
import { QuestionBankPanel } from './QuestionBankPanel';
import { StickyActionBar } from '../mobile/ActionBars';
import {
  EDUCATION_LEVEL_LABELS,
  EducationLevel,
  LessonPlanEntity,
  QuestionBankItem,
} from '../../store/types';
import { useDb } from '../../store/db';
import type { QuestionKind, QuizQuestion } from '../../types';
import {
  aiGateway,
  AiGatewayError,
  findLatestCachedByFeature,
  MAX_FREE_TEXT_CHARS,
  sanitizeFreeTextForPrompt,
  AiQuestionBatchOutput,
  runSimulatedQuestionsBatch,
} from '../../services/ai';
import { nowDateTimeStr } from '../../lib/date';
import { QuestionReviewCard } from './QuestionReviewCard';
import { usePersistentDraft } from '../../hooks/usePersistentDraft';

interface QuestionGeneratorViewProps {
  lessons: LessonPlanEntity[];
  questionBank: QuestionBankItem[];
  teacherId?: string;
  initialLessonId?: string;
  onSaveToBank: (
    items: QuizQuestion[],
    ctx: { hskLevel: string; educationLevel?: EducationLevel; topic?: string; lessonPlanId?: string }
  ) => QuestionBankItem[];
  onUpdateBankItem: (id: string, patch: Partial<QuestionBankItem>) => void;
  onDeleteBankItem: (id: string) => void;
  onOpenTransparency: (ctx: {
    targetType: 'question';
    targetId: string;
    targetTitle: string;
    runId?: string;
  }) => void;
}

interface QuestionGenDraft {
  selectedLessonId: string;
  topic: string;
  sourceText: string;
  hskLevel: string;
  educationLevel: EducationLevel;
  count: number;
  sections: ('Mendengar' | 'Membaca' | 'Menulis')[];
  allowedKinds: QuestionKind[];
  easyPct: number;
  mediumPct: number;
  includePinyin: boolean;
  includeExplanation: boolean;
  queue: QuizQuestion[];
  reviewSummary: string | null;
}

export const QuestionGeneratorView: React.FC<QuestionGeneratorViewProps> = ({
  lessons,
  questionBank,
  teacherId = 'tea-1',
  initialLessonId,
  onSaveToBank,
  onUpdateBankItem,
  onDeleteBankItem,
  onOpenTransparency,
}) => {
  const navigate = useNavigate();
  const { db } = useDb();
  const reviewerName = db.teacherProfile?.name || 'Pengajar';
  const initialLesson = lessons.find((l) => l.id === initialLessonId);

  const [subMode, setSubMode] = useState<'generate' | 'bank'>('generate');
  const [draft, setDraft, { restored: draftRestored, clearDraft }] =
    usePersistentDraft<QuestionGenDraft>(
      'question-gen',
      {
        selectedLessonId: initialLesson?.id || '',
        topic: initialLesson?.topic || 'Komunikasi Rapat & Dunia Kerja',
        sourceText: '',
        hskLevel: initialLesson?.hskLevel || 'HSK 3',
        educationLevel: initialLesson?.educationLevel || 'sma',
        count: 12,
        sections: ['Membaca', 'Menulis', 'Mendengar'],
        allowedKinds: ['multiple_choice', 'arrange_words', 'pinyin_type', 'listening'],
        easyPct: 40,
        mediumPct: 40,
        includePinyin: true,
        includeExplanation: true,
        queue: [],
        reviewSummary: null,
      },
      { userId: teacherId }
    );

  const {
    selectedLessonId,
    topic,
    sourceText,
    hskLevel,
    educationLevel,
    count,
    sections,
    allowedKinds,
    easyPct,
    mediumPct,
    includePinyin,
    includeExplanation,
    queue,
    reviewSummary,
  } = draft;

  const setSelectedLessonId = (v: string) => setDraft((d) => ({ ...d, selectedLessonId: v }));
  const setTopic = (v: string) => setDraft((d) => ({ ...d, topic: v }));
  const setSourceText = (v: string) => setDraft((d) => ({ ...d, sourceText: v }));
  const setHskLevel = (v: string) => setDraft((d) => ({ ...d, hskLevel: v }));
  const setEducationLevel = (v: EducationLevel) => setDraft((d) => ({ ...d, educationLevel: v }));
  const setCount = (v: number) => setDraft((d) => ({ ...d, count: v }));
  const setSections = (updater: (prev: ('Mendengar' | 'Membaca' | 'Menulis')[]) => ('Mendengar' | 'Membaca' | 'Menulis')[]) =>
    setDraft((d) => ({ ...d, sections: updater(d.sections) }));
  const setAllowedKinds = (updater: (prev: QuestionKind[]) => QuestionKind[]) =>
    setDraft((d) => ({ ...d, allowedKinds: updater(d.allowedKinds) }));
  const setEasyPct = (v: number) => setDraft((d) => ({ ...d, easyPct: v }));
  const setMediumPct = (v: number) => setDraft((d) => ({ ...d, mediumPct: v }));
  const setIncludePinyin = (v: boolean) => setDraft((d) => ({ ...d, includePinyin: v }));
  const setIncludeExplanation = (v: boolean) => setDraft((d) => ({ ...d, includeExplanation: v }));
  const setQueue = (next: QuizQuestion[] | ((prev: QuizQuestion[]) => QuizQuestion[])) =>
    setDraft((d) => ({ ...d, queue: typeof next === 'function' ? next(d.queue) : next }));
  const setReviewSummary = (v: string | null) => setDraft((d) => ({ ...d, reviewSummary: v }));

  const [isGenerating, setIsGenerating] = useState(false);
  const [regenIdx, setRegenIdx] = useState<number | null>(null);
  const [errorInfo, setErrorInfo] = useState<{ code?: string; message: string } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [bankFilter, setBankFilter] = useState<'all' | 'approved' | 'draft'>('all');
  const abortRef = useRef<AbortController | null>(null);

  const handleLessonSelect = (id: string) => {
    setSelectedLessonId(id);
    const found = lessons.find((l) => l.id === id);
    if (found) {
      setTopic(found.topic);
      setHskLevel(found.hskLevel);
      setEducationLevel(found.educationLevel);
      const vocabText = found.vocabulary.map((v) => `${v.hanzi} (${v.pinyin}): ${v.meaning}`).join('; ');
      setSourceText(sanitizeFreeTextForPrompt(`${found.grammarFocus}\nKosakata: ${vocabText}`));
    }
  };

  const toggleSection = (sec: 'Mendengar' | 'Membaca' | 'Menulis') => {
    setSections((prev) => {
      if (prev.includes(sec)) return prev.length > 1 ? prev.filter((s) => s !== sec) : prev;
      return [...prev, sec];
    });
  };

  const toggleKind = (kind: QuestionKind) => {
    setAllowedKinds((prev) => {
      if (prev.includes(kind)) return prev.length > 1 ? prev.filter((k) => k !== kind) : prev;
      return [...prev, kind];
    });
  };

  const handleGenerate = async (source: 'gemini' | 'simulation' = 'gemini') => {
    if (!topic.trim()) {
      setErrorInfo({ message: 'Topik soal wajib diisi.' });
      return;
    }
    setErrorInfo(null);
    setNotice(null);
    setIsGenerating(true);
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const hardPct = Math.max(0, 100 - easyPct - mediumPct);
      const payload = {
        topic: sanitizeFreeTextForPrompt(topic),
        lessonPlanId: selectedLessonId || undefined,
        sourceMaterialText: sanitizeFreeTextForPrompt(sourceText) || undefined,
        hskLevel,
        educationLevel,
        count,
        sections,
        allowedKinds,
        difficultyMix: { easy: easyPct, medium: mediumPct, hard: hardPct },
        includePinyin,
        includeExplanation,
        existingStems: questionBank
          .map((q) => q.sentenceChinese || q.stemHanzi || '')
          .filter(Boolean),
      };
      const result =
        source === 'simulation'
          ? await runSimulatedQuestionsBatch(payload, { teacherId })
          : await aiGateway.generateQuestions(payload, { signal: controller.signal, teacherId });
      setQueue(result.data.questions);
      setReviewSummary(result.data.review.overallSummary);
    } catch (err) {
      if (err instanceof AiGatewayError) {
        setErrorInfo({ code: err.code, message: err.message });
      } else {
        setErrorInfo({ message: err instanceof Error ? err.message : 'Gagal membuat draf soal AI.' });
      }
    } finally {
      abortRef.current = null;
      setIsGenerating(false);
    }
  };

  const handleUseCachedQuestions = () => {
    const cached = findLatestCachedByFeature<AiQuestionBatchOutput>('question_generate');
    if (!cached?.output?.questions?.length) {
      setErrorInfo({ message: 'Belum ada paket soal tersimpan di cache perangkat.' });
      return;
    }
    setQueue(cached.output.questions);
    setReviewSummary(cached.output.review?.overallSummary || 'Dimuat dari cache perangkat.');
    setErrorInfo(null);
  };

  const handleUpdateQueueItem = (idx: number, patch: Partial<QuizQuestion>) => {
    setQueue((prev) => prev.map((q, i) => (i === idx ? { ...q, ...patch } : q)));
  };

  const handleApproveItem = (idx: number) => {
    handleUpdateQueueItem(idx, {
      reviewStatus: 'approved',
      reviewedBy: reviewerName,
      reviewedAt: nowDateTimeStr(),
    });
  };

  const handleRejectItem = (idx: number) => {
    handleUpdateQueueItem(idx, {
      reviewStatus: 'rejected',
      reviewedBy: reviewerName,
      reviewedAt: nowDateTimeStr(),
    });
  };

  const handleRegenerateSingle = async (idx: number, source: 'gemini' | 'simulation' = 'gemini') => {
    const target = queue[idx];
    if (!target) return;
    setRegenIdx(idx);
    try {
      const singlePayload = {
        topic: sanitizeFreeTextForPrompt(topic),
        hskLevel,
        educationLevel,
        count: 1,
        sections: [target.section as 'Mendengar' | 'Membaca' | 'Menulis'],
        allowedKinds: [target.questionKind || 'multiple_choice'],
        difficultyMix: { easy: 33, medium: 34, hard: 33 },
        includePinyin,
        includeExplanation,
        existingStems: queue
          .map((q) => q.sentenceChinese || q.stemHanzi || '')
          .filter(Boolean),
      };
      const res =
        source === 'simulation'
          ? await runSimulatedQuestionsBatch(singlePayload, { teacherId })
          : await aiGateway.generateQuestions(singlePayload, { teacherId });
      if (res.data.questions[0]) {
        const replacement = res.data.questions[0];
        setQueue((prev) => prev.map((q, i) => (i === idx ? replacement : q)));
      }
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Gagal membuat ulang soal.');
    } finally {
      setRegenIdx(null);
    }
  };

  const handleApproveAllPassed = () => {
    const now = nowDateTimeStr();
    setQueue((prev) =>
      prev.map((q) =>
        (!q.aiIssues || q.aiIssues.length === 0) && q.reviewStatus !== 'rejected'
          ? { ...q, reviewStatus: 'approved', reviewedBy: reviewerName, reviewedAt: now }
          : q
      )
    );
    setNotice('Semua soal yang lolos cek kualitas AI disetujui.');
  };

  const handleRemoveRejected = () => {
    setQueue((prev) => prev.filter((q) => q.reviewStatus !== 'rejected'));
  };

  const approvedCount = queue.filter((q) => q.reviewStatus === 'approved').length;

  const handleSaveApprovedToBank = () => {
    const toSave = queue.filter((q) => q.reviewStatus !== 'rejected');
    if (toSave.length === 0) return;
    onSaveToBank(toSave, {
      hskLevel,
      educationLevel,
      topic,
      lessonPlanId: selectedLessonId || undefined,
    });
    clearDraft({ keepValue: true });
    setNotice(`${toSave.length} soal tersimpan ke Bank Soal Guru.`);
  };

  const handleCreateQuizFromApproved = () => {
    const approvedOnly = queue.filter((q) => q.reviewStatus === 'approved');
    if (approvedOnly.length === 0) {
      setNotice('Setujui minimal 1 butir soal terlebih dahulu sebelum membuat paket kuis.');
      return;
    }
    clearDraft({ keepValue: true });
    navigate('/guru/latihan/baru', {
      state: {
        prefillQuiz: {
          title: `Latihan ${hskLevel}: ${topic}`,
          hskLevel,
          description: `Paket soal terverifikasi guru untuk topik ${topic}.`,
          questions: approvedOnly,
          aiAssisted: true,
        },
      },
    });
  };

  return (
    <div className="space-y-4 pb-20 lg:pb-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Button
            size="sm"
            variant={subMode === 'generate' ? 'primary' : 'secondary'}
            onClick={() => setSubMode('generate')}
          >
            Susun Soal AI ({queue.length})
          </Button>
          <Button
            size="sm"
            variant={subMode === 'bank' ? 'primary' : 'secondary'}
            onClick={() => setSubMode('bank')}
          >
            Bank Soal ({questionBank.length})
          </Button>
        </div>
        {subMode === 'generate' && (draftRestored || queue.length > 0 || sourceText.trim()) && (
          <div className="flex items-center gap-2 text-xs text-ink-muted">
            {draftRestored && <span>Tersimpan otomatis</span>}
            <Button
              size="sm"
              variant="ghost"
              icon="refresh"
              onClick={() => {
                clearDraft();
                setErrorInfo(null);
                setNotice(null);
              }}
            >
              Mulai Baru
            </Button>
          </div>
        )}
      </div>

      {notice && (
        <div className="p-3 rounded-xl bg-primary-soft border border-primary-border text-primary text-xs font-medium">
          {notice}
        </div>
      )}

      {subMode === 'generate' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* Config Sidebar */}
          <Card padding="md" className="lg:col-span-4 space-y-3">
            <h3 className="text-base font-semibold text-ink">Parameter Paket Soal</h3>

            <FormField label="Ambil konteks dari Rencana Pelajaran">
              <Select value={selectedLessonId} onChange={(e) => handleLessonSelect(e.target.value)}>
                <option value="">Tulis topik / materi manual</option>
                {lessons.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.title} ({l.hskLevel})
                  </option>
                ))}
              </Select>
            </FormField>

            <FormField label="Topik soal" required>
              <Input value={topic} onChange={(e) => setTopic(e.target.value)} />
            </FormField>

            <div className="grid grid-cols-2 gap-2.5">
              <FormField label="Tingkat HSK">
                <Select value={hskLevel} onChange={(e) => setHskLevel(e.target.value)}>
                  {['HSK 1', 'HSK 2', 'HSK 3', 'HSK 4', 'HSK 5', 'HSK 6'].map((lvl) => (
                    <option key={lvl} value={lvl}>{lvl}</option>
                  ))}
                </Select>
              </FormField>
              <FormField label="Jenjang">
                <Select
                  value={educationLevel}
                  onChange={(e) => setEducationLevel(e.target.value as EducationLevel)}
                >
                  {(Object.keys(EDUCATION_LEVEL_LABELS) as EducationLevel[]).map((k) => (
                    <option key={k} value={k}>{EDUCATION_LEVEL_LABELS[k]}</option>
                  ))}
                </Select>
              </FormField>
            </div>

            <FormField label={`Jumlah butir soal (${count} soal)`}>
              <input
                type="range"
                min={5}
                max={20}
                value={count}
                onChange={(e) => setCount(Number(e.target.value))}
                className="w-full accent-primary cursor-pointer"
              />
            </FormField>

            <FormField label="Keterampilan uji">
              <div className="flex flex-wrap gap-1.5">
                {(['Membaca', 'Menulis', 'Mendengar'] as const).map((sec) => (
                  <Chip key={sec} selected={sections.includes(sec)} onClick={() => toggleSection(sec)}>
                    {sec}
                  </Chip>
                ))}
              </div>
            </FormField>

            <FormField label="Bentuk soal">
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    { id: 'multiple_choice', label: 'Pilihan Ganda' },
                    { id: 'arrange_words', label: 'Susun Kalimat' },
                    { id: 'pinyin_type', label: 'Ketik Pinyin' },
                    { id: 'listening', label: 'Menyimak' },
                  ] as const
                ).map((k) => (
                  <Chip key={k.id} selected={allowedKinds.includes(k.id)} onClick={() => toggleKind(k.id)}>
                    {k.label}
                  </Chip>
                ))}
              </div>
            </FormField>

            <div className="space-y-2 pt-1">
              <Switch checked={includePinyin} onChange={setIncludePinyin} label="Sertakan pinyin bernada" />
              <Switch checked={includeExplanation} onChange={setIncludeExplanation} label="Sertakan pembahasan singkat" />
            </div>

            <details className="rounded-xl border border-line bg-canvas px-3 py-2 text-xs">
              <summary className="cursor-pointer font-medium text-ink select-none">
                Pengaturan lanjutan & materi referensi
              </summary>
              <div className="space-y-3 pt-3">
                <div className="grid grid-cols-2 gap-2.5">
                  <FormField label={`Mudah (${easyPct}%)`}>
                    <Input
                      type="number"
                      min={0}
                      max={100}
                      value={easyPct}
                      onChange={(e) => setEasyPct(Math.max(0, Math.min(100, Number(e.target.value) || 0)))}
                    />
                  </FormField>
                  <FormField label={`Sedang (${mediumPct}%)`}>
                    <Input
                      type="number"
                      min={0}
                      max={100 - easyPct}
                      value={mediumPct}
                      onChange={(e) => setMediumPct(Math.max(0, Math.min(100 - easyPct, Number(e.target.value) || 0)))}
                    />
                  </FormField>
                </div>

                <FormField label="Materi referensi (opsional)" hint={`${sourceText.length}/${MAX_FREE_TEXT_CHARS} karakter`}>
                  <Textarea
                    rows={3}
                    maxLength={MAX_FREE_TEXT_CHARS}
                    value={sourceText}
                    onChange={(e) => setSourceText(e.target.value)}
                    placeholder="Tempel kosakata atau kalimat contoh dari modul..."
                  />
                </FormField>
              </div>
            </details>

            {errorInfo && (
              <div className="p-3 rounded-xl bg-danger-soft border border-danger-border text-danger text-xs space-y-2">
                <p>{errorInfo.message}</p>
                {(errorInfo.code === 'offline' || errorInfo.code === 'timeout') && (
                  <Button size="sm" variant="secondary" onClick={handleUseCachedQuestions}>
                    Pakai hasil tersimpan
                  </Button>
                )}
              </div>
            )}

            <div className="flex flex-col gap-2 pt-1">
              {isGenerating ? (
                <Button variant="secondary" icon="close" onClick={() => abortRef.current?.abort()}>
                  Batalkan Pembuatan Soal
                </Button>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-2">
                  <Button
                    variant="secondary"
                    icon="science"
                    onClick={() => void handleGenerate('simulation')}
                  >
                    Simulasi ({count} Soal)
                  </Button>
                  <Button icon="auto_awesome" onClick={() => void handleGenerate('gemini')}>
                    Gemini AI ({count} Soal)
                  </Button>
                </div>
              )}
            </div>
          </Card>

          {/* Review Queue */}
          <div className="lg:col-span-8 space-y-3">
            {isGenerating ? (
              <Card padding="lg" className="text-center space-y-3">
                <span className="material-symbols-outlined text-[28px] text-primary animate-spin">progress_activity</span>
                <p className="text-base font-semibold text-ink">Menyusun dan menelaah kualitas {count} butir soal...</p>
                <p className="text-xs text-ink-muted">
                  Tahap kedua AI memeriksa kejelasan kunci jawaban, tanda nada pinyin, dan panjang pembahasan.
                </p>
              </Card>
            ) : queue.length === 0 ? (
              <EmptyState
                icon="quiz"
                title="Antrean Tinjauan Soal Kosong"
                description="Atur parameter topik di panel kiri lalu klik Buat Draf Soal AI. Semua soal akan melewati tahap pemeriksaan otomatis sebelum Anda setujui."
              />
            ) : (
              <>
                <Card padding="sm" className="flex flex-wrap items-center justify-between gap-2">
                  <div className="space-y-0.5">
                    <p className="text-sm font-semibold text-ink">
                      Antrean Review ({approvedCount}/{queue.length} Disetujui)
                    </p>
                    {reviewSummary && <p className="text-xs text-ink-muted">{reviewSummary}</p>}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button size="sm" variant="secondary" icon="done_all" onClick={handleApproveAllPassed}>
                      Setujui yang lolos cek
                    </Button>
                    <Button size="sm" variant="ghost" icon="delete_sweep" onClick={handleRemoveRejected}>
                      Hapus ditolak
                    </Button>
                  </div>
                </Card>

                {queue.map((q, idx) => (
                  <QuestionReviewCard
                    key={q.id || idx}
                    question={q}
                    index={idx}
                    isRegenerating={regenIdx === idx}
                    onUpdate={(patch) => handleUpdateQueueItem(idx, patch)}
                    onApprove={() => handleApproveItem(idx)}
                    onReject={() => handleRejectItem(idx)}
                    onRegenerateOne={(src) => void handleRegenerateSingle(idx, src)}
                    onReport={() =>
                      onOpenTransparency({
                        targetType: 'question',
                        targetId: q.id || `draft-${idx + 1}`,
                        targetTitle: (q.sentenceChinese || q.stemHanzi || 'Butir soal AI').slice(0, 60),
                        runId: q.aiRunId,
                      })
                    }
                  />
                ))}

                <StickyActionBar className="justify-between rounded-xl border border-line lg:static">
                  <span className="text-xs text-ink-muted">
                    {approvedCount} soal siap diterbitkan ke siswa
                  </span>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button variant="secondary" icon="bookmark_add" onClick={handleSaveApprovedToBank}>
                      Simpan ke Bank Soal
                    </Button>
                    <Button icon="post_add" onClick={handleCreateQuizFromApproved}>
                      Buat Paket Kuis ({approvedCount})
                    </Button>
                  </div>
                </StickyActionBar>
              </>
            )}
          </div>
        </div>
      ) : (
        <QuestionBankPanel
          questionBank={questionBank}
          bankFilter={bankFilter}
          onChangeFilter={setBankFilter}
          onUpdateBankItem={onUpdateBankItem}
          onDeleteBankItem={onDeleteBankItem}
          onCreateQuizFromBank={(approved) => {
            if (approved.length === 0) {
              setNotice('Setujui minimal 1 soal di Bank Soal untuk membuat kuis.');
              return;
            }
            navigate('/guru/latihan/baru', {
              state: {
                prefillQuiz: {
                  title: `Latihan Bank Soal (${approved.length} Butir)`,
                  hskLevel: approved[0]?.hskLevel || 'HSK 3',
                  description: 'Kuis tersusun dari Bank Soal yang disetujui guru.',
                  questions: approved.slice(0, 15),
                  aiAssisted: true,
                },
              },
            });
          }}
        />
      )}
    </div>
  );
};
