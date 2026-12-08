import type { QuizQuestion } from '../types';

export interface PlacementResult {
  score: number;
  maxScore: number;
  recommendedLevel: string;
  recommendedClassId?: string;
  completedAt: string;
  skipped?: boolean;
}

export interface StudentEntity {
  id: string;
  name: string;
  hanzi: string;
  email: string;
  whatsapp?: string;
  nim: string;
  univ: string;
  city: string;
  hskLevel: string;
  avatarInitials: string;
  createdAt: string;
  joinedClassAt?: Record<string, string>; // classId -> 'YYYY-MM-DD HH:mm'
  placementResult?: PlacementResult;
}

export type EducationLevel =
  | 'preschool'
  | 'sd'
  | 'smp'
  | 'sma'
  | 'mahasiswa'
  | 'dewasa'
  | 'general';

export const EDUCATION_LEVEL_LABELS: Record<EducationLevel, string> = {
  preschool: 'Prasekolah / TK',
  sd: 'SD (Sekolah Dasar)',
  smp: 'SMP (Sekolah Menengah Pertama)',
  sma: 'SMA / SMK (Sekolah Menengah Atas)',
  mahasiswa: 'Mahasiswa',
  dewasa: 'Dewasa / Profesional',
  general: 'Umum',
};

export interface ClassEntity {
  id: string;
  code: string;
  name: string;
  level: string;
  educationLevel?: EducationLevel;
  teacherId: string;
  scheduleText: string;
  recurrence: {
    days: number[]; // 0=Min, 1=Sen, 2=Sel, 3=Rab, 4=Kam, 5=Jum, 6=Sab
    start: string;  // HH:mm
    end: string;    // HH:mm
    startDate?: string; // YYYY-MM-DD
    until?: string; // YYYY-MM-DD
    excludedWeekdays?: Array<{ weekday: number; fromDate: string; reason?: string }>;
    excludedDates?: string[]; // YYYY-MM-DD
    excludedDateReasons?: Record<string, string>;
  };
  meetingLink: string;
  status: 'aktif' | 'arsip';
  cancelled?: boolean;
  cancelReason?: string;
  cancelledAt?: string;
  studentIds: string[];
  capacity: number;
  joinCode?: string;
  joinMode?: 'auto' | 'approval';
  aiStudentFeatures?: boolean;
  pendingMembers?: {
    studentId: string;
    name: string;
    email: string;
    requestedAt: string;
  }[];
  progress: {
    done: number;
    total: number;
    customTotal?: boolean;
  };
}

export interface FileAttachment {
  id: string;
  name: string;
  size: number;
  mime: string;
  blobKey: string;
  durationSec?: number;
}

export interface TargetSpec {
  mode: 'all' | 'classes' | 'students';
  classIds: string[];
  studentIds: string[];
}

export interface AgendaRecurrence {
  frequency: 'once' | 'weekly' | 'daily';
  weekdays?: number[]; // 0=Min .. 6=Sab
  excludedWeekdays?: Array<{ weekday: number; fromDate: string; reason?: string }>;
  until?: string; // YYYY-MM-DD
  excludedDates?: string[]; // YYYY-MM-DD
  excludedDateReasons?: Record<string, string>;
}

export interface AgendaEntity {
  id: string;
  type: 'live' | 'tugas' | 'kuis' | 'ujian' | 'konsultasi';
  title: string;
  date: string;  // YYYY-MM-DD
  start: string; // HH:mm
  end: string;   // HH:mm
  classIds: string[];
  participantIds: string[];
  target?: TargetSpec;
  meetingLink: string;
  topic: string;
  notes: string;
  attachments: FileAttachment[];
  createdBy: string;
  cancelled?: boolean;
  cancelReason?: string;
  recurrence?: AgendaRecurrence;
  recurrenceSeriesId?: string;
}

export interface MaterialEntity {
  id: string;
  title: string;
  hanzi: string;
  level: string;
  category: string;
  type: string;
  description: string;
  classIds: string[];
  studentIds?: string[];
  target?: TargetSpec;
  attachments: FileAttachment[];
  status: 'draft' | 'published';
  createdAt: string;
  authorName?: string;
  views: number;
  likes: number;
  aiAssisted?: boolean;
  aiRunId?: string;
}

export interface QuizEntity {
  id: string;
  title: string;
  hskLevel: string;
  description: string;
  classIds: string[];
  studentIds?: string[];
  target?: TargetSpec;
  timeLimitMinutes: number;
  opensAt: string;
  closesAt: string;
  attemptsAllowed: number;
  passingGrade: number;
  shuffleQuestions: boolean;
  shuffleOptions: boolean;
  showAnswersAfter: 'immediately' | 'after-grading' | 'never';
  allowExitResume: boolean;
  status: 'draft' | 'published' | 'closed';
  questions: QuizQuestion[];
  aiAssisted?: boolean;
  aiRunId?: string;
}

export type QuizAnswerValue = number | string | string[];

export interface QuestionGradeOverride {
  isCorrect: boolean;
  reason?: string;
}

export interface ManualGradeAdjustment {
  score: number;
  percentage: number;
  reason?: string;
  editedAt: string;
  editedBy: string;
}

export interface GradeAttemptOptions {
  score?: number;
  percentage?: number;
  questionOverrides?: Record<number, QuestionGradeOverride>;
  adjustmentReason?: string;
  resetToAuto?: boolean;
  editedBy?: string;
}

export interface AttemptEntity {
  id: string;
  quizId: string;
  studentId: string;
  startedAt: string;
  deadlineAt: string;
  submittedAt?: string;
  status: 'berjalan' | 'dikirim' | 'dinilai';
  answers: Record<number, QuizAnswerValue>;
  flagged: number[];
  timeSpentSec: number;
  score: number;
  percentage: number;
  originalScore?: number;
  originalPercentage?: number;
  questionOverrides?: Record<number, QuestionGradeOverride>;
  manualAdjustment?: ManualGradeAdjustment;
  sectionStats?: {
    mendengar?: { correct: number; total: number };
    membaca?: { correct: number; total: number };
    menulis?: { correct: number; total: number };
  };
  feedback?: string;
  releasedAt?: string;
  dikerjakanOffline?: boolean;
  revealedKeys?: Array<{
    index: number;
    correctIndex: number;
    explanation: string;
    acceptedAnswers?: string[];
  }>;
}

export interface AnnouncementEntity {
  id: string;
  title: string;
  body: string;
  category: string;
  priority: 'High' | 'Medium' | 'Normal';
  target: TargetSpec;
  channels: string[];
  sendAt: string;
  status: 'draft' | 'scheduled' | 'sent' | 'archived';
  attachments: FileAttachment[];
  createdAt: string;
}

export interface NotificationMetaItem {
  label: string;
  value: string;
}

export interface NotificationActionItem {
  label: string;
  link: string;
}

export interface NotificationAudience {
  role?: 'siswa' | 'guru' | 'all';
  all?: boolean;
  classIds?: string[];
  studentIds?: string[];
}

export interface NotificationEntity {
  id: string;
  audience: NotificationAudience;
  title: string;
  body: string;
  bodyHtml?: string;
  type: 'agenda' | 'materi' | 'kuis' | 'nilai' | 'pengumuman' | 'kelas' | 'sertifikat' | 'pesan';
  link: string;
  createdAt: string;
  readBy: string[];
  sender?: {
    name: string;
    role: string;
  };
  meta?: NotificationMetaItem[];
  attachments?: FileAttachment[];
  actions?: NotificationActionItem[];
  relatedType?: string;
  relatedId?: string;
}

export interface StudentNoteEntity {
  id: string;
  studentId: string;
  title: string;
  body: string;
  tags: string[];
  level: string;
  createdAt: string;
  done: boolean;
  readOnly?: boolean;
  sourceLabel?: string;
}

export interface TeacherNoteEntity {
  id: string;
  studentId: string;
  category: string;
  body: string;
  visibleToStudent: boolean;
  createdAt: string;
}

export interface CertificateEntity {
  id: string;
  studentId: string;
  classId: string;
  serial: string;
  issuedAt: string;
  averageScore: number;
  grade: string;
  issuedBy: string;
}

export interface MessageQuestionContext {
  quizId?: string;
  quizTitle?: string;
  questionNumber?: number;
  sentenceChinese: string;
  sentencePinyin?: string;
  translation?: string;
  options: { text: string; pinyin?: string }[];
  correctIndex: number;
  studentAnswer?: number;
  explanation?: string;
}

export interface MessageEntity {
  id: string;
  studentId: string;
  quizId?: string;
  questionId?: string;
  questionContext?: MessageQuestionContext;
  text: string;
  createdAt: string;
  replies: {
    id: string;
    sender: string;
    text: string;
    createdAt: string;
  }[];
}

export type ChatLabel = 'perlu-tindak-lanjut';

export interface ChatThread {
  id: string; // = studentId
  teacherId: string;
  lastMessageId?: string;
  lastMessageAt?: string;
  unreadForTeacher: number;
  unreadForStudent: number;
  pinned: boolean;
  muted: boolean;
  labels: ChatLabel[];
  teacherDraft: string;
  studentDraft: string;
  lastAutoReplyDate?: string;
  lastBellNotifForTeacherAt?: number;
  lastBellNotifForStudentAt?: number;
}

export type ChatMessageType = 'text' | 'image' | 'file' | 'audio' | 'question' | 'agenda' | 'system';
export type ChatDeliveryStatus = 'sending' | 'sent' | 'delivered' | 'read';

export interface ChatMessage {
  id: string;
  threadId: string;
  senderRole: 'siswa' | 'guru' | 'sistem';
  senderId: string;
  type: ChatMessageType;
  text: string;
  attachments: FileAttachment[];
  replyToId?: string;
  questionContext?: MessageQuestionContext;
  refAgendaId?: string;
  status: ChatDeliveryStatus;
  createdAt: string; // ISO string for exact day grouping & sorting
  deliveredAt?: string;
  readAt?: string;
  deletedAt?: string;
  editedAt?: string;
}

export interface PresenceState {
  userId: string;
  role: 'siswa' | 'guru';
  lastSeenAt: number;
  typingInThreadId?: string;
  typingAt?: number;
}

export interface ConsultationHours {
  enabled: boolean;
  startHour: string; // e.g. '08:00'
  endHour: string;   // e.g. '20:00'
  days: number[];    // [1,2,3,4,5,6]
  summaryText: string;
}

export interface QuickReplyTemplate {
  id: string;
  shortcut: string;
  title: string;
  body: string;
}

export interface TeacherProfile {
  id?: string;
  name: string;
  email: string;
  phone?: string;
  titleRole: string;
  univBg: string;
  certifications: string;
  bio: string;
  experienceYears: string;
  specializations: string[];
  defaultMeetingLink?: string;
  consultationHours?: ConsultationHours;
  quickReplies?: QuickReplyTemplate[];
}

export const DEFAULT_TEACHER_PROFILE: TeacherProfile = {
  name: '',
  email: '',
  phone: '',
  titleRole: '',
  univBg: '',
  certifications: '',
  bio: '',
  experienceYears: '',
  specializations: [],
  defaultMeetingLink: '',
  consultationHours: {
    enabled: true,
    startHour: '08:00',
    endHour: '20:00',
    days: [1, 2, 3, 4, 5, 6],
    summaryText: 'Senin - Sabtu, 08:00 - 20:00 WIB',
  },
  quickReplies: [],
};

export type AttendanceStatus = 'hadir' | 'izin' | 'alpa' | 'belum';

export interface AttendanceRecord {
  id: string;
  classId: string;
  date: string; // YYYY-MM-DD
  studentId: string;
  status: AttendanceStatus;
  agendaId?: string;
  markedAt: string;
}

export type FlashcardType = 'kosakata' | 'kalimat' | 'soal';

export interface FlashcardEntity {
  id: string;
  studentId: string;
  type?: FlashcardType;
  hanzi: string;
  pinyin: string;
  meaning: string;
  meaningId?: string;
  example: string;
  sourceLabel?: string;
  tags?: string[];
  kalimat?: {
    hanzi: string;
    pinyin: string;
    meaningId: string;
    grammarNote?: string;
  };
  soal?: {
    questionPrompt: string;
    hanzi?: string;
    pinyin?: string;
    options?: { text: string; pinyin?: string }[];
    correctAnswer: string;
    userAnswer?: string;
    explanation: string;
    quizTitle?: string;
  };
  repetition: number;
  intervalDays: number;
  easeFactor: number;
  dueDate: string; // YYYY-MM-DD
  lastReviewedAt?: string;
  sourceQuizId?: string;
  createdAt: string;
}

export interface HanlySettings {
  minAttendancePercent: number;
}

export interface FeedbackEntity {
  id: string;
  userId: string;
  userName: string;
  role: 'siswa' | 'guru';
  category: string;
  message: string;
  screenshotDataUrl?: string;
  createdAt: string;
}

export * from './aiTypes';
export * from './wave2Types';

export interface HanlyDatabase {
  version: number;
  students: StudentEntity[];
  classes: ClassEntity[];
  agendas: AgendaEntity[];
  materials: MaterialEntity[];
  quizzes: QuizEntity[];
  attempts: AttemptEntity[];
  announcements: AnnouncementEntity[];
  notifications: NotificationEntity[];
  studentNotes: StudentNoteEntity[];
  teacherNotes: TeacherNoteEntity[];
  certificates: CertificateEntity[];
  messages: MessageEntity[];
  chatThreads: ChatThread[];
  chatMessages: ChatMessage[];
  attendance: AttendanceRecord[];
  flashcards: FlashcardEntity[];
  feedbacks?: FeedbackEntity[];
  lessonPlans?: import('./aiTypes').LessonPlanEntity[];
  questionBank?: import('./aiTypes').QuestionBankItem[];
  aiRuns?: import('./aiTypes').AiRunEntity[];
  aiReports?: import('./aiTypes').AiReportEntity[];
  aiCache?: import('./aiTypes').AiCacheEntry[];
  aiSettings?: import('./aiTypes').TeacherAiSettings;
  classAiConsents?: import('./wave2Types').ClassAiConsent[];
  studentAiAcceptances?: import('./wave2Types').StudentAiAcceptance[];
  studentAiUsage?: import('./wave2Types').StudentAiUsageCounter[];
  aiConsentAudit?: import('./wave2Types').AiConsentAuditEvent[];
  forumMessages?: import('./wave2Types').ForumMessageEntity[];
  speakingRecords?: import('./wave2Types').SpeakingPracticeRecord[];
  tutorShares?: import('./wave2Types').TutorShareEntity[];
  tutorSessions?: import('./wave2Types').TutorChatSession[];
  tutorMessages?: import('./wave2Types').TutorChatMessage[];
  settings: HanlySettings;
  teacherProfile?: TeacherProfile;
}
