import React, { useRef, useState } from 'react';
import { Button, FormField, Input, Select, Textarea, Sheet, Chip } from '../ui';
import { FullScreenSheet } from '../mobile/FullScreenSheet';
import { useIsMobile } from '../../hooks/useIsMobile';
import { useClassRepo } from '../../store';
import {
  EDUCATION_LEVEL_LABELS,
  EducationLevel,
  LessonPlanSnapshot,
} from '../../store/types';
import {
  aiGateway,
  findLatestCachedByFeature,
  sanitizeFreeTextForPrompt,
  MAX_FREE_TEXT_CHARS,
  AiGatewayError,
  runSimulatedLessonPlan,
} from '../../services/ai';
import { usePersistentDraft } from '../../hooks/usePersistentDraft';

interface LessonWizardSheetProps {
  isOpen: boolean;
  onClose: () => void;
  defaultEducationLevel?: EducationLevel;
  teacherId?: string;
  onDraftReady: (result: {
    snapshot: LessonPlanSnapshot;
    runId: string;
    classId?: string;
    fromCache?: boolean;
  }) => void;
}

const HSK_OPTIONS = ['HSK 1', 'HSK 2', 'HSK 3', 'HSK 4', 'HSK 5', 'HSK 6'];
const DURATION_OPTIONS = [30, 45, 60, 90, 120];
const TEACHING_STYLES = [
  'Komunikatif & Simulasi Peran',
  'Latihan Terstruktur & Tata Bahasa',
  'Berbasis Tugas & Diskusi',
  'Interaktif Ramah Pemula',
];
const SKILL_OPTIONS = ['Menyimak', 'Berbicara', 'Membaca', 'Menulis', 'Tata Bahasa', 'Kosakata'];

interface LessonWizardDraft {
  step: 1 | 2 | 3;
  classId: string;
  topic: string;
  hskLevel: string;
  educationLevel: EducationLevel;
  durationMinutes: number;
  teachingStyle: string;
  focusSkills: string[];
  sourceNotes: string;
}

export const LessonWizardSheet: React.FC<LessonWizardSheetProps> = ({
  isOpen,
  onClose,
  defaultEducationLevel = 'sma',
  teacherId = 'tea-1',
  onDraftReady,
}) => {
  const isMobile = useIsMobile();
  const classRepo = useClassRepo();
  const classes = classRepo.list();

  const [draft, setDraft, { restored: draftRestored, clearDraft }] =
    usePersistentDraft<LessonWizardDraft>(
      'lesson-wizard',
      {
        step: 1,
        classId: classes[0]?.id || '',
        topic: 'Komunikasi Rapat & Dunia Kerja',
        hskLevel: 'HSK 3',
        educationLevel: defaultEducationLevel,
        durationMinutes: 90,
        teachingStyle: TEACHING_STYLES[0],
        focusSkills: ['Menyimak', 'Berbicara', 'Tata Bahasa'],
        sourceNotes: '',
      },
      { userId: teacherId }
    );

  const {
    step,
    classId,
    topic,
    hskLevel,
    educationLevel,
    durationMinutes,
    teachingStyle,
    focusSkills,
    sourceNotes,
  } = draft;

  const setStep = (s: 1 | 2 | 3) => setDraft((d) => ({ ...d, step: s }));
  const setClassId = (v: string) => setDraft((d) => ({ ...d, classId: v }));
  const setTopic = (v: string) => setDraft((d) => ({ ...d, topic: v }));
  const setHskLevel = (v: string) => setDraft((d) => ({ ...d, hskLevel: v }));
  const setEducationLevel = (v: EducationLevel) => setDraft((d) => ({ ...d, educationLevel: v }));
  const setDurationMinutes = (v: number) => setDraft((d) => ({ ...d, durationMinutes: v }));
  const setTeachingStyle = (v: string) => setDraft((d) => ({ ...d, teachingStyle: v }));
  const setFocusSkills = (updater: (prev: string[]) => string[]) =>
    setDraft((d) => ({ ...d, focusSkills: updater(d.focusSkills) }));
  const setSourceNotes = (v: string) => setDraft((d) => ({ ...d, sourceNotes: v }));

  const [isGenerating, setIsGenerating] = useState(false);
  const [errorInfo, setErrorInfo] = useState<{ code?: string; message: string } | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const handleClassChange = (selectedId: string) => {
    setClassId(selectedId);
    const cls = classes.find((c) => c.id === selectedId);
    if (cls) {
      if (cls.level && HSK_OPTIONS.some((h) => cls.level.includes(h))) {
        const matched = HSK_OPTIONS.find((h) => cls.level.includes(h));
        if (matched) setHskLevel(matched);
      }
      if (cls.educationLevel) {
        setEducationLevel(cls.educationLevel);
      }
    }
  };

  const toggleSkill = (skill: string) => {
    setFocusSkills((prev) => {
      if (prev.includes(skill)) {
        return prev.length > 1 ? prev.filter((s) => s !== skill) : prev;
      }
      return [...prev, skill];
    });
  };

  const handleCancelGeneration = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setIsGenerating(false);
  };

  const handleClose = () => {
    handleCancelGeneration();
    setErrorInfo(null);
    onClose();
  };

  const handleGenerate = async (source: 'gemini' | 'simulation' = 'gemini') => {
    if (!topic.trim()) {
      setErrorInfo({ message: 'Topik pembelajaran wajib diisi.' });
      setStep(1);
      return;
    }

    setErrorInfo(null);
    setIsGenerating(true);
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const payload = {
        classId: classId || undefined,
        topic: sanitizeFreeTextForPrompt(topic),
        hskLevel,
        educationLevel,
        durationMinutes,
        teachingStyle,
        focusSkills,
        sourceNotes: sanitizeFreeTextForPrompt(sourceNotes) || undefined,
      };
      const result =
        source === 'simulation'
          ? await runSimulatedLessonPlan(payload, { teacherId })
          : await aiGateway.generateLessonPlan(payload, { signal: controller.signal, teacherId });

      onDraftReady({
        snapshot: result.data,
        runId: result.meta.runId,
        classId: classId || undefined,
        fromCache: result.meta.fromCache,
      });
      clearDraft();
      onClose();
    } catch (err) {
      if (err instanceof AiGatewayError) {
        setErrorInfo({ code: err.code, message: err.message });
      } else {
        setErrorInfo({ message: err instanceof Error ? err.message : 'Gagal menyusun draf AI.' });
      }
    } finally {
      abortRef.current = null;
      setIsGenerating(false);
    }
  };

  const handleUseLastCached = () => {
    const cached = findLatestCachedByFeature<LessonPlanSnapshot>('lesson_generate');
    if (!cached) {
      setErrorInfo({ message: 'Belum ada hasil rencana pelajaran tersimpan di cache perangkat.' });
      return;
    }
    onDraftReady({
      snapshot: cached.output,
      runId: 'cached-offline',
      classId: classId || undefined,
      fromCache: true,
    });
    clearDraft();
    onClose();
  };

  const content = (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-line">
        <div className="flex flex-wrap items-center gap-2">
          {[1, 2, 3].map((num) => (
            <button
              key={num}
              type="button"
              onClick={() => !isGenerating && setStep(num as 1 | 2 | 3)}
              className={`min-h-[36px] px-3 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                step === num
                  ? 'bg-primary text-white border-primary'
                  : step > num
                  ? 'bg-primary-soft text-primary border-primary-border'
                  : 'bg-canvas text-ink-muted border-line'
              }`}
            >
              {num}. {num === 1 ? 'Topik & Kelas' : num === 2 ? 'Durasi & Fokus' : 'Materi & Konfirmasi'}
            </button>
          ))}
        </div>
        {(draftRestored || step > 1 || sourceNotes.trim()) && !isGenerating && (
          <div className="flex items-center gap-2 text-xs text-ink-muted">
            {draftRestored && <span>Tersimpan otomatis</span>}
            <Button
              size="sm"
              variant="ghost"
              icon="refresh"
              onClick={() => {
                clearDraft();
                setErrorInfo(null);
              }}
            >
              Mulai Baru
            </Button>
          </div>
        )}
      </div>

      {errorInfo && (
        <div className="p-3.5 rounded-xl bg-danger-soft border border-danger-border space-y-2">
          <div className="flex items-start gap-2 text-danger text-sm">
            <span className="material-symbols-outlined text-[18px] shrink-0 mt-0.5">error</span>
            <p className="font-medium leading-snug">{errorInfo.message}</p>
          </div>
          {(errorInfo.code === 'offline' || errorInfo.code === 'timeout') && (
            <div className="flex flex-wrap gap-2 pt-1">
              <Button size="sm" variant="secondary" icon="history" onClick={handleUseLastCached}>
                Pakai hasil tersimpan
              </Button>
            </div>
          )}
        </div>
      )}

      {isGenerating ? (
        <div className="py-8 px-4 rounded-xl bg-surface border border-line text-center space-y-4">
          <div className="w-12 h-12 rounded-xl bg-primary-soft text-primary mx-auto flex items-center justify-center">
            <span className="material-symbols-outlined text-[24px] animate-spin">progress_activity</span>
          </div>
          <div className="space-y-1">
            <p className="text-base font-semibold text-ink">Menyusun Draf Rencana Pelajaran...</p>
            <p className="text-xs text-ink-muted max-w-sm mx-auto leading-relaxed">
              Menyelaraskan tujuan belajar, kosakata bertanda nada diakritik, dan alokasi {durationMinutes} menit.
            </p>
          </div>
          <Button variant="secondary" size="sm" icon="close" onClick={handleCancelGeneration}>
            Batalkan Permintaan
          </Button>
        </div>
      ) : (
        <>
          {step === 1 && (
            <div className="space-y-4">
              <FormField label="Kelas target (opsional)">
                <Select value={classId} onChange={(e) => handleClassChange(e.target.value)}>
                  <option value="">Tanpa kelas khusus (Draf umum)</option>
                  {classes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.code} · {c.name} ({c.level})
                    </option>
                  ))}
                </Select>
              </FormField>

              <FormField label="Topik pelajaran" required hint="Contoh: Komunikasi Rapat & Dunia Kerja, Laporan & Email Bisnis, Wawancara Kerja">
                <Input
                  value={topic}
                  onChange={(e) => setTopic(e.target.value)}
                  placeholder="Masukkan topik pembelajaran..."
                />
              </FormField>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <FormField label="Tingkat HSK">
                  <Select value={hskLevel} onChange={(e) => setHskLevel(e.target.value)}>
                    {HSK_OPTIONS.map((lvl) => (
                      <option key={lvl} value={lvl}>{lvl}</option>
                    ))}
                  </Select>
                </FormField>

                <FormField label="Jenjang peserta didik">
                  <Select
                    value={educationLevel}
                    onChange={(e) => setEducationLevel(e.target.value as EducationLevel)}
                  >
                    {(Object.keys(EDUCATION_LEVEL_LABELS) as EducationLevel[]).map((key) => (
                      <option key={key} value={key}>{EDUCATION_LEVEL_LABELS[key]}</option>
                    ))}
                  </Select>
                </FormField>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-4">
              <FormField label="Durasi total sesi (menit)">
                <div className="flex flex-wrap gap-2">
                  {DURATION_OPTIONS.map((mins) => (
                    <button
                      key={mins}
                      type="button"
                      onClick={() => setDurationMinutes(mins)}
                      className={`min-h-[44px] px-3.5 rounded-lg border text-sm font-medium cursor-pointer transition-colors ${
                        durationMinutes === mins
                          ? 'bg-primary text-white border-primary'
                          : 'bg-surface text-ink border-line hover:border-primary'
                      }`}
                    >
                      {mins} menit
                    </button>
                  ))}
                </div>
              </FormField>

              <FormField label="Pendekatan / gaya mengajar">
                <Select value={teachingStyle} onChange={(e) => setTeachingStyle(e.target.value)}>
                  {TEACHING_STYLES.map((style) => (
                    <option key={style} value={style}>{style}</option>
                  ))}
                </Select>
              </FormField>

              <FormField label="Fokus keterampilan (pilih satu atau lebih)">
                <div className="flex flex-wrap gap-2">
                  {SKILL_OPTIONS.map((skill) => {
                    const active = focusSkills.includes(skill);
                    return (
                      <Chip
                        key={skill}
                        selected={active}
                        onClick={() => toggleSkill(skill)}
                      >
                        {skill}
                      </Chip>
                    );
                  })}
                </div>
              </FormField>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-4">
              <FormField
                label="Catatan tambahan / poin silabus guru (opsional)"
                hint={`${sourceNotes.length}/${MAX_FREE_TEXT_CHARS} karakter · Jangan masukkan nama atau nilai siswa.`}
              >
                <Textarea
                  rows={4}
                  maxLength={MAX_FREE_TEXT_CHARS}
                  value={sourceNotes}
                  onChange={(e) => setSourceNotes(e.target.value)}
                  placeholder="Contoh: Tekankan penggunaan pola 把字句 dan latihan tawar-menawar dua putaran..."
                />
              </FormField>

              <div className="p-3.5 rounded-xl bg-primary-soft border border-primary-border space-y-1.5">
                <div className="flex items-center gap-2 text-primary font-semibold text-xs">
                  <span className="material-symbols-outlined text-[16px]">verified_user</span>
                  <span>Ringkasan & Perlindungan Privasi</span>
                </div>
                <p className="text-xs text-ink-muted leading-relaxed">
                  Topik: <strong className="text-ink font-semibold">{topic}</strong> · {hskLevel} ({EDUCATION_LEVEL_LABELS[educationLevel]}) · {durationMinutes} menit.
                </p>
                <p className="text-xs text-ink-muted leading-relaxed">
                  Tidak ada data siswa yang dikirim ke AI. Keluaran berbentuk draf yang harus Anda tinjau dan setujui sebelum dibagikan ke siswa.
                </p>
              </div>
            </div>
          )}

          <div className="pt-3 border-t border-line flex flex-wrap items-center justify-between gap-2">
            <div>
              {step > 1 && (
                <Button variant="ghost" onClick={() => setStep((step - 1) as 1 | 2)}>
                  Sebelumnya
                </Button>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="secondary" onClick={handleClose}>
                Batal
              </Button>
              {step < 3 ? (
                <Button onClick={() => setStep((step + 1) as 2 | 3)}>
                  Lanjut
                </Button>
              ) : (
                <>
                  <Button
                    variant="secondary"
                    icon="science"
                    onClick={() => void handleGenerate('simulation')}
                  >
                    Buat Data Simulasi
                  </Button>
                  <Button icon="auto_awesome" onClick={() => void handleGenerate('gemini')}>
                    Susun dengan Gemini AI
                  </Button>
                </>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );

  if (isMobile) {
    return (
      <FullScreenSheet
        isOpen={isOpen}
        onClose={handleClose}
        title="Buat Rencana Pelajaran AI"
        subtitle="AI menyusun draf, guru meninjau & menyetujui"
      >
        {content}
      </FullScreenSheet>
    );
  }

  return (
    <Sheet
      isOpen={isOpen}
      onClose={handleClose}
      title="Buat Rencana Pelajaran AI"
      subtitle="AI menyusun draf, guru meninjau & menyetujui"
      maxWidth="max-w-xl"
    >
      {content}
    </Sheet>
  );
};
