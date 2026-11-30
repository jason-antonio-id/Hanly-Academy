export interface User {
  id?: string;
  studentId?: string;
  teacherId?: string;
  name: string;
  email: string;
  role?: 'siswa' | 'guru';
  whatsapp?: string;
  hskLevel?: string;
  university?: string;
  avatarInitials?: string;
  onboardingCompleted?: boolean;
}

export type QuestionKind = 'multiple_choice' | 'arrange_words' | 'pinyin_type' | 'listening';

export interface QuizOption {
  text: string;
  pinyin: string;
  meaning?: string;
}

export interface QuizAudioAttachment {
  id: string;
  name: string;
  size: number;
  mime: string;
  blobKey: string;
  durationSec?: number;
}

export interface QuizQuestion {
  id?: string;
  section?: 'Mendengar' | 'Membaca' | 'Menulis' | string;
  type: string;
  questionKind?: QuestionKind;
  stemHanzi?: string;
  stemPinyin?: string;
  sentenceChinese?: string;
  sentencePinyin?: string;
  fullSentenceSpeech?: string;
  translation?: string;
  ttsText?: string;
  options: QuizOption[];
  correctIndex: number;
  arrangedWords?: string[];
  acceptedPinyin?: string[];
  audioAttachment?: QuizAudioAttachment;
  replayLimit?: number;
  points?: number;
  difficulty?: string;
  explanation: string;
  tags?: string[];
  source?: 'manual' | 'ai';
  reviewStatus?: 'draft' | 'approved' | 'rejected';
  aiRunId?: string;
  reviewedBy?: string;
  reviewedAt?: string;
  editedFromAi?: boolean;
  aiIssues?: string[];
  aiConfidence?: number;
}

export interface ProgramTier {
  id: string;
  badge: string;
  status: string;
  title: string;
  subtitle: string;
  description: string;
  features: string[];
  isFeatured?: boolean;
}

export interface FeaturePillar {
  icon: string;
  title: string;
  description: string;
}

export interface FAQItem {
  id: string;
  question: string;
  answer: string;
}

export interface WaitlistFormData {
  name: string;
  email: string;
  whatsapp?: string;
  university: string;
  level: string;
}
