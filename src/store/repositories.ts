import { useMemo } from 'react';
import {
  AgendaEntity,
  AnnouncementEntity,
  AttemptEntity,
  ChatLabel,
  ChatMessage,
  ChatThread,
  ClassEntity,
  GradeAttemptOptions,
  MaterialEntity,
  NotificationEntity,
  QuizAnswerValue,
  QuizEntity,
  StudentEntity,
} from './types';
import { useDb } from './persistence';
import * as classesMod from './classes';
import * as agendasMod from './agendas';
import * as materialsMod from './materials';
import * as quizzesMod from './quizzes';
import * as attemptsMod from './attempts';
import * as announcementsMod from './announcements';
import * as notificationsMod from './notifications';
import * as chatMod from './chat';
import * as lessonsMod from './lessons';
import * as aiStoreMod from './aiStore';
import { getBlob, putBlob, deleteBlob, getOrCreatePdfBlob } from '../utils/idb';

export interface ClassRepo {
  list(): ClassEntity[];
  save(data: Omit<ClassEntity, 'id'> & { id?: string }): ClassEntity;
  remove(classId: string): void;
  listStudents(): StudentEntity[];
}

export interface AgendaRepo {
  list(): AgendaEntity[];
  save(data: Omit<AgendaEntity, 'id'> & { id?: string }): AgendaEntity;
  cancel(agendaOrId: string | AgendaEntity): void;
  remove(agendaId: string): void;
}

export interface MaterialRepo {
  list(): MaterialEntity[];
  save(data: Omit<MaterialEntity, 'id' | 'views' | 'likes' | 'createdAt'> & { id?: string }): MaterialEntity;
  remove(materialId: string): void;
}

export interface QuizRepo {
  list(): QuizEntity[];
  save(data: Omit<QuizEntity, 'id'> & { id?: string }): QuizEntity;
  remove(quizId: string): void;
}

export interface AttemptRepo {
  list(): AttemptEntity[];
  create(quizId: string, studentId: string): AttemptEntity;
  updateProgress(attemptId: string, answers: Record<number, QuizAnswerValue>, flagged: number[], timeSpentSec: number): void;
  submit(attemptId: string, answers: Record<number, QuizAnswerValue>, flagged: number[], timeSpentSec: number): AttemptEntity | undefined;
  grade(attemptId: string, feedback: string, releaseToStudent?: boolean, options?: GradeAttemptOptions): AttemptEntity | undefined;
}

export interface AnnouncementRepo {
  list(): AnnouncementEntity[];
  save(data: Omit<AnnouncementEntity, 'id' | 'createdAt'> & { id?: string }): AnnouncementEntity;
  remove(annId: string): void;
}

export interface NotificationRepo {
  list(): NotificationEntity[];
  markRead(notificationId: string, userKey: string): void;
  markUnread(notificationId: string, userKey: string): void;
  markAllRead(userKey: string): void;
}

export interface ChatRepo {
  listThreads(): ChatThread[];
  listMessages(threadId: string): ChatMessage[];
  send(input: chatMod.SendChatInput): ChatMessage;
  markRead(threadId: string, readerRole: 'siswa' | 'guru'): void;
  markDelivered(recipientRole: 'siswa' | 'guru', studentId?: string): void;
  deleteForAll(messageId: string): void;
  togglePin(threadId: string): void;
  toggleMute(threadId: string): void;
  toggleLabel(threadId: string, label: ChatLabel): void;
  saveDraft(threadId: string, role: 'siswa' | 'guru', draft: string): void;
}

export interface FileRepo {
  put(key: string, blob: Blob, name: string): Promise<string>;
  get(key: string): Promise<Blob | null>;
  getOrCreatePdf(key: string, name: string): Promise<Blob>;
  remove(key: string): Promise<void>;
}

export const localFileRepo: FileRepo = {
  put: putBlob,
  get: getBlob,
  getOrCreatePdf: getOrCreatePdfBlob,
  remove: deleteBlob,
};

export function useClassRepo(): ClassRepo {
  const classes = useDb((db) => db.classes);
  const students = useDb((db) => db.students);
  return useMemo(
    () => ({
      list: () => classes,
      save: classesMod.saveClass,
      remove: classesMod.deleteClass,
      listStudents: () => students,
    }),
    [classes, students]
  );
}

export function useAgendaRepo(): AgendaRepo {
  const agendas = useDb((db) => db.agendas);
  return useMemo(
    () => ({
      list: () => agendas,
      save: agendasMod.saveAgenda,
      cancel: agendasMod.cancelAgenda,
      remove: agendasMod.deleteAgenda,
    }),
    [agendas]
  );
}

export function useMaterialRepo(): MaterialRepo {
  const materials = useDb((db) => db.materials);
  return useMemo(
    () => ({
      list: () => materials,
      save: materialsMod.saveMaterial,
      remove: materialsMod.deleteMaterial,
    }),
    [materials]
  );
}

export function useQuizRepo(): QuizRepo {
  const quizzes = useDb((db) => db.quizzes);
  return useMemo(
    () => ({
      list: () => quizzes,
      save: quizzesMod.saveQuiz,
      remove: quizzesMod.deleteQuiz,
    }),
    [quizzes]
  );
}

export function useAttemptRepo(): AttemptRepo {
  const attempts = useDb((db) => db.attempts);
  return useMemo(
    () => ({
      list: () => attempts,
      create: attemptsMod.createAttempt,
      updateProgress: attemptsMod.updateAttemptProgress,
      submit: attemptsMod.submitAttempt,
      grade: attemptsMod.gradeAttempt,
    }),
    [attempts]
  );
}

export function useAnnouncementRepo(): AnnouncementRepo {
  const announcements = useDb((db) => db.announcements);
  return useMemo(
    () => ({
      list: () => announcements,
      save: announcementsMod.saveAnnouncement,
      remove: announcementsMod.deleteAnnouncement,
    }),
    [announcements]
  );
}

export function useNotificationRepo(): NotificationRepo {
  const notifications = useDb((db) => db.notifications);
  return useMemo(
    () => ({
      list: () => notifications,
      markRead: notificationsMod.markNotificationRead,
      markUnread: notificationsMod.markNotificationUnread,
      markAllRead: notificationsMod.markAllNotificationsRead,
    }),
    [notifications]
  );
}

export function useChatRepo(): ChatRepo {
  const threads = useDb((db) => db.chatThreads);
  const messages = useDb((db) => db.chatMessages);
  return useMemo(
    () => ({
      listThreads: () => threads,
      listMessages: (threadId: string) =>
        messages
          .filter((m) => m.threadId === threadId)
          .sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
      send: chatMod.sendChatMessage,
      markRead: chatMod.markThreadRead,
      markDelivered: chatMod.markAllDeliveredForRole,
      deleteForAll: chatMod.deleteChatMessageForAll,
      togglePin: chatMod.toggleThreadPin,
      toggleMute: chatMod.toggleThreadMute,
      toggleLabel: chatMod.toggleThreadLabel,
      saveDraft: chatMod.saveThreadDraft,
    }),
    [threads, messages]
  );
}

export function useFileRepo(): FileRepo {
  return localFileRepo;
}

export function useLessonRepo() {
  const lessonPlans = useDb((db) => db.lessonPlans || []);
  return useMemo(
    () => ({
      list: () => lessonPlans,
      save: lessonsMod.saveLessonPlan,
      transitionStatus: lessonsMod.transitionLessonStatus,
      restoreVersion: lessonsMod.restoreLessonVersion,
      remove: lessonsMod.deleteLessonPlan,
    }),
    [lessonPlans]
  );
}

export function useAiRepo() {
  const questionBank = useDb((db) => db.questionBank || []);
  const aiRuns = useDb((db) => db.aiRuns || []);
  const aiReports = useDb((db) => db.aiReports || []);
  const aiSettings = useDb((db) => db.aiSettings);
  return useMemo(
    () => ({
      listQuestionBank: () => questionBank,
      upsertBank: aiStoreMod.upsertQuestionBankItems,
      updateBankItem: aiStoreMod.updateQuestionBankItem,
      removeBankItem: aiStoreMod.deleteQuestionBankItem,
      listRuns: () => aiRuns,
      listReports: () => aiReports,
      submitReport: aiStoreMod.submitAiReport,
      resolveReport: aiStoreMod.resolveAiReport,
      getSettings: () => aiSettings,
      updateSettings: aiStoreMod.updateTeacherAiSettings,
      getOversightStats: aiStoreMod.getAiOversightStats,
    }),
    [questionBank, aiRuns, aiReports, aiSettings]
  );
}
