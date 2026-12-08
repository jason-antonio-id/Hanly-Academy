import type { QuizQuestion } from '../types';
import {
  AttemptEntity,
  ClassEntity,
  HanlyDatabase,
  QuizAnswerValue,
  QuizEntity,
  StudentEntity,
} from './types';
import { isPinyinMatch } from './pinyin';
import { getGradableQuestions } from './aiStore';
import { getAttemptVisibility } from './selectors';

export function getQuestionKind(q: QuizQuestion): NonNullable<QuizQuestion['questionKind']> {
  return q.questionKind || 'multiple_choice';
}

export function isQuestionAnswerCorrect(
  q: QuizQuestion,
  ans: QuizAnswerValue | undefined
): boolean {
  const kind = getQuestionKind(q);

  if (kind === 'arrange_words') {
    const target = (q.arrangedWords || []).map((w) => w.trim()).filter(Boolean);
    if (target.length === 0) return false;
    if (Array.isArray(ans)) {
      const cleanAns = ans.map((w) => w.trim()).filter(Boolean);
      return cleanAns.join(' ') === target.join(' ');
    }
    if (typeof ans === 'string') {
      return ans.replace(/\s+/g, '') === target.join('');
    }
    return false;
  }

  if (kind === 'pinyin_type') {
    if (typeof ans !== 'string') return false;
    const accepted =
      q.acceptedPinyin && q.acceptedPinyin.length > 0
        ? q.acceptedPinyin
        : q.sentencePinyin
        ? [q.sentencePinyin]
        : [];
    return isPinyinMatch(ans, accepted);
  }

  // multiple_choice or listening (MCQ with audio)
  return typeof ans === 'number' && ans === q.correctIndex;
}

export function getQuestionCorrectLabel(q: QuizQuestion): string {
  const kind = getQuestionKind(q);
  if (kind === 'arrange_words') {
    return (q.arrangedWords || []).join(' ');
  }
  if (kind === 'pinyin_type') {
    return (q.acceptedPinyin && q.acceptedPinyin[0]) || q.sentencePinyin || '-';
  }
  const opt = q.options[q.correctIndex];
  return opt ? `${opt.text}${opt.pinyin ? ` (${opt.pinyin})` : ''}` : '-';
}

export function formatStudentAnswerLabel(q: QuizQuestion, ans: QuizAnswerValue | undefined): string {
  if (ans === undefined || ans === null) return 'Tidak dijawab';
  const kind = getQuestionKind(q);
  if (kind === 'arrange_words') {
    return Array.isArray(ans) ? (ans.length ? ans.join(' ') : 'Tidak dijawab') : String(ans);
  }
  if (kind === 'pinyin_type') {
    return typeof ans === 'string' && ans.trim() ? ans : 'Tidak dijawab';
  }
  if (typeof ans === 'number' && q.options[ans]) {
    const opt = q.options[ans];
    return `${opt.text}${opt.pinyin ? ` (${opt.pinyin})` : ''}`;
  }
  return 'Tidak dijawab';
}

export interface WeakTopicSummary {
  tag: string;
  wrongCount: number;
  sampleHanzi: string;
  samplePinyin: string;
  sampleMeaning: string;
  sourceQuizId: string;
}

export interface StudentProgressStats {
  recentAttempts: Array<{
    attemptId: string;
    quizId: string;
    quizTitle: string;
    percentage: number;
    passed: boolean;
    dateLabel: string;
  }>;
  skillBreakdown: {
    mendengar: number;
    membaca: number;
    menulis: number;
  };
  attendancePercent: number;
  attendanceCounts: { hadir: number; izin: number; alpa: number; totalMarked: number };
  weakTopics: WeakTopicSummary[];
  eligibility: Array<{
    classId: string;
    className: string;
    classCode: string;
    avgScore: number;
    attendancePercent: number;
    minAttendance: number;
    hasCompletedQuiz: boolean;
    eligible: boolean;
    hasCertificate: boolean;
  }>;
}

export function getStudentProgressStats(
  studentId: string,
  db: Pick<HanlyDatabase, 'attempts' | 'quizzes' | 'attendance' | 'classes' | 'certificates' | 'settings'>
): StudentProgressStats {
  const quizMap = new Map<string, QuizEntity>(db.quizzes.map((q) => [q.id, q]));

  const completedAttempts = (db.attempts || [])
    .filter((a) => {
      if (a.status === 'berjalan') return false;
      const q = quizMap.get(a.quizId);
      return getAttemptVisibility(a, q).canSeeScore;
    })
    .sort((a, b) => (a.submittedAt || a.startedAt).localeCompare(b.submittedAt || b.startedAt));

  const lastEight = completedAttempts.slice(-8);

  const recentAttempts = lastEight.map((att) => {
    const q = quizMap.get(att.quizId);
    const pass = q?.passingGrade ?? 70;
    const rawDate = (att.submittedAt || att.startedAt || '').slice(0, 10);
    return {
      attemptId: att.id,
      quizId: att.quizId,
      quizTitle: q?.title || 'Kuis HSK',
      percentage: att.percentage,
      passed: att.percentage >= pass,
      dateLabel: rawDate,
    };
  });

  const totals = {
    mendengar: { c: 0, t: 0 },
    membaca: { c: 0, t: 0 },
    menulis: { c: 0, t: 0 },
  };

  const weakMap = new Map<string, WeakTopicSummary>();

  completedAttempts.forEach((att) => {
    const qz = quizMap.get(att.quizId);
    const visibility = getAttemptVisibility(att, qz);
    if (att.sectionStats && visibility.canSeeReview) {
      (['mendengar', 'membaca', 'menulis'] as const).forEach((sec) => {
        const s = att.sectionStats?.[sec];
        if (s) {
          totals[sec].c += s.correct;
          totals[sec].t += s.total;
        }
      });
    }
    if (!qz || !visibility.canSeeReview) return;
    getGradableQuestions(qz).forEach((q, idx) => {
      const userAns = att.answers?.[idx];
      const override = att.questionOverrides?.[idx];
      const isCorrect = override ? override.isCorrect : isQuestionAnswerCorrect(q, userAns);
      if (!isCorrect) {
        const tag = (q.tags && q.tags[0]) || q.type || q.section || 'Tata Bahasa';
        const correctOpt = q.options[q.correctIndex];
        const sampleHanzi =
          correctOpt?.text ||
          (q.arrangedWords && q.arrangedWords.join('')) ||
          q.stemHanzi ||
          q.sentenceChinese?.slice(0, 16) ||
          tag;
        const samplePinyin =
          correctOpt?.pinyin ||
          (q.acceptedPinyin && q.acceptedPinyin[0]) ||
          q.sentencePinyin ||
          '';
        const sampleMeaning = q.translation || q.explanation || `Latihan topik ${tag}`;
        const prev = weakMap.get(tag);
        if (prev) {
          prev.wrongCount += 1;
        } else {
          weakMap.set(tag, {
            tag,
            wrongCount: 1,
            sampleHanzi,
            samplePinyin,
            sampleMeaning,
            sourceQuizId: qz.id,
          });
        }
      }
    });
  });

  const pct = (c: number, t: number) => (t > 0 ? Math.round((c / t) * 100) : 0);

  const records = (db.attendance || []).filter((r) => r.studentId === studentId);
  const hadir = records.filter((r) => r.status === 'hadir').length;
  const izin = records.filter((r) => r.status === 'izin').length;
  const alpa = records.filter((r) => r.status === 'alpa').length;
  const counted = hadir + izin + alpa;
  const attendancePercent = counted > 0 ? Math.round((hadir / counted) * 100) : 100;

  const minAttendance = db.settings?.minAttendancePercent ?? 75;
  const enrolledClasses = (db.classes || []).filter((c) => c.studentIds.includes(studentId));

  const eligibility = enrolledClasses.map((cls) => {
    const classRecs = records.filter((r) => r.classId === cls.id);
    const cHadir = classRecs.filter((r) => r.status === 'hadir').length;
    const cCount = classRecs.filter((r) => r.status !== 'belum').length;
    const classAttPct = cCount > 0 ? Math.round((cHadir / cCount) * 100) : 100;

    const classQuizzes = db.quizzes.filter(
      (q) => q.status === 'published' && (q.classIds.includes(cls.id) || q.target?.mode === 'all')
    );
    const classAtts = completedAttempts.filter((a) => classQuizzes.some((q) => q.id === a.quizId));
    const avgScore =
      classAtts.length > 0
        ? Math.round(classAtts.reduce((s, a) => s + a.percentage, 0) / classAtts.length)
        : 0;
    const hasCompletedQuiz = classAtts.length > 0;
    const hasCertificate = (db.certificates || []).some(
      (cert) => cert.studentId === studentId && cert.classId === cls.id
    );
    return {
      classId: cls.id,
      className: cls.name,
      classCode: cls.code,
      avgScore,
      attendancePercent: classAttPct,
      minAttendance,
      hasCompletedQuiz,
      eligible: hasCompletedQuiz && avgScore >= 70 && classAttPct >= minAttendance,
      hasCertificate,
    };
  });

  return {
    recentAttempts,
    skillBreakdown: {
      mendengar: pct(totals.mendengar.c, totals.mendengar.t),
      membaca: pct(totals.membaca.c, totals.membaca.t),
      menulis: pct(totals.menulis.c, totals.menulis.t),
    },
    attendancePercent,
    attendanceCounts: { hadir, izin, alpa, totalMarked: counted },
    weakTopics: Array.from(weakMap.values()).sort((a, b) => b.wrongCount - a.wrongCount),
    eligibility,
  };
}

export interface ItemAnalysisEntry {
  quizId: string;
  quizTitle: string;
  questionIndex: number;
  prompt: string;
  attemptCount: number;
  correctCount: number;
  correctRate: number;
  mostCommonWrongLabel: string;
  flag: 'too_hard' | 'too_easy' | 'ok';
}

export interface AtRiskStudentEntry {
  student: StudentEntity;
  attendancePercent: number;
  failingAttempts: number;
  reasons: string[];
}

export interface ClassAnalyticsResult {
  classEntity: ClassEntity | null;
  averageScore: number;
  averageTrend: Array<{ label: string; average: number; count: number }>;
  histogram: Array<{ range: string; count: number }>;
  itemAnalysis: ItemAnalysisEntry[];
  atRiskStudents: AtRiskStudentEntry[];
}

export function getClassAnalytics(
  classId: string,
  db: Pick<HanlyDatabase, 'classes' | 'students' | 'quizzes' | 'attempts' | 'attendance' | 'settings'>
): ClassAnalyticsResult {
  const cls =
    classId === 'ALL'
      ? null
      : db.classes.find((c) => c.id === classId) || null;

  const targetStudents = cls
    ? db.students.filter((s) => cls.studentIds.includes(s.id))
    : db.students;
  const studentIdSet = new Set(targetStudents.map((s) => s.id));

  const targetQuizzes = db.quizzes.filter((q) => {
    if (!cls) return true;
    const spec = q.target;
    if (spec?.mode === 'all') return true;
    return q.classIds.includes(cls.id) || Boolean(spec?.classIds?.includes(cls.id));
  });
  const quizMap = new Map(targetQuizzes.map((q) => [q.id, q]));

  const relevantAttempts = (db.attempts || []).filter(
    (a) =>
      a.status !== 'berjalan' &&
      studentIdSet.has(a.studentId) &&
      quizMap.has(a.quizId)
  );

  const averageScore =
    relevantAttempts.length > 0
      ? Math.round(relevantAttempts.reduce((sum, a) => sum + a.percentage, 0) / relevantAttempts.length)
      : 0;

  // Class average trend per quiz or chronological batches
  const averageTrend = targetQuizzes
    .map((qz) => {
      const atts = relevantAttempts.filter((a) => a.quizId === qz.id);
      if (atts.length === 0) return null;
      const avg = Math.round(atts.reduce((s, a) => s + a.percentage, 0) / atts.length);
      return {
        label: qz.title.length > 18 ? `${qz.title.slice(0, 18)}...` : qz.title,
        average: avg,
        count: atts.length,
      };
    })
    .filter((x): x is NonNullable<typeof x> => Boolean(x));

  // Histogram buckets
  const buckets = [
    { range: '0-59', min: 0, max: 59, count: 0 },
    { range: '60-69', min: 60, max: 69, count: 0 },
    { range: '70-79', min: 70, max: 79, count: 0 },
    { range: '80-89', min: 80, max: 89, count: 0 },
    { range: '90-100', min: 90, max: 100, count: 0 },
  ];
  relevantAttempts.forEach((a) => {
    const b = buckets.find((bk) => a.percentage >= bk.min && a.percentage <= bk.max);
    if (b) b.count += 1;
  });

  // Item analysis
  const itemAnalysis: ItemAnalysisEntry[] = [];
  targetQuizzes.forEach((qz) => {
    const qAtts = relevantAttempts.filter((a) => a.quizId === qz.id);
    if (qAtts.length === 0) return;

    getGradableQuestions(qz).forEach((q, qIdx) => {
      let correctCount = 0;
      const wrongCounts = new Map<string, number>();

      qAtts.forEach((att) => {
        const ans = att.answers?.[qIdx];
        const override = att.questionOverrides?.[qIdx];
        const isCorrect = override ? override.isCorrect : isQuestionAnswerCorrect(q, ans);
        if (isCorrect) {
          correctCount += 1;
        } else {
          const label = formatStudentAnswerLabel(q, ans);
          wrongCounts.set(label, (wrongCounts.get(label) || 0) + 1);
        }
      });

      const correctRate = Math.round((correctCount / qAtts.length) * 100);
      let mostCommonWrongLabel = '-';
      let maxWrong = 0;
      wrongCounts.forEach((cnt, lbl) => {
        if (cnt > maxWrong) {
          maxWrong = cnt;
          mostCommonWrongLabel = lbl;
        }
      });

      const flag: ItemAnalysisEntry['flag'] =
        correctRate < 30 ? 'too_hard' : correctRate > 95 ? 'too_easy' : 'ok';

      itemAnalysis.push({
        quizId: qz.id,
        quizTitle: qz.title,
        questionIndex: qIdx,
        prompt: q.sentenceChinese || q.stemHanzi || q.type,
        attemptCount: qAtts.length,
        correctCount,
        correctRate,
        mostCommonWrongLabel,
        flag,
      });
    });
  });

  // At-risk students
  const minAtt = db.settings?.minAttendancePercent ?? 75;
  const atRiskStudents: AtRiskStudentEntry[] = [];

  targetStudents.forEach((stu) => {
    const attRecs = (db.attendance || []).filter(
      (r) => r.studentId === stu.id && (!cls || r.classId === cls.id) && r.status !== 'belum'
    );
    const hadir = attRecs.filter((r) => r.status === 'hadir').length;
    const attPct = attRecs.length > 0 ? Math.round((hadir / attRecs.length) * 100) : 100;

    const stuAttempts = relevantAttempts.filter((a) => a.studentId === stu.id);
    const failingCount = stuAttempts.filter((a) => {
      const q = quizMap.get(a.quizId);
      const pass = q?.passingGrade ?? 70;
      return a.percentage < pass;
    }).length;

    const reasons: string[] = [];
    if (attRecs.length > 0 && attPct < minAtt) {
      reasons.push(`Kehadiran ${attPct}% (< ${minAtt}%)`);
    }
    if (failingCount >= 2) {
      reasons.push(`${failingCount} nilai kuis di bawah KKM`);
    }

    if (reasons.length > 0) {
      atRiskStudents.push({
        student: stu,
        attendancePercent: attPct,
        failingAttempts: failingCount,
        reasons,
      });
    }
  });

  return {
    classEntity: cls,
    averageScore,
    averageTrend,
    histogram: buckets.map(({ range, count }) => ({ range, count })),
    itemAnalysis,
    atRiskStudents,
  };
}
