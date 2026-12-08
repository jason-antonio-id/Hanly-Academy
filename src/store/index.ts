export * from './types';
export * from './selectors';
export * from './persistence';
export * from './notifications';
export * from './classes';
export * from './agendas';
export * from './materials';
export * from './quizzes';
export * from './attempts';
export * from './announcements';
export * from './certificates';
export * from './attendance';
export * from './flashcards';
export * from './presence';
export * from './chat';
export * from './repositories';
export * from './pinyin';
export * from './analytics';
export * from './feedbacks';
export * from './lessons';
export * from './aiStore';
export * from './aiConsentStore';
export * from './interactiveStore';
export * from './live';
export { HSK_PLACEMENT_QUESTIONS } from '../data/placementData';

import * as classesMod from './classes';
import * as agendasMod from './agendas';
import * as materialsMod from './materials';
import * as quizzesMod from './quizzes';
import * as attemptsMod from './attempts';
import * as announcementsMod from './announcements';
import * as notificationsMod from './notifications';
import * as certificatesMod from './certificates';
import * as attendanceMod from './attendance';
import * as flashcardsMod from './flashcards';
import * as chatMod from './chat';
import * as feedbacksMod from './feedbacks';
import * as lessonsMod from './lessons';
import * as aiStoreMod from './aiStore';
import * as aiConsentMod from './aiConsentStore';
import * as interactiveMod from './interactiveStore';
import { getDbSnapshot, persistDb } from './persistence';

export const dbActions = {
  getDbSnapshot,
  persistDb,
  registerOrGetStudent: classesMod.registerOrGetStudent,
  updateStudentProfile: classesMod.updateStudentProfile,
  savePlacementResult: classesMod.savePlacementResult,
  updateTeacherProfile: classesMod.updateTeacherProfile,
  updateAppSettings: classesMod.updateAppSettings,
  saveClass: classesMod.saveClass,
  cancelClass: classesMod.cancelClass,
  cancelClassWeekday: classesMod.cancelClassWeekday,
  cancelClassDate: classesMod.cancelClassDate,
  restoreClass: classesMod.restoreClass,
  deleteClass: classesMod.deleteClass,
  saveAgenda: agendasMod.saveAgenda,
  cancelAgenda: agendasMod.cancelAgenda,
  cancelAgendaWeekday: agendasMod.cancelAgendaWeekday,
  cancelAgendaSeries: agendasMod.cancelAgendaSeries,
  deleteAgenda: agendasMod.deleteAgenda,
  saveStudentNote: agendasMod.saveStudentNote,
  deleteStudentNote: agendasMod.deleteStudentNote,
  saveTeacherNote: agendasMod.saveTeacherNote,
  deleteTeacherNote: agendasMod.deleteTeacherNote,
  saveMaterial: materialsMod.saveMaterial,
  deleteMaterial: materialsMod.deleteMaterial,
  saveQuiz: quizzesMod.saveQuiz,
  deleteQuiz: quizzesMod.deleteQuiz,
  createAttempt: attemptsMod.createAttempt,
  updateAttemptProgress: attemptsMod.updateAttemptProgress,
  submitAttempt: attemptsMod.submitAttempt,
  gradeAttempt: attemptsMod.gradeAttempt,
  saveAnnouncement: announcementsMod.saveAnnouncement,
  deleteAnnouncement: announcementsMod.deleteAnnouncement,
  markNotificationRead: notificationsMod.markNotificationRead,
  markNotificationUnread: notificationsMod.markNotificationUnread,
  markAllNotificationsRead: notificationsMod.markAllNotificationsRead,
  deleteNotification: notificationsMod.deleteNotification,
  issueCertificate: certificatesMod.issueCertificate,
  markAttendance: attendanceMod.markAttendance,
  markBulkAttendance: attendanceMod.markBulkAttendance,
  autoMarkRoomAttendance: attendanceMod.autoMarkRoomAttendance,
  addFlashcard: flashcardsMod.addFlashcard,
  updateFlashcard: flashcardsMod.updateFlashcard,
  moveFlashcardType: flashcardsMod.moveFlashcardType,
  reviewFlashcard: flashcardsMod.reviewFlashcard,
  deleteFlashcard: flashcardsMod.deleteFlashcard,
  saveFeedback: feedbacksMod.saveFeedback,
  deleteFeedback: feedbacksMod.deleteFeedback,
  saveLessonPlan: lessonsMod.saveLessonPlan,
  transitionLessonStatus: lessonsMod.transitionLessonStatus,
  restoreLessonVersion: lessonsMod.restoreLessonVersion,
  deleteLessonPlan: lessonsMod.deleteLessonPlan,
  upsertQuestionBankItems: aiStoreMod.upsertQuestionBankItems,
  updateQuestionBankItem: aiStoreMod.updateQuestionBankItem,
  deleteQuestionBankItem: aiStoreMod.deleteQuestionBankItem,
  submitAiReport: aiStoreMod.submitAiReport,
  resolveAiReport: aiStoreMod.resolveAiReport,
  updateTeacherAiSettings: aiStoreMod.updateTeacherAiSettings,
  saveClassAiConsent: aiConsentMod.saveClassAiConsent,
  revokeClassAiConsent: aiConsentMod.revokeClassAiConsent,
  acceptStudentAiNotice: aiConsentMod.acceptStudentAiNotice,
  revokeStudentAiAcceptance: aiConsentMod.revokeStudentAiAcceptance,
  deleteMyAiData: aiConsentMod.deleteMyAiData,
  postForumMessage: interactiveMod.postForumMessage,
  saveSpeakingPracticeRecord: interactiveMod.saveSpeakingPracticeRecord,
  updateSpeakingTeacherComment: interactiveMod.updateSpeakingTeacherComment,
  saveTutorShare: interactiveMod.saveTutorShare,
  createTutorSession: interactiveMod.createTutorSession,
  updateTutorSession: interactiveMod.updateTutorSession,
  deleteTutorSession: interactiveMod.deleteTutorSession,
  deleteAllTutorSessions: interactiveMod.deleteAllTutorSessions,
  saveTutorMessage: interactiveMod.saveTutorMessage,
  updateTutorMessageFeedback: interactiveMod.updateTutorMessageFeedback,
  sendChatMessage: chatMod.sendChatMessage,
  markAllDeliveredForRole: chatMod.markAllDeliveredForRole,
  markThreadRead: chatMod.markThreadRead,
  deleteChatMessageForAll: chatMod.deleteChatMessageForAll,
  forwardMessageToStudentNote: chatMod.forwardMessageToStudentNote,
  toggleThreadPin: chatMod.toggleThreadPin,
  toggleThreadMute: chatMod.toggleThreadMute,
  toggleThreadLabel: chatMod.toggleThreadLabel,
  saveThreadDraft: chatMod.saveThreadDraft,
  sendMessage: (
    studentId: string,
    text: string,
    _quizId?: string,
    _questionId?: string,
    questionContext?: import('./types').MessageQuestionContext
  ) => chatMod.sendLegacyQuestionToChat(studentId, text, questionContext),
  sendTeacherMessage: (studentId: string, text: string) =>
    chatMod.sendChatMessage({
      threadId: studentId,
      senderRole: 'guru',
      senderId: getDbSnapshot().teacherProfile?.id || 'guru',
      type: 'text',
      text,
    }),
};
