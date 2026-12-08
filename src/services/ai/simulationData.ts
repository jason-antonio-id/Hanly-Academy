import {
  buildRefusalTutorPayload,
  evaluateXiaoBaoInputGuard,
} from '../../lib/xiaoBaoGuard';
import type {
  LessonPlanPhase,
  LessonPlanSnapshot,
  SpeakingWordMatch,
} from '../../store/types';
import type { QuestionKind, QuizQuestion } from '../../types';
import type {
  AiLessonInput,
  AiQuestionBatchOutput,
  AiQuestionInput,
  AiRefineLessonSectionInput,
} from './types';
import type {
  AiSpeechInput,
  AiSpeechOutput,
  AiTutorInput,
  AiTutorOutput,
  AiVisionInput,
  AiVisionOutput,
} from './wave2Types';
import { attachReviewMetadataToQuestions, checkQuestionQualityGates, normalizeQuestionStem } from './validators';
import { matchTopicPreset, VISION_DICTIONARY } from './simulationPresets';
import { SIMULATION_QUESTION_BANK } from './simulationQuestionBank';

function allocatePhaseDurations(totalMinutes: number): [number, number, number, number] {
  const p1 = Math.max(5, Math.round(totalMinutes * 0.15));
  const p2 = Math.max(5, Math.round(totalMinutes * 0.25));
  const p3 = Math.max(5, Math.round(totalMinutes * 0.4));
  const p4 = Math.max(5, totalMinutes - p1 - p2 - p3);
  const diff = totalMinutes - (p1 + p2 + p3 + p4);
  return [p1, p2, p3 + diff, p4];
}

export function buildSimulatedLessonPlan(input: AiLessonInput): LessonPlanSnapshot {
  const cleanTopic = input.topic.trim() || 'Percakapan Harian Bahasa Mandarin';
  const preset = matchTopicPreset(cleanTopic);
  const durations = allocatePhaseDurations(input.durationMinutes || 60);
  const extraNote = input.sourceNotes?.trim() ? ` (${input.sourceNotes.trim().slice(0, 70)})` : '';

  const phases: LessonPlanPhase[] = [
    {
      id: 'sim-phase-1',
      title: 'Pemanasan & Konteks Situasi',
      durationMinutes: durations[0],
      role: 'AI',
      teacherSteps: `Tampilkan visual pembuka terkait "${cleanTopic}" dan ajak siswa menebak 2 kata kunci Mandarin yang sudah dikenal.`,
      studentActivity: 'Siswa menjawab pertanyaan pemantik dan menirukan pelafalan nada bersama-sama.',
      targetMandarin: preset.targetMandarin[0] || '你好，请准备上课。',
      notes: 'Simulasi alokasi pembuka kelas.',
    },
    {
      id: 'sim-phase-2',
      title: 'Pengenalan Kosakata & Tata Bahasa',
      durationMinutes: durations[1],
      role: 'A',
      teacherSteps: `Perkenalkan ${preset.vocabulary.length} kosakata inti dan jelaskan pola kalimat utama secara bertahap dengan contoh kontekstual.${extraNote}`,
      studentActivity: 'Siswa mencatat pinyin bertanda nada dan membaca ulang secara bergantian.',
      targetMandarin: preset.vocabulary
        .slice(0, 3)
        .map((v) => `${v.hanzi} (${v.pinyin})`)
        .join(' · '),
    },
    {
      id: 'sim-phase-3',
      title: 'Simulasi Peran & Latihan Terbimbing',
      durationMinutes: durations[2],
      role: 'I',
      teacherSteps: 'Bagikan kartu skenario berpasangan dan bimbing ketepatan nada ke-2 dan ke-3 saat siswa berdialog.',
      studentActivity: 'Siswa mempraktikkan dialog 2 putaran dengan teman sebangku lalu tampil singkat.',
      targetMandarin: preset.targetMandarin[1] || preset.targetMandarin[0],
    },
    {
      id: 'sim-phase-4',
      title: 'Evaluasi Cepat & Umpan Balik',
      durationMinutes: durations[3],
      role: 'AI',
      teacherSteps: 'Berikan 3 pertanyaan kilat (exit ticket) dan rangkum poin perbaikan pelafalan kelas.',
      studentActivity: 'Siswa menyusun 1 kalimat mandiri dalam Hanzi/Pinyin sebagai tiket keluar.',
      targetMandarin: preset.targetMandarin[2] || preset.targetMandarin[0],
    },
  ];

  return {
    title: `${cleanTopic} · ${input.hskLevel}`,
    topic: cleanTopic,
    hskLevel: input.hskLevel || 'HSK 3',
    educationLevel: input.educationLevel || 'sma',
    durationMinutes: input.durationMinutes || 60,
    teachingStyle: input.teachingStyle || 'Komunikatif & Simulasi Peran',
    focusSkills: input.focusSkills?.length ? input.focusSkills : ['Menyimak', 'Berbicara', 'Kosakata'],
    objectives: [
      `Siswa mampu melafalkan dan memaknai ${preset.vocabulary.length} kosakata inti tentang "${cleanTopic}" dengan nada tepat.`,
      `Siswa dapat menerapkan pola kalimat ${input.hskLevel} dalam simulasi dialog dua arah secara percaya diri.`,
      'Siswa mampu menyusun kembali kalimat sederhana berbasis kosakata topik tanpa bantuan terjemahan.',
    ],
    vocabulary: preset.vocabulary,
    grammarFocus: preset.grammarFocus,
    phases,
    closingReflection: `<p>Refleksi penutup: tanyakan kata Mandarin baru yang paling mudah diingat siswa dari topik <strong>${cleanTopic}</strong> dan perbaiki satu pola kesalahan nada bersama.</p>`,
    homeworkSuggestion: `<p>Siswa merekam 2 kalimat topik <strong>${cleanTopic}</strong> melalui AI Speaking Coach dan menyimpan minimal 3 kosakata baru ke Flashcard.</p>`,
  };
}

export function buildSimulatedLessonRefinement(
  input: AiRefineLessonSectionInput
): Partial<LessonPlanSnapshot> {
  const snap = input.snapshot;
  if (input.section === 'objectives') {
    if (input.action === 'shorten') {
      return {
        objectives: snap.objectives.slice(0, 2).map((o) => o.split(' dengan ')[0]),
      };
    }
    return {
      objectives: [
        ...snap.objectives,
        `Siswa aktif merespons pertanyaan situasi "${snap.topic}" dalam pasangan belajar (${snap.hskLevel}).`,
      ],
    };
  }
  if (input.section === 'grammarFocus') {
    if (input.action === 'simplify') {
      return {
        grammarFocus: `<p>Rumus praktis: <strong>Subjek + Kata Kerja Inti + Objek</strong> untuk topik <em>${snap.topic}</em>. Gunakan intonasi naik pada kalimat tanya <strong>吗</strong>.</p>`,
      };
    }
    if (input.action === 'shorten') {
      return {
        grammarFocus: `<p>Pola inti <strong>${snap.topic}</strong>: susun kalimat singkat S-P-O dengan keterangan waktu sebelum kata kerja.</p>`,
      };
    }
    return {
      grammarFocus: `${snap.grammarFocus}<p>Catatan pengajar: tekankan perbedaan posisi keterangan waktu dan partikel aspek <strong>了 (le)</strong> saat memberi umpan balik lisan.</p>`,
    };
  }
  if (input.section === 'closingReflection') {
    return {
      closingReflection: `<p>Evaluasi 3 menit: siswa menyebutkan 1 kalimat Mandarin tentang <strong>${snap.topic}</strong> sebelum kelas berakhir.</p>`,
    };
  }
  if (input.section === 'homeworkSuggestion') {
    return {
      homeworkSuggestion: `<p>Tulis 3 kalimat pendek topik <strong>${snap.topic}</strong> di catatan siswa dan uji pengucapannya di Speaking Coach.</p>`,
    };
  }
  if (input.section === 'phases' && input.phaseId) {
    return {
      phases: snap.phases.map((p) => {
        if (p.id !== input.phaseId) return p;
        if (input.action === 'shorten') {
          return {
            ...p,
            teacherSteps: p.teacherSteps.split('.')[0] + '.',
          };
        }
        return {
          ...p,
          studentActivity: `${p.studentActivity} (Variasi simulasi: tukar peran dan ulangi dengan tempo alami.)`,
        };
      }),
    };
  }
  return {};
}

function buildPresetFallbackQuestions(topic: string, hskLevel: string): QuizQuestion[] {
  const preset = matchTopicPreset(topic);
  return preset.vocabulary.map((v, idx) => {
    const others = preset.vocabulary.filter((item) => item.hanzi !== v.hanzi).slice(0, 3);
    const distractors =
      others.length === 3
        ? others
        : [
            ...others,
            { hanzi: '会议', pinyin: 'huìyì', meaning: 'rapat / meeting' },
            { hanzi: '报告', pinyin: 'bàogào', meaning: 'laporan' },
            { hanzi: '同事', pinyin: 'tóngshì', meaning: 'rekan kerja' },
          ].slice(0, 3);
    const targetIdx = (idx + 1) % 4;
    const rawOpts = distractors.map((d) => ({ text: d.meaning, pinyin: d.pinyin }));
    rawOpts.splice(targetIdx, 0, { text: v.meaning, pinyin: v.pinyin });
    return {
      section: 'Membaca',
      type: 'Kosakata Kerja',
      questionKind: 'multiple_choice',
      sentenceChinese: v.exampleHanzi
        ? `${v.exampleHanzi} — Apa arti kata "${v.hanzi}" pada kalimat ini?`
        : `Apa arti kosakata kerja "${v.hanzi}" (${v.pinyin})?`,
      sentencePinyin: v.examplePinyin || v.pinyin,
      fullSentenceSpeech: v.exampleHanzi || v.hanzi,
      translation: v.exampleMeaning || `Pahami makna "${v.hanzi}" dalam konteks dunia kerja.`,
      options: rawOpts,
      correctIndex: targetIdx,
      points: 10,
      difficulty: 'easy',
      explanation: `Kata "${v.hanzi}" (${v.pinyin}) dalam konteks profesional berarti "${v.meaning}".`,
      tags: [hskLevel, topic],
      source: 'ai',
      reviewStatus: 'draft',
    };
  });
}

function scoreTopicRelevance(topic: string, topicKeys: string[]): number {
  const lower = topic.toLowerCase();
  if (!lower.trim()) return 0;
  let score = 0;
  for (const kw of topicKeys) {
    if (lower.includes(kw.toLowerCase())) score += 2;
  }
  return score;
}

export function buildSimulatedQuestionsBatch(input: AiQuestionInput): AiQuestionBatchOutput {
  const existingNorms = new Set(
    (input.existingStems || []).map((s) => normalizeQuestionStem(s)).filter(Boolean)
  );
  const allowedKinds =
    input.allowedKinds.length > 0 ? input.allowedKinds : (['multiple_choice'] as QuestionKind[]);
  const allowedKindSet = new Set<QuestionKind>(allowedKinds);
  const count = Math.max(1, Math.min(20, input.count || 8));

  const rankedPool = SIMULATION_QUESTION_BANK.map((entry, originalIdx) => ({
    entry,
    score: scoreTopicRelevance(input.topic, entry.topicKeys),
    originalIdx,
  }))
    .sort((a, b) => b.score - a.score || a.originalIdx - b.originalIdx)
    .map((item) => item.entry.question as QuizQuestion);

  const fallbackPool = buildPresetFallbackQuestions(input.topic, input.hskLevel);
  const fullPool = [...rankedPool, ...fallbackPool];

  const pickedTemplates: QuizQuestion[] = [];
  const usedNorms = new Set<string>(existingNorms);

  const tryPick = (candidate: QuizQuestion): boolean => {
    const stem = candidate.sentenceChinese || candidate.ttsText || '';
    const norm = normalizeQuestionStem(stem);
    if (!norm || usedNorms.has(norm)) return false;
    usedNorms.add(norm);
    pickedTemplates.push(candidate);
    return true;
  };

  let cursor = 0;
  while (pickedTemplates.length < count && cursor < count * allowedKinds.length + fullPool.length) {
    const wantedKind = allowedKinds[cursor % allowedKinds.length];
    const match = fullPool.find((q) => {
      const qKind = (q.questionKind || 'multiple_choice') as QuestionKind;
      if (qKind !== wantedKind) return false;
      const norm = normalizeQuestionStem(q.sentenceChinese || q.ttsText || '');
      return Boolean(norm) && !usedNorms.has(norm);
    });
    if (match) {
      tryPick(match);
    }
    cursor++;
    if (cursor > allowedKinds.length * 4 && pickedTemplates.length === cursor - allowedKinds.length * 4) {
      break;
    }
  }

  if (pickedTemplates.length < count) {
    for (const q of fullPool) {
      if (pickedTemplates.length >= count) break;
      const qKind = (q.questionKind || 'multiple_choice') as QuestionKind;
      if (!allowedKindSet.has(qKind)) continue;
      tryPick(q);
    }
  }

  if (pickedTemplates.length < count) {
    for (const q of fullPool) {
      if (pickedTemplates.length >= count) break;
      tryPick(q);
    }
  }

  const runTag = `sim-${Date.now().toString(36)}`;
  const seenLocal = new Set<string>();
  const generated: QuizQuestion[] = pickedTemplates.slice(0, count).map((template, i) => {
    const candidate: QuizQuestion = {
      ...template,
      id: `sim-q-${runTag}-${i + 1}`,
      sentencePinyin: input.includePinyin ? template.sentencePinyin : '',
      explanation: input.includeExplanation
        ? template.explanation
        : `Kunci jawaban merujuk pada kosakata dunia kerja ${input.hskLevel}.`,
      tags: Array.from(new Set([...(template.tags || []), input.hskLevel])),
      reviewStatus: 'draft',
      source: 'ai',
      aiRunId: `sim-run-${runTag}`,
      editedFromAi: false,
    };

    const qGate = checkQuestionQualityGates(candidate, seenLocal);
    if (!qGate.passed) {
      candidate.aiIssues = qGate.issues;
    }
    return candidate;
  });

  const reviewItems = generated.map((q, idx) => ({
    index: idx,
    severity: (q.aiIssues?.length ? 'warning' : 'ok') as 'warning' | 'ok',
    reasons: q.aiIssues || [],
    confidence: 0.96,
  }));

  const review = {
    items: reviewItems,
    overallSummary: `${generated.length} soal unik dunia kerja (${input.hskLevel}) telah melewati pemeriksaan kunci jawaban, pinyin, dan pembahasan.`,
  };

  return {
    questions: attachReviewMetadataToQuestions(generated, review),
    review,
  };
}

export function buildSimulatedTutorReply(input: AiTutorInput): AiTutorOutput {
  const guard = evaluateXiaoBaoInputGuard(input.message, input.turns);
  if (!guard.allowed) {
    return buildRefusalTutorPayload(guard.refusalAnswer);
  }
  const citations = input.contextChunks.map((c) => c.title).filter(Boolean);
  const grounded = citations.length > 0;
  const topChunk = input.contextChunks[0];
  const prompt = input.message.trim();

  if (input.role === 'guru') {
    const refNote = topChunk
      ? `Mengacu pada materi kelas "${topChunk.title}":`
      : `Berikut rancangan skenario kelas Dunia Kerja (${input.hskLevel}):`;
    return {
      answer: [
        `${refNote}`,
        '',
        `### Strategi Simulasi Kantor untuk "${prompt.slice(0, 60)}"`,
        '1. **Pemanasan Kosakata Kerja (3 menit):** Perkenalkan 3 istilah kunci — 会议 (huìyì / rapat), 负责 (fùzé / bertanggung jawab), 发送 (fāsòng / mengirim).',
        '2. **Bermain Peran Rapat Singkat (7 menit):** Siswa berlatih berpasangan sebagai staf dan manajer:\n   - A: 请问，今天上午的会议几点开始？ *(Qǐngwèn, jīntiān shàngwǔ de huìyì jǐ diǎn kāishǐ?)* — Permisi, rapat pagi ini mulai pukul berapa?\n   - B: 十点在三号会议室，我已经把报告发到您的邮箱了。 *(Shí diǎn zài sān hào huìyìshì, wǒ yǐjīng bǎ bàogào fā dào nín de yóuxiāng le.)* — Pukul 10 di ruang rapat 3, saya sudah kirim laporan ke email Anda.',
        '3. **Evaluasi Mandiri (5 menit):** Minta siswa menuliskan 1 kalimat konfirmasi email dalam format pinyin bernada.',
      ].join('\n'),
      socraticHint: 'Klik "Kirim ke Rancang Pelajaran" untuk menyimpan aktivitas ini ke modul kelas.',
      citations,
      grounded,
      isOffTopic: false,
      topicTag: 'pedagogi_dunia_kerja',
    };
  }

  if (input.mode === 'quiz_me') {
    return {
      answer: topChunk
        ? `Baik! Mengacu pada materi **${topChunk.title}**, mari uji kosakata dunia kerjamu dengan 2 pertanyaan:`
        : `Siap! Mari latihan 2 soal singkat Bahasa Mandarin Dunia Kerja (${input.hskLevel}):`,
      socraticHint: 'Perhatikan konteks kalimat kerja (rapat, email, atau tanggung jawab) sebelum memilih.',
      citations,
      grounded,
      isOffTopic: false,
      topicTag: 'latihan_dunia_kerja',
      miniQuiz: [
        {
          question: 'Kata kerja yang tepat untuk "mengirimkan laporan ke email atasan" adalah...',
          hanzi: '我已经把报告____到您的邮箱里了。',
          pinyin: 'Wǒ yǐjīng bǎ bàogào ____ dào nín de yóuxiāng lǐ le.',
          options: [
            '发送 (fāsòng · mengirim)',
            '参加 (cānjiā · menghadiri)',
            '出差 (chūchāi · perjalanan dinas)',
            '加班 (jiābān · lembur)',
          ],
          correctIndex: 0,
          explanation: '"发送 (fāsòng)" dipakai untuk mengirimkan file, laporan, atau pesan ke alamat email (邮箱).',
        },
        {
          question: 'Arti kalimat "今天上午的会议改在三号会议室。" adalah...',
          hanzi: '今天上午的会议改在三号会议室。',
          pinyin: 'Jīntiān shàngwǔ de huìyì gǎi zài sān hào huìyìshì.',
          options: [
            'Rapat pagi hari ini dipindahkan ke ruang rapat nomor 3.',
            'Laporan rapat pagi ini sudah disetujui direktur.',
            'Semua rekan kerja harus berangkat dinas pagi ini.',
            'Rapat dengan klien baru ditunda hingga minggu depan.',
          ],
          correctIndex: 0,
          explanation: '"会议 (huìyì)" artinya rapat, dan "改在三号会议室" artinya dipindah pelaksanaannya ke ruang rapat nomor 3.',
        },
      ],
    };
  }

  const matchedIntro = topChunk
    ? `Berdasarkan materi kelas **${topChunk.title}**, yuk kita bahas komunikasi kerja di kantor langkah demi langkah!`
    : `Pertanyaan bagus seputar Mandarin Dunia Kerja **${input.hskLevel}**! Mari kita uraikan dengan jelas:`;

  return {
    answer: [
      matchedIntro,
      '',
      '### Penjelasan Inti Dunia Kerja',
      '- **Pola Kalimat:** `我已经把 + Dokumen/Laporan + 发送给 + Penerima + 了`',
      '- **Contoh Nyata:** 我已经把项目报告发送到您的邮箱里了。 *(Wǒ yǐjīng bǎ xiàngmù bàogào fāsòng dào nín de yóuxiāng lǐ le.)* — Saya sudah mengirimkan laporan proyek ke email Anda.',
      '- **Kosakata Kunci:** **负责** *(fùzé)* (bertanggung jawab) · **准时** *(zhǔnshí)* (tepat waktu) · **会议** *(huìyì)* (rapat).',
      '',
      'Sekarang giliranmu mencoba: ubah kata laporan **(报告 bàogào)** menjadi kontrak **(合同 hétong)** dalam kalimat yang sama!',
    ].join('\n'),
    socraticHint: 'Ganti kata "项目报告" dengan "合作合同 (hézuò hétong)" menggunakan struktur 把!',
    citations,
    grounded,
    isOffTopic: false,
    topicTag: topChunk ? 'materi_dunia_kerja' : 'tata_bahasa_bisnis',
  };
}

export function buildSimulatedSpeechEvaluation(input: AiSpeechInput): AiSpeechOutput {
  const cleanTarget = input.targetText.trim() || '请问，今天上午的会议几点开始？';
  const cleanPinyin = input.targetPinyin.trim() || 'Qǐngwèn, jīntiān shàngwǔ de huìyì jǐ diǎn kāishǐ?';
  const hanziChars = Array.from(cleanTarget.replace(/[\s，。？！、,.?!]/g, ''));
  const pinyinTokens = cleanPinyin.replace(/[，。？！,.?!]/g, ' ').split(/\s+/).filter(Boolean);

  const wordMatches: SpeakingWordMatch[] = hanziChars.slice(0, 12).map((ch, idx) => {
    const py = pinyinTokens[idx] || '';
    const isCoachingSpot = idx === Math.min(2, Math.max(0, hanziChars.length - 1));
    return {
      word: ch,
      pinyin: py || undefined,
      expectedPinyin: py || undefined,
      status: isCoachingSpot ? 'close' : 'match',
      note: isCoachingSpot ? 'Kontur nada bisa sedikit lebih ditegaskan.' : undefined,
    };
  });

  return {
    transcript: cleanTarget,
    transcriptHanzi: cleanTarget,
    transcriptPinyin: cleanPinyin,
    pinyinGuess: cleanPinyin,
    wordMatches,
    toneFlags: [
      'Intonasi kalimat bisnis terdengar sopan dan jelas.',
      'Pastikan suku kata nada ke-4 turun cepat dan mantap saat mengucapkan kata kerja utama.',
    ],
    toneNotes: [
      'Tempo bicara stabil untuk situasi rapat profesional.',
      'Jaga kejelasan jeda setelah kata sapaan pembuka.',
    ],
    estimatedScore: { low: 83, high: 92 },
    rangeScore: { low: 83, high: 92 },
    overallConfidence: 0.91,
    confidence: 0.91,
    fluencyNote: 'Tempo pelafalan alami dan artikulasi profesional untuk presentasi kerja.',
    tips: [
      'Putar "Dengar Contoh" lalu tirukan penekanan nada kata kunci.',
      'Beri jeda singkat setelah subyek sebelum mengucapkan kata kerja.',
    ],
    suggestion: 'Pertahankan artikulasi yang jernih untuk komunikasi rapat kantor.',
    fallbackUsed: false,
  };
}

export function buildSimulatedVisionVocab(input: AiVisionInput): AiVisionOutput {
  const hint = (input.hintLabel || '').trim().toLowerCase();
  const matched = hint
    ? VISION_DICTIONARY.find((entry) => entry.keywords.some((kw) => hint.includes(kw)))
    : VISION_DICTIONARY[0];

  if (matched) {
    return {
      refused: false,
      ...matched.output,
      confidence: 0.94,
    };
  }

  return {
    refused: false,
    objectId: 'sim-custom',
    hanzi: '文件',
    pinyin: 'wénjiàn',
    meaningId: input.hintLabel?.trim() || 'dokumen kerja',
    partOfSpeech: 'kata benda',
    measureWord: '份 (fèn)',
    categoryTag: 'Administrasi Kantor',
    exampleSentence: {
      hanzi: '请把这份文件放在林经理的办公桌上。',
      pinyin: 'Qǐng bǎ zhè fèn wénjiàn fàng zài Lín jīnglǐ de bàngōngzhuō shàng.',
      meaningId: `Tolong letakkan dokumen (${input.hintLabel?.trim() || 'ini'}) di atas meja kerja Manajer Lin.`,
    },
    confidence: 0.88,
  };
}
