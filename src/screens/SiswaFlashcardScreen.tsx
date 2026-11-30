import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import {
  dbActions,
  FlashcardEntity,
  FlashcardType,
  getFlashcardCountsByType,
  getFlashcardType,
  Sm2Rating,
  useDb,
} from '../store/db';
import { getStudentClassesEnabledForFeature } from '../store/aiConsentStore';
import { SaveFlashcardModal } from '../components/quiz/SaveFlashcardModal';
import { FlashcardReviewSession } from '../components/flashcard/FlashcardReviewSession';
import { FlashcardBrowseList } from '../components/flashcard/FlashcardBrowseList';
import { todayStr } from '../lib/date';
import { Button, PageHeader, SegmentedControl, Stat } from '../components/ui';

export const SiswaFlashcardScreen: React.FC = () => {
  const { user } = useAuth();
  const { db } = useDb();
  const navigate = useNavigate();

  const currentStudent = useMemo(() => {
    if (!user) return db.students[0] || null;
    return (
      db.students.find(
        (s) => s.id === user.studentId || s.email.toLowerCase() === user.email.toLowerCase()
      ) || db.students[0] || null
    );
  }, [db.students, user]);

  const [activeType, setActiveType] = useState<FlashcardType>('kosakata');
  const [mode, setMode] = useState<'due' | 'all'>('due');
  const [showModal, setShowModal] = useState(false);
  const [editingCard, setEditingCard] = useState<FlashcardEntity | null>(null);

  const today = todayStr();
  const counts = useMemo(() => {
    if (!currentStudent) return null;
    return getFlashcardCountsByType(db.flashcards || [], currentStudent.id, today);
  }, [db.flashcards, currentStudent, today]);

  const typeCards = useMemo(() => {
    if (!currentStudent) return [];
    return (db.flashcards || []).filter(
      (c) => c.studentId === currentStudent.id && getFlashcardType(c) === activeType
    );
  }, [db.flashcards, currentStudent, activeType]);

  const dueCards = useMemo(() => typeCards.filter((c) => c.dueDate <= today), [typeCards, today]);
  const activeDeck = mode === 'due' ? dueCards : typeCards;
  const activeStats = counts?.[activeType] || { due: 0, total: 0, mastered: 0 };
  const hasSpeakingCoach = currentStudent
    ? getStudentClassesEnabledForFeature(currentStudent.id, 'speakingCoach').length > 0
    : false;

  const handleRate = (cardId: string, rating: Sm2Rating) => {
    dbActions.reviewFlashcard(cardId, rating);
  };

  if (!currentStudent || !counts) return null;

  return (
    <div className="space-y-5 max-w-5xl mx-auto pb-10">
      <PageHeader
        title="Flashcard Mandarin (3 Tipe Dek)"
        subtitle="Latihan pengulangan berjarak (SM-2) terpisah untuk Kosakata, Kalimat, dan Soal HSK."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {activeType === 'kosakata' && (
              <Button
                variant="secondary"
                icon="photo_camera"
                onClick={() => navigate('/siswa/fotokata')}
              >
                Foto Kata
              </Button>
            )}
            <Button
              icon="add"
              onClick={() => {
                setEditingCard(null);
                setShowModal(true);
              }}
            >
              Tambah Kartu
            </Button>
          </div>
        }
      />

      <SegmentedControl
        value={activeType}
        onChange={(next) => {
          setActiveType(next);
          setMode('due');
        }}
        items={[
          { id: 'kosakata', label: 'Kosakata', count: counts.kosakata.due },
          { id: 'kalimat', label: 'Kalimat', count: counts.kalimat.due },
          { id: 'soal', label: 'Soal', count: counts.soal.due },
        ]}
      />

      <div className="grid grid-cols-3 gap-3">
        <Stat label="Jatuh Tempo" value={activeStats.due} accent="primary" />
        <Stat label="Total Kartu" value={activeStats.total} />
        <Stat label="Dikuasai" value={activeStats.mastered} accent="success" />
      </div>

      <SegmentedControl
        value={mode}
        onChange={(next) => setMode(next)}
        items={[
          { id: 'due', label: 'Hari Ini', count: dueCards.length },
          { id: 'all', label: 'Semua', count: typeCards.length },
        ]}
      />

      <FlashcardReviewSession
        key={`${activeType}-${mode}`}
        cards={activeDeck}
        allTypeCards={typeCards}
        activeType={activeType}
        hasSpeakingCoach={hasSpeakingCoach}
        onRate={handleRate}
        onAddNew={() => {
          setEditingCard(null);
          setShowModal(true);
        }}
      />

      <FlashcardBrowseList
        cards={typeCards}
        activeType={activeType}
        onEdit={(card) => {
          setEditingCard(card);
          setShowModal(true);
        }}
      />

      <SaveFlashcardModal
        isOpen={showModal}
        studentId={currentStudent.id}
        initialType={activeType}
        editingCard={editingCard}
        onClose={() => {
          setShowModal(false);
          setEditingCard(null);
        }}
      />
    </div>
  );
};
