import type { Json } from '../database.types';
import type {
  AgendaEntity,
  AnnouncementEntity,
  AttemptEntity,
  AttendanceRecord,
  CertificateEntity,
  ChatMessage,
  ChatThread,
  ClassAiConsent,
  ClassEntity,
  FlashcardEntity,
  HanlyDatabase,
  LessonPlanEntity,
  MaterialEntity,
  NotificationEntity,
  QuestionBankItem,
  QuizEntity,
  SpeakingPracticeRecord,
  StudentAiAcceptance,
  StudentEntity,
  StudentNoteEntity,
  TeacherNoteEntity,
  TutorChatMessage,
  TutorChatSession,
} from '../../../store/types';
import type { User } from '../../../types';
import type { OutboxMutationItem } from '../../sync/outboxIdb';
import {
  softDeleteClassInSupabase,
  updateOwnProfileInSupabase,
  upsertAttendanceToSupabase,
  upsertClassToSupabase,
} from './classesRepo';
import {
  softDeleteSharedDocInSupabase,
  upsertSharedDocWithConflictCheck,
} from './contentRepo';
import {
  gradeAttemptInSupabase,
  softDeleteQuizInSupabase,
  submitQuizAttemptToSupabase,
  upsertQuizToSupabase,
} from './quizzesRepo';
import {
  softDeleteUserDocInSupabase,
  upsertAiReportToSupabase,
  upsertCertificateToSupabase,
  upsertConsentToSupabase,
  upsertUserDocToSupabase,
} from './userDocsRepo';
import {
  deleteChatMessageInSupabase,
  fanoutNotificationRpc,
  markMessagesReadInSupabase,
  markNotificationReadInSupabase,
  sendChatMessageToSupabase,
  syncThreadMetadataToSupabase,
} from './commsRepo';
import { linkFilesToClasses } from './storageRepo';
import { normalizeTargetSpec } from '../../../store/selectors';

export async function dispatchOutboxItemToSupabase(
  item: OutboxMutationItem,
  user: User,
  db: HanlyDatabase,
  updatedAtByKey: Record<string, string>
): Promise<void> {
  const uid = user.id;
  if (!uid) return;
  const teacherId = db.teacherProfile?.id || uid;

  switch (item.collection) {
    case 'class': {
      const cls = item.data as unknown as ClassEntity;
      if (item.deleted) {
        await softDeleteClassInSupabase(cls.id);
      } else if (user.role === 'guru') {
        const up = await upsertClassToSupabase(cls, uid);
        if (up) updatedAtByKey[`class:${cls.id}`] = up;
        const teacherName = db.teacherProfile?.name || user.name || 'Pengajar';
        if (item.eventHint === 'class_cancelled') {
          const reason = (cls.cancelReason || '').trim();
          await fanoutNotificationRpc({
            type: 'kelas',
            title: `Kelas Dibatalkan: ${cls.code}`,
            body: reason
              ? `Kelas ${cls.name} dibatalkan oleh ${teacherName}. Catatan pengajar: ${reason}`
              : `Kelas ${cls.name} dibatalkan sementara oleh ${teacherName}.`,
            bodyHtml: `<p>Kelas <strong>${cls.code} - ${cls.name}</strong> telah dibatalkan oleh ${teacherName}.</p>${
              reason ? `<p><strong>Catatan pengajar:</strong> ${reason}</p>` : ''
            }`,
            meta: [
              { label: 'Kelas', value: `${cls.code} (${cls.level})` },
              ...(reason ? [{ label: 'Catatan Pengajar', value: reason }] : []),
            ],
            target: { mode: 'classes', classIds: [cls.id], studentIds: [] },
            link: '/siswa/kelas',
            relatedType: 'class',
            relatedId: cls.id,
          });
        } else if (item.eventHint === 'class_restored') {
          await fanoutNotificationRpc({
            type: 'kelas',
            title: `Kelas Diaktifkan Kembali: ${cls.code}`,
            body: `Kelas ${cls.name} kembali berjalan sesuai jadwal bersama ${teacherName}.`,
            meta: [{ label: 'Kelas', value: `${cls.code} (${cls.level})` }],
            target: { mode: 'classes', classIds: [cls.id], studentIds: [] },
            link: '/siswa/kelas',
            relatedType: 'class',
            relatedId: cls.id,
          });
        }
      }
      return;
    }
    case 'attendance': {
      const att = item.data as unknown as AttendanceRecord;
      if (!item.deleted && (user.role === 'guru' || att.studentId === uid)) {
        await upsertAttendanceToSupabase(att);
      }
      return;
    }
    case 'material': {
      const mat = item.data as unknown as MaterialEntity;
      if (item.deleted) {
        await softDeleteSharedDocInSupabase(mat.id);
        return;
      }
      if (user.role !== 'guru') return;
      const target = normalizeTargetSpec(mat.target, mat.classIds, mat.studentIds);
      await linkFilesToClasses(mat.attachments, target.classIds);
      const res = await upsertSharedDocWithConflictCheck({
        collection: 'material',
        docId: mat.id,
        authorId: uid,
        data: mat as unknown as Json,
        status: mat.status === 'published' ? 'published' : 'draft',
        target,
        baseUpdatedAt: item.baseUpdatedAt,
        labelForConflict: mat.title,
      });
      if (res.updatedAt) updatedAtByKey[`material:${mat.id}`] = res.updatedAt;
      if (mat.status === 'published' && !item.baseUpdatedAt) {
        await fanoutNotificationRpc({
          type: 'materi',
          title: `Materi Baru: ${mat.title}`,
          body: `${db.teacherProfile?.name || 'Pengajar'} mengunggah modul ${mat.level}.`,
          attachments: mat.attachments || [],
          target,
          link: '/siswa/materi',
          relatedType: 'material',
          relatedId: mat.id,
        });
      }
      return;
    }
    case 'agenda': {
      const ag = item.data as unknown as AgendaEntity;
      if (item.deleted) {
        await softDeleteSharedDocInSupabase(ag.id);
        return;
      }
      if (user.role !== 'guru') return;
      const target = normalizeTargetSpec(ag.target, ag.classIds, ag.participantIds);
      await linkFilesToClasses(ag.attachments, target.classIds);
      const res = await upsertSharedDocWithConflictCheck({
        collection: 'agenda',
        docId: ag.id,
        authorId: uid,
        data: ag as unknown as Json,
        status: 'published',
        target,
        baseUpdatedAt: item.baseUpdatedAt,
        labelForConflict: ag.title,
      });
      if (res.updatedAt) updatedAtByKey[`agenda:${ag.id}`] = res.updatedAt;
      if (!item.baseUpdatedAt || ag.cancelled) {
        await fanoutNotificationRpc({
          type: 'agenda',
          title: ag.cancelled ? `Agenda Dibatalkan: ${ag.title}` : `Agenda Baru: ${ag.title}`,
          body: ag.cancelled
            ? `Sesi pada ${ag.date} dibatalkan.${ag.cancelReason ? ` Alasan: ${ag.cancelReason}` : ''}`
            : `Sesi dijadwalkan pada ${ag.date} pukul ${ag.start} - ${ag.end} WIB.`,
          attachments: ag.attachments || [],
          target,
          link: '/siswa/jadwal',
          relatedType: 'agenda',
          relatedId: ag.id,
        });
      }
      return;
    }
    case 'announcement': {
      const ann = item.data as unknown as AnnouncementEntity;
      if (item.deleted) {
        await softDeleteSharedDocInSupabase(ann.id);
        return;
      }
      if (user.role !== 'guru') return;
      const target = normalizeTargetSpec(ann.target);
      const res = await upsertSharedDocWithConflictCheck({
        collection: 'announcement',
        docId: ann.id,
        authorId: uid,
        data: ann as unknown as Json,
        status: ann.status === 'sent' ? 'published' : ann.status === 'archived' ? 'archived' : 'draft',
        target,
        baseUpdatedAt: item.baseUpdatedAt,
        labelForConflict: ann.title,
      });
      if (res.updatedAt) updatedAtByKey[`announcement:${ann.id}`] = res.updatedAt;
      if (ann.status === 'sent' && !item.baseUpdatedAt) {
        await fanoutNotificationRpc({
          type: 'pengumuman',
          title: `Pengumuman: ${ann.title}`,
          body: ann.body.replace(/<[^>]+>/g, '').slice(0, 120),
          bodyHtml: ann.body,
          target,
          link: '/siswa',
          relatedType: 'announcement',
          relatedId: ann.id,
        });
      }
      return;
    }
    case 'lesson_plan': {
      const lp = item.data as unknown as LessonPlanEntity;
      if (item.deleted) {
        await softDeleteSharedDocInSupabase(lp.id);
        return;
      }
      if (user.role !== 'guru') return;
      const st = lp.status === 'approved' ? 'approved' : lp.status === 'in_review' ? 'in_review' : 'ai_draft';
      const res = await upsertSharedDocWithConflictCheck({
        collection: 'lesson_plan',
        docId: lp.id,
        authorId: uid,
        data: lp as unknown as Json,
        status: st,
        baseUpdatedAt: item.baseUpdatedAt,
        labelForConflict: lp.topic,
      });
      if (res.updatedAt) updatedAtByKey[`lesson_plan:${lp.id}`] = res.updatedAt;
      return;
    }
    case 'question_bank': {
      const qb = item.data as unknown as QuestionBankItem;
      if (item.deleted) {
        await softDeleteSharedDocInSupabase(qb.id);
        return;
      }
      if (user.role !== 'guru') return;
      const res = await upsertSharedDocWithConflictCheck({
        collection: 'quiz_meta',
        docId: qb.id,
        authorId: uid,
        data: { kind: 'question_bank', item: qb } as unknown as Json,
        status: qb.reviewStatus === 'approved' ? 'approved' : 'ai_draft',
        baseUpdatedAt: item.baseUpdatedAt,
        labelForConflict: qb.sentenceChinese || qb.stemHanzi || 'Soal',
      });
      if (res.updatedAt) updatedAtByKey[`question_bank:${qb.id}`] = res.updatedAt;
      return;
    }
    case 'quiz': {
      const quiz = item.data as unknown as QuizEntity;
      if (item.deleted) {
        await softDeleteQuizInSupabase(quiz.id);
        return;
      }
      if (user.role !== 'guru') return;
      const up = await upsertQuizToSupabase(quiz, uid, item.baseUpdatedAt);
      if (up) updatedAtByKey[`quiz:${quiz.id}`] = up;
      if (quiz.status === 'published' && !item.baseUpdatedAt) {
        const target = normalizeTargetSpec(quiz.target, quiz.classIds, quiz.studentIds);
        await fanoutNotificationRpc({
          type: 'kuis',
          title: `Kuis Baru Tersedia: ${quiz.title}`,
          body: quiz.description || `Paket kuis ${quiz.hskLevel} siap dikerjakan.`,
          target,
          link: `/siswa/ujian/${quiz.id}`,
          relatedType: 'quiz',
          relatedId: quiz.id,
        });
      }
      return;
    }
    case 'attempt': {
      const att = item.data as unknown as AttemptEntity;
      if (user.role === 'siswa' && att.status === 'dikirim') {
        await submitQuizAttemptToSupabase({
          localAttemptId: att.id,
          quizId: att.quizId,
          answers: att.answers,
          flagged: att.flagged,
          timeSpentSec: att.timeSpentSec,
          offline: Boolean(att.dikerjakanOffline),
        });
      } else if (user.role === 'guru' && att.status === 'dinilai') {
        await gradeAttemptInSupabase(att);
        if (att.releasedAt) {
          await fanoutNotificationRpc({
            type: 'nilai',
            title: 'Hasil Kuis Dirilis',
            body: `Skor Anda: ${att.percentage}%.${att.feedback ? ` Catatan: ${att.feedback}` : ''}`,
            target: { mode: 'students', classIds: [], studentIds: [att.studentId] },
            link: `/siswa/ujian/${att.quizId}`,
            relatedType: 'attempt',
            relatedId: att.id,
          });
        }
      }
      return;
    }
    case 'student_note': {
      const note = item.data as unknown as StudentNoteEntity;
      if (item.deleted) {
        await softDeleteUserDocInSupabase(note.id);
      } else {
        await upsertUserDocToSupabase({
          id: note.id,
          ownerId: uid,
          collection: 'note',
          data: note as unknown as Json,
        });
      }
      return;
    }
    case 'teacher_note': {
      const note = item.data as unknown as TeacherNoteEntity;
      if (item.deleted) {
        await softDeleteSharedDocInSupabase(note.id);
      } else if (user.role === 'guru') {
        await upsertSharedDocWithConflictCheck({
          collection: 'attachment_list',
          docId: note.id,
          authorId: uid,
          data: { ...note, kind: 'teacher_note' } as unknown as Json,
          status: note.visibleToStudent ? 'published' : 'draft',
          target: { mode: 'students', classIds: [], studentIds: [note.studentId] },
        });
        if (note.visibleToStudent && !item.baseUpdatedAt) {
          await fanoutNotificationRpc({
            type: 'pesan',
            title: `Catatan Pembelajaran dari ${db.teacherProfile?.name || 'Pengajar'}`,
            body: note.body.slice(0, 120),
            target: { mode: 'students', classIds: [], studentIds: [note.studentId] },
            link: '/siswa/catatan',
            relatedType: 'teacher_note',
            relatedId: note.id,
          });
        }
      }
      return;
    }
    case 'flashcard': {
      const fc = item.data as unknown as FlashcardEntity;
      if (item.deleted) {
        await softDeleteUserDocInSupabase(fc.id);
      } else {
        await upsertUserDocToSupabase({
          id: fc.id,
          ownerId: uid,
          collection: 'flashcard',
          data: fc as unknown as Json,
        });
      }
      return;
    }
    case 'tutor_session': {
      const sess = item.data as unknown as TutorChatSession;
      if (item.deleted) {
        await softDeleteUserDocInSupabase(sess.id);
      } else {
        const clsTeacherId = sess.sharedWithTeacher
          ? db.classes.find((c) => c.studentIds.includes(uid))?.teacherId || null
          : null;
        await upsertUserDocToSupabase({
          id: sess.id,
          ownerId: uid,
          collection: 'tutor_session',
          data: sess as unknown as Json,
          sharedWithTeacherId: clsTeacherId,
        });
      }
      return;
    }
    case 'tutor_message': {
      const msg = item.data as unknown as TutorChatMessage;
      if (item.deleted) {
        await softDeleteUserDocInSupabase(msg.id);
      } else {
        await upsertUserDocToSupabase({
          id: msg.id,
          ownerId: uid,
          collection: 'tutor_message',
          data: msg as unknown as Json,
        });
      }
      return;
    }
    case 'speaking': {
      const rec = item.data as unknown as SpeakingPracticeRecord;
      if (item.deleted) {
        await softDeleteUserDocInSupabase(rec.id);
      } else {
        const clsTeacherId = rec.sharedWithTeacher
          ? db.classes.find((c) => c.studentIds.includes(uid))?.teacherId || null
          : null;
        await upsertUserDocToSupabase({
          id: rec.id,
          ownerId: uid,
          collection: 'speaking_summary',
          data: rec as unknown as Json,
          sharedWithTeacherId: clsTeacherId,
        });
      }
      return;
    }
    case 'class_ai_consent': {
      const c = item.data as unknown as ClassAiConsent;
      if (user.role === 'guru') {
        await upsertConsentToSupabase({
          classId: c.classId,
          scope: 'class_teacher',
          enabled: c.enabled,
          checklist: { ...c.teacherChecklist, noticeVersion: c.noticeVersion, updatedBy: c.updatedBy } as Json,
          updatedBy: uid,
        });
      }
      return;
    }
    case 'student_ai_acceptance': {
      const acc = item.data as unknown as StudentAiAcceptance;
      await upsertConsentToSupabase({
        classId: acc.classId,
        studentId: acc.studentId,
        scope: 'student_notice',
        enabled: !acc.revokedAt,
        features: { scopes: acc.featureScopes } as Json,
        checklist: { noticeVersion: acc.noticeVersion } as Json,
        updatedBy: uid,
      });
      return;
    }
    case 'ai_report': {
      const rep = item.data as unknown as HanlyDatabase['aiReports'] extends Array<infer U> | undefined ? U : never;
      if (rep) {
        await upsertAiReportToSupabase(rep, uid, db.classes[0]?.id);
      }
      return;
    }
    case 'certificate': {
      const cert = item.data as unknown as CertificateEntity;
      if (user.role === 'guru' && !item.deleted) {
        const stu = db.students.find((s) => s.id === cert.studentId);
        const cls = db.classes.find((c) => c.id === cert.classId);
        await upsertCertificateToSupabase(cert, uid, stu?.name || 'Siswa', cls?.name || 'Kelas');
        await fanoutNotificationRpc({
          type: 'sertifikat',
          title: `Sertifikat Penyelesaian Kelas: ${cls?.name || 'Hanly Academy'}`,
          body: `Selamat! Sertifikat resmi Anda (${cert.serial}) telah diterbitkan.`,
          target: { mode: 'students', classIds: [], studentIds: [cert.studentId] },
          link: '/siswa/nilai',
          relatedType: 'certificate',
          relatedId: cert.id,
        });
      }
      return;
    }
    case 'chat_thread': {
      const thread = item.data as unknown as ChatThread;
      const tId = user.role === 'guru' ? uid : thread.teacherId || teacherId;
      await syncThreadMetadataToSupabase(thread, tId);
      if (
        (user.role === 'guru' && thread.unreadForTeacher === 0) ||
        (user.role === 'siswa' && thread.unreadForStudent === 0)
      ) {
        await markMessagesReadInSupabase(thread.id, tId, user.role || 'siswa');
      }
      return;
    }
    case 'chat_message': {
      const msg = item.data as unknown as ChatMessage;
      if (msg.deletedAt) {
        await deleteChatMessageInSupabase(msg.id);
      } else {
        const clsForStudent = db.classes.find((c) => c.studentIds.includes(msg.threadId));
        const tId = user.role === 'guru' ? uid : clsForStudent?.teacherId || teacherId;
        await sendChatMessageToSupabase(msg, tId);
      }
      return;
    }
    case 'notification': {
      const notif = item.data as unknown as NotificationEntity;
      const isRead = notif.readBy.includes(uid);
      await markNotificationReadInSupabase(notif.id, isRead);
      return;
    }
    case 'own_profile': {
      await updateOwnProfileInSupabase(
        uid,
        item.data as unknown as {
          full_name?: string;
          phone?: string;
          hanzi_name?: string;
          university?: string;
          hsk_level?: string;
        }
      );
      return;
    }
    case 'user_settings': {
      await upsertUserDocToSupabase({
        id: `settings-${uid}`,
        ownerId: uid,
        collection: 'settings',
        data: item.data as unknown as Json,
      });
      return;
    }
    default:
      return;
  }
}
