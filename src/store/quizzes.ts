import { QuizEntity } from './types';
import { getDbSnapshot, persistDb } from './persistence';
import { normalizeTargetSpec } from './selectors';
import { buildAudienceFromTarget } from './notifications';
import { getQuizUnapprovedAiQuestions } from './aiStore';
import { nowDateTimeStr } from '../lib/date';
import { createUniqueId } from '../lib/id';
import { clearTombstone, markTombstone } from '../lib/supabase/repos/syncTombstones';

export function saveQuiz(quizData: Omit<QuizEntity, 'id'> & { id?: string }): QuizEntity {
  if (quizData.status === 'published') {
    const unapproved = getQuizUnapprovedAiQuestions(quizData.questions || []);
    if (unapproved.length > 0) {
      throw new Error(
        `UNAPPROVED_AI_QUESTIONS:${unapproved.length}:Masih ada ${unapproved.length} soal draf atau ditolak AI yang belum disetujui guru.`
      );
    }
  }

  const db = getDbSnapshot();
  const target = normalizeTargetSpec(quizData.target, quizData.classIds, quizData.studentIds);

  let saved: QuizEntity;
  let quizzes: QuizEntity[];

  if (quizData.id) {
    saved = {
      ...quizData,
      target,
      classIds: target.classIds,
      studentIds: target.studentIds,
      id: quizData.id,
    };
    quizzes = db.quizzes.map((q) => (q.id === quizData.id ? saved : q));
  } else {
    saved = {
      ...quizData,
      target,
      classIds: target.classIds,
      studentIds: target.studentIds,
      id: createUniqueId('quiz'),
    };
    quizzes = [saved, ...db.quizzes];
  }

  const notifications = [...db.notifications];
  if (saved.status === 'published') {
    notifications.unshift({
      id: createUniqueId('notif'),
      audience: buildAudienceFromTarget(target),
      title: `Kuis Baru Tersedia: ${saved.title}`,
      body: `Paket latihan dengan batas waktu ${saved.timeLimitMinutes > 0 ? saved.timeLimitMinutes + ' menit' : 'tanpa batas'} siap dikerjakan.`,
      bodyHtml: `<p>${saved.description || `Simulasi kuis ${saved.hskLevel} siap dikerjakan oleh siswa.`}</p>`,
      sender: {
        name: db.teacherProfile?.name || 'Pengajar',
        role: db.teacherProfile?.titleRole || 'Pengajar Mandarin',
      },
      meta: [
        { label: 'Tingkat', value: saved.hskLevel },
        { label: 'Batas Waktu', value: saved.timeLimitMinutes > 0 ? `${saved.timeLimitMinutes} Menit` : 'Tanpa Batas Waktu' },
        { label: 'Percobaan', value: `${saved.attemptsAllowed} kali` },
        { label: 'Passing Grade', value: `${saved.passingGrade}%` },
      ],
      actions: [{ label: 'Mulai Kuis', link: `/siswa/ujian/${saved.id}` }],
      type: 'kuis',
      link: `/siswa/ujian/${saved.id}`,
      relatedType: 'quiz',
      relatedId: saved.id,
      createdAt: nowDateTimeStr(),
      readBy: [],
    });
  }

  clearTombstone('quiz', saved.id);
  persistDb({ ...db, quizzes, notifications });
  return saved;
}

export function deleteQuiz(quizId: string) {
  markTombstone('quiz', quizId);
  const db = getDbSnapshot();
  const quizzes = db.quizzes.filter((q) => q.id !== quizId);
  persistDb({ ...db, quizzes });
}
