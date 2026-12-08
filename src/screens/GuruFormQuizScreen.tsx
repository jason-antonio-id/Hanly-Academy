import React, { useState, useEffect } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import {
  useDb,
  dbActions,
  TargetSpec,
  normalizeTargetSpec,
  getQuestionKind,
  getQuizUnapprovedAiQuestions,
} from '../store/db';
import { QuestionKind, QuizAudioAttachment, QuizQuestion } from '../types';
import { TargetPicker, loadLastTargetSpec, saveLastTargetSpec } from '../components/TargetPicker';
import { QuizQuestionEditorCard } from '../components/exam/QuizQuestionEditorCard';
import { showToast } from '../utils/toast';
import { MAX_FILE_SIZE_BYTES } from '../utils/idb';
import { uploadPrivateFile } from '../lib/supabase/repos/storageRepo';
import { useAuth } from '../context/AuthContext';
import { sanitizeFilename } from '../lib/sanitize';
import { createUniqueId } from '../lib/id';
import { nowDateTimeStr } from '../lib/date';
import { Button, Card, Checkbox, FormField, Input, PageHeader, Select } from '../components/ui';
import { QuizBankPickerSheet, QuizPublishGateSheet } from '../components/exam/QuizAiModals';

export const GuruFormQuizScreen: React.FC = () => {
  const { id } = useParams<{ id?: string }>();
  const location = useLocation();
  const { user } = useAuth();
  const { db } = useDb();
  const navigate = useNavigate();

  const prefillQuiz = (location.state as {
    prefillQuiz?: {
      title?: string;
      hskLevel?: string;
      description?: string;
      classId?: string;
      questions?: QuizQuestion[];
      aiAssisted?: boolean;
      aiRunId?: string;
    };
  } | null)?.prefillQuiz;

  const existingQuiz = id ? db.quizzes.find((q) => q.id === id) : null;

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [hskLevel, setHskLevel] = useState('HSK 4');
  const [target, setTarget] = useState<TargetSpec>(() => {
    const remembered = loadLastTargetSpec(db.classes.map((c) => c.id));
    if (remembered) return remembered;
    return {
      mode: 'classes',
      classIds: db.classes.length > 0 ? [db.classes[0].id] : [],
      studentIds: [],
    };
  });
  const [timeLimitMinutes, setTimeLimitMinutes] = useState(20);
  const [isUnlimitedTime, setIsUnlimitedTime] = useState(false);
  const [attemptsAllowed, setAttemptsAllowed] = useState(3);
  const [passingGrade, setPassingGrade] = useState(70);
  const [showAnswersAfter, setShowAnswersAfter] = useState<'immediately' | 'after-grading' | 'never'>('immediately');
  const [status, setStatus] = useState<'draft' | 'published'>('published');

  const [questions, setQuestions] = useState<QuizQuestion[]>([]);
  const [activeQuestionIdx, setActiveQuestionIdx] = useState(0);

  const [qKind, setQKind] = useState<QuestionKind>('multiple_choice');
  const [qSection, setQSection] = useState<'Mendengar' | 'Membaca' | 'Menulis'>('Membaca');
  const [qType, setQType] = useState('Tata Bahasa · 把字句');
  const [stemChinese, setStemChinese] = useState('');
  const [stemPinyin, setStemPinyin] = useState('');
  const [translation, setTranslation] = useState('');
  const [ttsText, setTtsText] = useState('');
  const [points, setPoints] = useState(10);
  const [explanation, setExplanation] = useState('');
  const [options, setOptions] = useState<{ text: string; pinyin: string; meaning?: string }[]>([
    { text: '', pinyin: '' },
    { text: '', pinyin: '' },
    { text: '', pinyin: '' },
    { text: '', pinyin: '' },
  ]);
  const [correctIndex, setCorrectIndex] = useState(0);
  const [arrangedWordsText, setArrangedWordsText] = useState('');
  const [acceptedPinyinText, setAcceptedPinyinText] = useState('');
  const [audioAttachment, setAudioAttachment] = useState<QuizAudioAttachment | undefined>(undefined);
  const [replayLimit, setReplayLimit] = useState(2);
  const [aiAssisted, setAiAssisted] = useState(false);
  const [aiRunId, setAiRunId] = useState<string | undefined>(undefined);
  const [showBankSheet, setShowBankSheet] = useState(false);
  const [showPublishGateModal, setShowPublishGateModal] = useState(false);

  const loadQuestionToForm = (q: QuizQuestion) => {
    const kind = getQuestionKind(q);
    setQKind(kind);
    setQSection((q.section as 'Mendengar' | 'Membaca' | 'Menulis') || 'Membaca');
    setQType(q.type || 'Tata Bahasa');
    setStemChinese(q.sentenceChinese || q.stemHanzi || '');
    setStemPinyin(q.sentencePinyin || q.stemPinyin || '');
    setTranslation(q.translation || '');
    setTtsText(q.ttsText || q.fullSentenceSpeech || q.sentenceChinese || '');
    setPoints(q.points || 10);
    setExplanation(q.explanation || '');
    setOptions(
      q.options?.length >= 2
        ? q.options.map((o) => ({ text: o.text, pinyin: o.pinyin || '', meaning: o.meaning }))
        : [
            { text: '', pinyin: '' },
            { text: '', pinyin: '' },
            { text: '', pinyin: '' },
            { text: '', pinyin: '' },
          ]
    );
    setCorrectIndex(q.correctIndex || 0);
    setArrangedWordsText((q.arrangedWords || []).join(', '));
    setAcceptedPinyinText((q.acceptedPinyin || []).join(', '));
    setAudioAttachment(q.audioAttachment);
    setReplayLimit(q.replayLimit ?? 2);
  };

  useEffect(() => {
    if (existingQuiz) {
      setTitle(existingQuiz.title);
      setDescription(existingQuiz.description);
      setHskLevel(existingQuiz.hskLevel);
      setTarget(normalizeTargetSpec(existingQuiz.target, existingQuiz.classIds, existingQuiz.studentIds));
      setTimeLimitMinutes(existingQuiz.timeLimitMinutes);
      setIsUnlimitedTime(existingQuiz.timeLimitMinutes === 0);
      setAttemptsAllowed(existingQuiz.attemptsAllowed);
      setPassingGrade(existingQuiz.passingGrade);
      setShowAnswersAfter(existingQuiz.showAnswersAfter);
      setStatus(existingQuiz.status === 'closed' ? 'published' : existingQuiz.status);
      setAiAssisted(Boolean(existingQuiz.aiAssisted));
      setAiRunId(existingQuiz.aiRunId);
      setQuestions([...existingQuiz.questions]);
      if (existingQuiz.questions.length > 0) {
        loadQuestionToForm(existingQuiz.questions[0]);
      }
    } else if (prefillQuiz && prefillQuiz.questions && prefillQuiz.questions.length > 0) {
      if (prefillQuiz.title) setTitle(prefillQuiz.title);
      if (prefillQuiz.hskLevel) setHskLevel(prefillQuiz.hskLevel);
      if (prefillQuiz.description) setDescription(prefillQuiz.description);
      if (prefillQuiz.classId) {
        setTarget({ mode: 'classes', classIds: [prefillQuiz.classId], studentIds: [] });
      }
      setAiAssisted(Boolean(prefillQuiz.aiAssisted));
      setAiRunId(prefillQuiz.aiRunId);
      setQuestions(prefillQuiz.questions);
      loadQuestionToForm(prefillQuiz.questions[0]);
    } else {
      const defaultQ: QuizQuestion = {
        questionKind: 'multiple_choice',
        section: 'Membaca',
        type: 'Tata Bahasa · 把字句',
        sentenceChinese: '请你把桌子上的水果 ____。',
        sentencePinyin: 'Qǐng nǐ bǎ zhuōzi shang de shuǐguǒ ____.',
        fullSentenceSpeech: '请你把桌子上的水果吃了吧。',
        translation: 'Tolong makanlah buah yang ada di atas meja.',
        options: [
          { text: '看', pinyin: 'kàn' },
          { text: '吃了吧', pinyin: 'chī le ba' },
          { text: '去', pinyin: 'qù' },
          { text: '想', pinyin: 'xiǎng' },
        ],
        correctIndex: 1,
        points: 10,
        explanation: 'Pola kalimat 把 (bǎ) memerlukan kata kerja berpelengkap hasil. "吃了吧" memenuhi syarat kriteria tersebut.',
        source: 'manual',
        reviewStatus: 'approved',
      };
      setQuestions([defaultQ]);
      loadQuestionToForm(defaultQ);
    }
  }, [existingQuiz, prefillQuiz]);

  const parsedWords = arrangedWordsText
    .split(/[,\n]+/)
    .map((w) => w.trim())
    .filter(Boolean);

  const parsedPinyinList = acceptedPinyinText
    .split(/[,\n]+/)
    .map((p) => p.trim())
    .filter(Boolean);

  const handleAudioUpload = async (file: File) => {
    if (file.size > MAX_FILE_SIZE_BYTES) {
      showToast('Ukuran audio maksimal 20 MB.');
      return;
    }
    try {
      const cleanName = sanitizeFilename(file.name);
      const { blobKey } = await uploadPrivateFile({
        bucket: 'materials',
        blob: file,
        fileName: cleanName,
        ownerId: user?.id || 'guru',
      });
      setAudioAttachment({
        id: createUniqueId('aud'),
        name: cleanName,
        size: file.size,
        mime: file.type || 'audio/mpeg',
        blobKey,
      });
      showToast(`Audio "${cleanName}" berhasil dilampirkan.`);
    } catch {
      showToast('Gagal menyimpan berkas audio.');
    }
  };

  const handleApplyQuestionChanges = () => {
    if (!stemChinese.trim()) {
      showToast('Harap isi kalimat atau prompt Mandarin.');
      return;
    }

    if (qKind === 'multiple_choice' || qKind === 'listening') {
      if (options.some((o) => !o.text.trim())) {
        showToast('Seluruh opsi jawaban pilihan ganda tidak boleh kosong.');
        return;
      }
    } else if (qKind === 'arrange_words') {
      if (parsedWords.length < 2) {
        showToast('Masukkan minimal 2 potongan kata dipisahkan koma untuk Susun Kalimat.');
        return;
      }
    } else if (qKind === 'pinyin_type') {
      if (parsedPinyinList.length === 0) {
        showToast('Masukkan minimal 1 jawaban pinyin yang benar.');
        return;
      }
    }

    const updatedQ: QuizQuestion = {
      questionKind: qKind,
      section: qKind === 'listening' ? 'Mendengar' : qSection,
      type:
        qKind === 'arrange_words'
          ? 'Susun Kalimat'
          : qKind === 'pinyin_type'
          ? 'Ketik Pinyin'
          : qKind === 'listening'
          ? 'Menyimak'
          : qType,
      sentenceChinese: stemChinese,
      sentencePinyin: stemPinyin || (qKind === 'pinyin_type' ? '' : stemChinese),
      fullSentenceSpeech: ttsText || stemChinese,
      ttsText: ttsText || stemChinese,
      translation,
      points: Number(points) || 10,
      options: qKind === 'multiple_choice' || qKind === 'listening' ? options : [],
      correctIndex: qKind === 'multiple_choice' || qKind === 'listening' ? correctIndex : 0,
      arrangedWords: qKind === 'arrange_words' ? parsedWords : undefined,
      acceptedPinyin: qKind === 'pinyin_type' ? parsedPinyinList : undefined,
      audioAttachment: qKind === 'listening' ? audioAttachment : undefined,
      replayLimit: qKind === 'listening' ? replayLimit : undefined,
      explanation,
    };

    const nextList = [...questions];
    nextList[activeQuestionIdx] = updatedQ;
    setQuestions(nextList);
    showToast(`Perubahan soal nomor ${activeQuestionIdx + 1} disimpan.`);
  };

  const handleAddNewQuestion = () => {
    const newQ: QuizQuestion = {
      questionKind: 'multiple_choice',
      section: 'Membaca',
      type: 'Kosakata',
      sentenceChinese: '他每天早上六点 ____。',
      sentencePinyin: 'Tā měitiān zǎoshang liù diǎn ____.',
      fullSentenceSpeech: '他每天早上六点起床。',
      translation: 'Dia setiap pagi bangun jam enam.',
      options: [
        { text: '起床', pinyin: 'qǐchuáng' },
        { text: '起飞', pinyin: 'qǐfēi' },
        { text: '起立', pinyin: 'qǐlì' },
        { text: '起作用', pinyin: 'qǐ zuòyòng' },
      ],
      correctIndex: 0,
      points: 10,
      explanation: '起床 (qǐchuáng) berarti "bangun tidur".',
    };
    const nextList = [...questions, newQ];
    setQuestions(nextList);
    setActiveQuestionIdx(nextList.length - 1);
    loadQuestionToForm(newQ);
    showToast(`Soal nomor ${nextList.length} ditambahkan.`);
  };

  const handleDeleteQuestion = (idx: number) => {
    if (questions.length <= 1) {
      showToast('Paket kuis harus memiliki minimal 1 soal.');
      return;
    }
    const nextList = questions.filter((_, i) => i !== idx);
    setQuestions(nextList);
    const nextIdx = Math.max(0, idx - 1);
    setActiveQuestionIdx(nextIdx);
    loadQuestionToForm(nextList[nextIdx]);
  };

  const persistQuizWithStatus = (
    targetStatus: 'draft' | 'published',
    customQuestions = questions,
    overrideTarget?: TargetSpec
  ) => {
    const norm = normalizeTargetSpec(overrideTarget || target);
    saveLastTargetSpec(norm);
    dbActions.saveQuiz({
      id: existingQuiz?.id,
      title,
      hskLevel,
      description: description || 'Paket simulasi latihan HSK Hanly Academy.',
      target: norm,
      classIds: norm.classIds,
      studentIds: norm.studentIds,
      timeLimitMinutes: isUnlimitedTime ? 0 : Number(timeLimitMinutes) || 20,
      opensAt: existingQuiz?.opensAt || new Date().toISOString(),
      closesAt: existingQuiz?.closesAt || new Date(Date.now() + 30 * 24 * 3600 * 1000).toISOString(),
      attemptsAllowed: Number(attemptsAllowed) || 3,
      passingGrade: Number(passingGrade) || 70,
      shuffleQuestions: existingQuiz?.shuffleQuestions || false,
      shuffleOptions: existingQuiz?.shuffleOptions || false,
      showAnswersAfter,
      allowExitResume: existingQuiz?.allowExitResume ?? true,
      status: targetStatus,
      aiAssisted: aiAssisted || customQuestions.some((q) => q.source === 'ai'),
      aiRunId,
      questions: customQuestions,
    });

    showToast(
      overrideTarget
        ? `Paket kuis "${title}" disimpan & dikirim ke kelas.`
        : `Paket kuis "${title}" berhasil disimpan.`
    );
    navigate('/guru/latihan');
  };

  const handleSaveQuiz = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      showToast('Harap isi judul kuis.');
      return;
    }
    if (questions.length === 0) {
      showToast('Harap tambahkan minimal 1 butir soal.');
      return;
    }

    if (status === 'published') {
      const unapproved = getQuizUnapprovedAiQuestions(questions);
      if (unapproved.length > 0) {
        setShowPublishGateModal(true);
        return;
      }
    }

    try {
      persistQuizWithStatus(status);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menyimpan kuis.');
    }
  };

  const unapprovedAiList = getQuizUnapprovedAiQuestions(questions);
  const approvedBankQuestions = (db.questionBank || []).filter((q) => q.reviewStatus === 'approved');

  const totalPoints = questions.reduce((acc, q) => acc + (q.points || 10), 0);

  const quickLastTarget = loadLastTargetSpec(db.classes.map((c) => c.id));
  const quickLastLabel = quickLastTarget?.classIds?.length
    ? quickLastTarget.classIds
        .map((cid) => db.classes.find((c) => c.id === cid)?.code || db.classes.find((c) => c.id === cid)?.name)
        .filter(Boolean)
        .slice(0, 2)
        .join(', ')
    : '';

  return (
    <div className="space-y-5 sm:space-y-6 max-w-5xl pb-24 lg:pb-10">
      <PageHeader
        title={existingQuiz ? 'Edit Paket Kuis' : 'Buat Paket Kuis Baru'}
        subtitle={`Total ${questions.length} butir soal · Alokasi skor total: ${totalPoints} poin`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="secondary" onClick={() => navigate('/guru/latihan')}>
              Batal
            </Button>
            {quickLastTarget && quickLastTarget.classIds.length > 0 && (
              <Button
                variant="soft"
                icon="send"
                onClick={() => {
                  if (!title.trim()) {
                    showToast('Harap isi judul kuis.');
                    return;
                  }
                  if (questions.length === 0) {
                    showToast('Harap tambahkan minimal 1 butir soal.');
                    return;
                  }
                  const unapproved = getQuizUnapprovedAiQuestions(questions);
                  if (unapproved.length > 0) {
                    setShowPublishGateModal(true);
                    return;
                  }
                  persistQuizWithStatus('published', questions, quickLastTarget);
                }}
              >
                Kirim ke kelas{quickLastLabel ? ` (${quickLastLabel})` : ''}
              </Button>
            )}
            <Button onClick={handleSaveQuiz}>Simpan &amp; Terbitkan</Button>
          </div>
        }
      />

      <Card padding="lg" className="space-y-5">
        <h3 className="font-semibold text-sm text-ink border-b border-line pb-3">
          1. Pengaturan Paket Kuis
        </h3>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <FormField label="Judul Kuis" required className="sm:col-span-2">
            <Input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Contoh: Simulasi Ujian HSK 4 Standard V3.0"
              required
            />
          </FormField>

          <FormField label="Level HSK">
            <Select value={hskLevel} onChange={(e) => setHskLevel(e.target.value)}>
              <option value="HSK 3">HSK 3</option>
              <option value="HSK 4">HSK 4</option>
              <option value="HSK 5">HSK 5</option>
              <option value="HSK 6">HSK 6</option>
            </Select>
          </FormField>
        </div>

        <FormField label="Petunjuk / Deskripsi Singkat">
          <Input
            type="text"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Petunjuk pengerjaan simulasi HSK..."
          />
        </FormField>

        <div className="pt-2 border-t border-line">
          <TargetPicker value={target} onChange={setTarget} label="Target Penerima Kuis" />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 pt-2 border-t border-line">
          <div className="space-y-1.5">
            <FormField label="Batas Waktu (Menit)">
              <Input
                type="number"
                disabled={isUnlimitedTime}
                value={timeLimitMinutes}
                onChange={(e) => setTimeLimitMinutes(Number(e.target.value))}
                min={5}
                max={240}
              />
            </FormField>
            <Checkbox
              id="quiz-unlimited-time"
              checked={isUnlimitedTime}
              onChange={(checked) => setIsUnlimitedTime(checked)}
              label="Tanpa batas waktu"
            />
          </div>

          <FormField label="Kesempatan Mengerjakan">
            <Input
              type="number"
              value={attemptsAllowed}
              onChange={(e) => setAttemptsAllowed(Number(e.target.value))}
              min={1}
              max={10}
            />
          </FormField>

          <FormField label="Ambang Lulus (%)">
            <Input
              type="number"
              value={passingGrade}
              onChange={(e) => setPassingGrade(Number(e.target.value))}
              min={50}
              max={100}
            />
          </FormField>

          <FormField
            label="Rilis Nilai & Pembahasan"
            hint={
              showAnswersAfter === 'immediately'
                ? 'Siswa langsung melihat skor, jawaban benar, dan pembahasan setelah mengumpulkan.'
                : showAnswersAfter === 'after-grading'
                ? 'Skor dan pembahasan ditahan sebagai Menunggu penilaian guru sampai Anda klik Rilis ke Siswa.'
                : 'Skor tetap terlihat setelah dikirim, tetapi kunci jawaban dan pembahasan disembunyikan selamanya.'
            }
          >
            <Select
              value={showAnswersAfter}
              onChange={(e) => setShowAnswersAfter(e.target.value as 'immediately' | 'after-grading' | 'never')}
            >
              <option value="immediately">Langsung Selesai</option>
              <option value="after-grading">Setelah Dinilai Guru</option>
              <option value="never">Jangan Tampilkan Pembahasan</option>
            </Select>
          </FormField>
        </div>
      </Card>

      <Card padding="lg" className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-line pb-4">
          <div>
            <h3 className="font-semibold text-sm text-ink">2. Butir Soal &amp; Tipe Interaktif</h3>
            <p className="text-xs text-ink-muted">
              Pilih tipe soal: Pilihan Ganda, Susun Kalimat, Ketik Pinyin, atau Menyimak.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="secondary" icon="inventory_2" onClick={() => setShowBankSheet(true)}>
              Dari Bank Soal ({approvedBankQuestions.length})
            </Button>
            <Button variant="soft" icon="add" onClick={handleAddNewQuestion}>
              Tambah Butir Soal
            </Button>
          </div>
        </div>

        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar py-0.5 sm:flex-wrap">
          {questions.map((q, idx) => {
            const k = getQuestionKind(q);
            return (
              <button
                key={idx}
                type="button"
                onClick={() => {
                  setActiveQuestionIdx(idx);
                  loadQuestionToForm(questions[idx]);
                }}
                className={`min-w-[44px] h-11 px-2.5 rounded-lg font-semibold text-xs transition-colors shrink-0 cursor-pointer tap-press flex items-center justify-center gap-1 ${
                  activeQuestionIdx === idx
                    ? 'bg-primary text-surface'
                    : 'bg-canvas text-ink border border-line hover:border-primary/50'
                }`}
              >
                <span className="tabular-nums">{idx + 1}</span>
                {k !== 'multiple_choice' && (
                  <span className="material-symbols-outlined text-[14px]">
                    {k === 'arrange_words' ? 'sort' : k === 'pinyin_type' ? 'keyboard' : 'headphones'}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <QuizQuestionEditorCard
          activeQuestionIdx={activeQuestionIdx}
          qKind={qKind}
          qSection={qSection}
          qType={qType}
          stemChinese={stemChinese}
          stemPinyin={stemPinyin}
          translation={translation}
          ttsText={ttsText}
          points={points}
          explanation={explanation}
          options={options}
          correctIndex={correctIndex}
          arrangedWordsText={arrangedWordsText}
          acceptedPinyinText={acceptedPinyinText}
          parsedWords={parsedWords}
          audioAttachment={audioAttachment}
          replayLimit={replayLimit}
          onChangeKind={setQKind}
          onChangeSection={setQSection}
          onChangeType={setQType}
          onChangeStemChinese={setStemChinese}
          onChangeStemPinyin={setStemPinyin}
          onChangeTranslation={setTranslation}
          onChangeTtsText={setTtsText}
          onChangePoints={setPoints}
          onChangeExplanation={setExplanation}
          onChangeOptions={setOptions}
          onChangeCorrectIndex={setCorrectIndex}
          onChangeArrangedWordsText={setArrangedWordsText}
          onChangeAcceptedPinyinText={setAcceptedPinyinText}
          onAudioUpload={handleAudioUpload}
          onClearAudio={() => setAudioAttachment(undefined)}
          onChangeReplayLimit={setReplayLimit}
          onDeleteQuestion={() => handleDeleteQuestion(activeQuestionIdx)}
          onApplyChanges={handleApplyQuestionChanges}
        />
      </Card>

      <QuizBankPickerSheet
        isOpen={showBankSheet}
        onClose={() => setShowBankSheet(false)}
        approvedBankQuestions={approvedBankQuestions}
        onPickQuestion={(bq) => {
          const next = [...questions, bq];
          setQuestions(next);
          setActiveQuestionIdx(next.length - 1);
          loadQuestionToForm(bq);
          setShowBankSheet(false);
          showToast('Soal ditambahkan ke paket kuis.');
        }}
      />

      <QuizPublishGateSheet
        isOpen={showPublishGateModal}
        onClose={() => setShowPublishGateModal(false)}
        unapprovedAiList={unapprovedAiList}
        onSaveAsDraft={() => {
          setShowPublishGateModal(false);
          persistQuizWithStatus('draft');
        }}
        onApproveAllAndPublish={() => {
          const now = nowDateTimeStr();
          const approvedList = questions.map((q) =>
            q.source === 'ai'
              ? { ...q, reviewStatus: 'approved' as const, reviewedBy: db.teacherProfile?.name || 'Pengajar', reviewedAt: now }
              : q
          );
          setQuestions(approvedList);
          setShowPublishGateModal(false);
          persistQuizWithStatus('published', approvedList);
        }}
      />
    </div>
  );
};
