import React from 'react';
import type { QuizQuestion } from '../../types';
import {
  FlashcardType,
  formatStudentAnswerLabel,
  getQuestionCorrectLabel,
  QuizAnswerValue,
  QuizEntity,
} from '../../store/db';
import { SaveFlashcardModal } from './SaveFlashcardModal';

interface QuizReviewSaveModalProps {
  saveType: FlashcardType | null;
  studentId?: string;
  quiz: QuizEntity;
  currentQ?: QuizQuestion;
  activeQuestionIdx: number;
  hasAnswered: boolean;
  currentUserAnswer: QuizAnswerValue | undefined;
  onClose: () => void;
}

export const QuizReviewSaveModal: React.FC<QuizReviewSaveModalProps> = ({
  saveType,
  studentId,
  quiz,
  currentQ,
  activeQuestionIdx,
  hasAnswered,
  currentUserAnswer,
  onClose,
}) => {
  const correctIndex = Number(currentQ?.correctIndex ?? 0);
  const correctOpt = currentQ?.options?.[correctIndex];

  return (
    <SaveFlashcardModal
      isOpen={Boolean(saveType)}
      studentId={studentId}
      sourceQuizId={quiz.id}
      initialType={saveType || 'kosakata'}
      initialHanzi={
        saveType === 'soal'
          ? currentQ?.sentenceChinese || currentQ?.stemHanzi || ''
          : correctOpt?.text || (currentQ?.arrangedWords && currentQ.arrangedWords.join('')) || currentQ?.stemHanzi || ''
      }
      initialPinyin={
        correctOpt?.pinyin || (currentQ?.acceptedPinyin && currentQ.acceptedPinyin[0]) || currentQ?.sentencePinyin || ''
      }
      initialMeaning={
        saveType === 'soal'
          ? currentQ
            ? getQuestionCorrectLabel(currentQ)
            : ''
          : currentQ?.translation || ''
      }
      initialExample={currentQ?.explanation || currentQ?.fullSentenceSpeech || currentQ?.sentenceChinese || ''}
      initialSoal={
        saveType === 'soal' && currentQ
          ? {
              questionPrompt: `Soal #${activeQuestionIdx + 1} · ${quiz.title}`,
              hanzi: currentQ.sentenceChinese || currentQ.stemHanzi || '',
              pinyin: currentQ.sentencePinyin || '',
              options: currentQ.options || [],
              correctAnswer: getQuestionCorrectLabel(currentQ),
              userAnswer: hasAnswered ? formatStudentAnswerLabel(currentQ, currentUserAnswer) : undefined,
              explanation: currentQ.explanation || '',
              quizTitle: quiz.title,
            }
          : undefined
      }
      onClose={onClose}
    />
  );
};
