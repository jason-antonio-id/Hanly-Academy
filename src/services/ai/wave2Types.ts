import type { SpeakingWordMatch } from '../../store/types';

export interface AiSpeechInput {
  pseudonymId: string;
  classId?: string;
  hskLevel: string;
  targetText: string;
  targetPinyin: string;
  audioBase64: string;
  mimeType: string;
}

export interface AiSpeechOutput {
  transcript: string;
  transcriptHanzi: string;
  transcriptPinyin: string;
  pinyinGuess: string;
  wordMatches: SpeakingWordMatch[];
  toneFlags: string[];
  toneNotes: string[];
  estimatedScore: { low: number; high: number };
  rangeScore: { low: number; high: number };
  overallConfidence: number;
  confidence: number;
  fluencyNote: string;
  tips: string[];
  suggestion: string;
  fallbackUsed?: boolean;
}

export interface AiTutorTurn {
  role: 'siswa' | 'tutor' | 'guru' | 'user' | 'assistant';
  text: string;
}

export interface AiTutorContextChunk {
  id: string;
  title: string;
  sourceType: 'lesson' | 'material';
  text: string;
}

export interface AiTutorInput {
  pseudonymId: string;
  role?: 'siswa' | 'guru';
  classId?: string;
  hskLevel: string;
  message: string;
  mode?: 'chat' | 'quiz_me';
  turns: AiTutorTurn[]; // max 6 turns
  contextChunks: AiTutorContextChunk[]; // max 6 chunks x 800 chars
}

export interface AiTutorMiniQuizItem {
  question: string;
  hanzi: string;
  pinyin: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

export interface AiTutorOutput {
  answer: string;
  socraticHint: string;
  citations: string[];
  grounded: boolean;
  isOffTopic: boolean;
  topicTag: string;
  miniQuiz?: AiTutorMiniQuizItem[];
  fallbackUsed?: boolean;
}

export interface AiVisionExampleSentence {
  hanzi: string;
  pinyin: string;
  meaningId: string;
}

export interface AiVisionInput {
  pseudonymId: string;
  classId?: string;
  hskLevel: string;
  imageBase64: string;
  mimeType: string;
  hintLabel?: string;
}

export interface AiVisionOutput {
  refused: boolean;
  refusalReason?: string;
  objectId?: string;
  hanzi: string;
  pinyin: string;
  meaningId: string;
  partOfSpeech?: string;
  measureWord?: string;
  exampleSentence?: AiVisionExampleSentence;
  confidence: number;
  categoryTag?: string;
  fallbackUsed?: boolean;
}
