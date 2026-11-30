import React, { useEffect, useState } from 'react';
import { dbActions, FlashcardEntity, FlashcardType, getFlashcardType } from '../../store/db';
import { showToast } from '../../utils/toast';
import { Button, FormField, Input, SegmentedControl, Sheet, Textarea } from '../ui';

interface SaveFlashcardModalProps {
  isOpen: boolean;
  studentId?: string;
  sourceQuizId?: string;
  initialType?: FlashcardType;
  initialHanzi?: string;
  initialPinyin?: string;
  initialMeaning?: string;
  initialExample?: string;
  initialSourceLabel?: string;
  initialSoal?: FlashcardEntity['soal'];
  editingCard?: FlashcardEntity | null;
  onClose: () => void;
}

export const SaveFlashcardModal: React.FC<SaveFlashcardModalProps> = ({
  isOpen,
  studentId,
  sourceQuizId,
  initialType = 'kosakata',
  initialHanzi = '',
  initialPinyin = '',
  initialMeaning = '',
  initialExample = '',
  initialSourceLabel,
  initialSoal,
  editingCard = null,
  onClose,
}) => {
  const [cardType, setCardType] = useState<FlashcardType>(initialType);
  const [hanzi, setHanzi] = useState(initialHanzi);
  const [pinyin, setPinyin] = useState(initialPinyin);
  const [meaning, setMeaning] = useState(initialMeaning);
  const [example, setExample] = useState(initialExample);
  const [questionPrompt, setQuestionPrompt] = useState('');
  const [correctAnswer, setCorrectAnswer] = useState('');
  const [explanation, setExplanation] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    if (editingCard) {
      const t = getFlashcardType(editingCard);
      setCardType(t);
      setHanzi(editingCard.kalimat?.hanzi || editingCard.soal?.hanzi || editingCard.hanzi);
      setPinyin(editingCard.kalimat?.pinyin || editingCard.soal?.pinyin || editingCard.pinyin);
      setMeaning(editingCard.kalimat?.meaningId || editingCard.meaningId || editingCard.meaning);
      setExample(editingCard.kalimat?.grammarNote || editingCard.example || '');
      setQuestionPrompt(editingCard.soal?.questionPrompt || '');
      setCorrectAnswer(editingCard.soal?.correctAnswer || editingCard.meaning || '');
      setExplanation(editingCard.soal?.explanation || editingCard.example || '');
    } else {
      setCardType(initialType);
      setHanzi(initialHanzi);
      setPinyin(initialPinyin);
      setMeaning(initialMeaning);
      setExample(initialExample);
      setQuestionPrompt(initialSoal?.questionPrompt || '');
      setCorrectAnswer(initialSoal?.correctAnswer || initialMeaning || '');
      setExplanation(initialSoal?.explanation || initialExample || '');
    }
  }, [
    isOpen,
    editingCard,
    initialType,
    initialHanzi,
    initialPinyin,
    initialMeaning,
    initialExample,
    initialSoal,
  ]);

  if (!studentId) return null;

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (cardType === 'soal') {
      if (!hanzi.trim() && !questionPrompt.trim()) {
        showToast('Isi pertanyaan atau kalimat soal terlebih dahulu.');
        return;
      }
      if (!correctAnswer.trim()) {
        showToast('Isi kunci jawaban soal terlebih dahulu.');
        return;
      }
    } else if (!hanzi.trim() || !meaning.trim()) {
      showToast('Isi karakter Hanzi dan arti terlebih dahulu.');
      return;
    }

    const effectiveHanzi = (hanzi || questionPrompt).trim();
    const effectiveMeaning = (cardType === 'soal' ? correctAnswer : meaning).trim();
    const effectiveExample = (cardType === 'soal' ? explanation : example).trim();

    const kalimatPayload =
      cardType === 'kalimat'
        ? {
            hanzi: effectiveHanzi,
            pinyin: (pinyin || effectiveHanzi).trim(),
            meaningId: effectiveMeaning,
            grammarNote: effectiveExample || undefined,
          }
        : undefined;

    const soalPayload =
      cardType === 'soal'
        ? {
            questionPrompt: questionPrompt.trim() || 'Tentukan jawaban yang paling tepat:',
            hanzi: hanzi.trim() || undefined,
            pinyin: pinyin.trim() || undefined,
            options: initialSoal?.options || editingCard?.soal?.options,
            correctAnswer: correctAnswer.trim(),
            userAnswer: initialSoal?.userAnswer || editingCard?.soal?.userAnswer,
            explanation: explanation.trim() || '-',
            quizTitle: initialSoal?.quizTitle || editingCard?.soal?.quizTitle,
          }
        : undefined;

    if (editingCard) {
      dbActions.updateFlashcard(editingCard.id, {
        type: cardType,
        hanzi: effectiveHanzi,
        pinyin: (pinyin || effectiveHanzi).trim(),
        meaning: effectiveMeaning,
        meaningId: effectiveMeaning,
        example: effectiveExample,
        kalimat: kalimatPayload,
        soal: soalPayload,
      });
      showToast('Kartu Flashcard diperbarui.');
      onClose();
      return;
    }

    dbActions.addFlashcard({
      studentId,
      type: cardType,
      hanzi: effectiveHanzi,
      pinyin: (pinyin || effectiveHanzi).trim(),
      meaning: effectiveMeaning,
      meaningId: effectiveMeaning,
      example: effectiveExample,
      sourceQuizId,
      sourceLabel: initialSourceLabel,
      kalimat: kalimatPayload,
      soal: soalPayload,
    });
    showToast(`Disimpan ke dek ${cardType === 'kosakata' ? 'Kosakata' : cardType === 'kalimat' ? 'Kalimat' : 'Soal'}!`);
    onClose();
  };

  return (
    <Sheet
      isOpen={isOpen}
      onClose={onClose}
      title={editingCard ? 'Edit Kartu Flashcard' : 'Simpan ke Flashcard'}
      maxWidth="max-w-md"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Batal
          </Button>
          <Button type="submit" form="save-flashcard-form">
            {editingCard ? 'Simpan Perubahan' : 'Simpan'}
          </Button>
        </>
      }
    >
      <form id="save-flashcard-form" onSubmit={handleSave} className="space-y-3">
        <div className="space-y-1">
          <span className="text-xs font-medium text-ink">Jenis Dek Flashcard</span>
          <SegmentedControl
            value={cardType}
            onChange={(next) => setCardType(next)}
            items={[
              { id: 'kosakata', label: 'Kosakata' },
              { id: 'kalimat', label: 'Kalimat' },
              { id: 'soal', label: 'Soal' },
            ]}
          />
        </div>

        {cardType === 'soal' ? (
          <>
            <FormField label="Pertanyaan / Instruksi Soal" required>
              <Input
                value={questionPrompt}
                onChange={(e) => setQuestionPrompt(e.target.value)}
                placeholder="Pilih kata penghubung yang tepat..."
                required
              />
            </FormField>
            <FormField label="Kalimat / Konteks Hanzi">
              <Input
                value={hanzi}
                onChange={(e) => setHanzi(e.target.value)}
                placeholder="尽管工作很忙，他___坚持锻炼。"
                className="font-chinese"
              />
            </FormField>
            <FormField label="Pinyin (opsional)">
              <Input value={pinyin} onChange={(e) => setPinyin(e.target.value)} placeholder="jǐnguǎn..." />
            </FormField>
            <FormField label="Kunci Jawaban" required>
              <Input
                value={correctAnswer}
                onChange={(e) => setCorrectAnswer(e.target.value)}
                placeholder="还是 (háishi)"
                required
              />
            </FormField>
            <FormField label="Pembahasan Ringkas">
              <Textarea
                rows={2}
                value={explanation}
                onChange={(e) => setExplanation(e.target.value)}
                placeholder="Penjelasan kenapa jawaban ini benar..."
              />
            </FormField>
          </>
        ) : (
          <>
            <FormField label={cardType === 'kalimat' ? 'Kalimat Mandarin (Hanzi)' : 'Kata / Frasa Hanzi'} required>
              <Input
                value={hanzi}
                onChange={(e) => setHanzi(e.target.value)}
                placeholder={cardType === 'kalimat' ? '我把作业做完了。' : 'Contoh: 坚持不懈'}
                className="font-chinese"
                required
              />
            </FormField>

            <FormField label="Pinyin">
              <Input
                value={pinyin}
                onChange={(e) => setPinyin(e.target.value)}
                placeholder={cardType === 'kalimat' ? 'Wǒ bǎ zuòyè zuò wán le.' : 'jiānchíbùxiè'}
              />
            </FormField>

            <FormField label="Arti Bahasa Indonesia" required>
              <Input
                value={meaning}
                onChange={(e) => setMeaning(e.target.value)}
                placeholder={cardType === 'kalimat' ? 'Saya sudah menyelesaikan PR.' : 'Pantang menyerah / gigih'}
                required
              />
            </FormField>

            <FormField label={cardType === 'kalimat' ? 'Catatan Pola / Tata Bahasa' : 'Contoh Kalimat'}>
              <Textarea
                rows={2}
                value={example}
                onChange={(e) => setExample(e.target.value)}
                placeholder={
                  cardType === 'kalimat'
                    ? 'Rumus pola kalimat atau konteks pemakaian...'
                    : 'Contoh kalimat penggunaan...'
                }
              />
            </FormField>
          </>
        )}
      </form>
    </Sheet>
  );
};
