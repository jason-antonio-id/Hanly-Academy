import React, { useEffect, useState } from 'react';
import { QuestionKind, QuizAudioAttachment } from '../../types';
import { RichTextEditor } from '../RichTextEditor';
import { Badge, Button, FormField, Input, Select } from '../ui';
import { ListeningAudioPlayer } from './ListeningAudioPlayer';
import { speakChineseText, stopChineseAudio } from '../../utils/chineseAudio';
import { showToast } from '../../utils/toast';

export const QUESTION_KIND_OPTIONS: { value: QuestionKind; label: string }[] = [
  { value: 'multiple_choice', label: 'Pilihan Ganda' },
  { value: 'arrange_words', label: 'Susun Kalimat' },
  { value: 'pinyin_type', label: 'Ketik Pinyin' },
  { value: 'listening', label: 'Menyimak (Listening)' },
];

interface QuizQuestionEditorCardProps {
  activeQuestionIdx: number;
  qKind: QuestionKind;
  qSection: 'Mendengar' | 'Membaca' | 'Menulis';
  qType: string;
  stemChinese: string;
  stemPinyin: string;
  translation: string;
  ttsText: string;
  points: number;
  explanation: string;
  options: { text: string; pinyin: string; meaning?: string }[];
  correctIndex: number;
  arrangedWordsText: string;
  acceptedPinyinText: string;
  parsedWords: string[];
  audioAttachment?: QuizAudioAttachment;
  replayLimit: number;
  onChangeKind: (kind: QuestionKind) => void;
  onChangeSection: (section: 'Mendengar' | 'Membaca' | 'Menulis') => void;
  onChangeType: (val: string) => void;
  onChangeStemChinese: (val: string) => void;
  onChangeStemPinyin: (val: string) => void;
  onChangeTranslation: (val: string) => void;
  onChangeTtsText: (val: string) => void;
  onChangePoints: (val: number) => void;
  onChangeExplanation: (val: string) => void;
  onChangeOptions: (opts: { text: string; pinyin: string; meaning?: string }[]) => void;
  onChangeCorrectIndex: (idx: number) => void;
  onChangeArrangedWordsText: (val: string) => void;
  onChangeAcceptedPinyinText: (val: string) => void;
  onAudioUpload: (file: File) => void;
  onClearAudio: () => void;
  onChangeReplayLimit: (val: number) => void;
  onDeleteQuestion: () => void;
  onApplyChanges: () => void;
}

export const QuizQuestionEditorCard: React.FC<QuizQuestionEditorCardProps> = ({
  activeQuestionIdx,
  qKind,
  qSection,
  qType,
  stemChinese,
  stemPinyin,
  translation,
  ttsText,
  points,
  explanation,
  options,
  correctIndex,
  arrangedWordsText,
  acceptedPinyinText,
  parsedWords,
  audioAttachment,
  replayLimit,
  onChangeKind,
  onChangeSection,
  onChangeType,
  onChangeStemChinese,
  onChangeStemPinyin,
  onChangeTranslation,
  onChangeTtsText,
  onChangePoints,
  onChangeExplanation,
  onChangeOptions,
  onChangeCorrectIndex,
  onChangeArrangedWordsText,
  onChangeAcceptedPinyinText,
  onAudioUpload,
  onClearAudio,
  onChangeReplayLimit,
  onDeleteQuestion,
  onApplyChanges,
}) => {
  const [isTestingVoice, setIsTestingVoice] = useState(false);

  useEffect(() => {
    stopChineseAudio();
    setIsTestingVoice(false);
  }, [activeQuestionIdx]);

  const handleTestVoice = () => {
    if (isTestingVoice) {
      stopChineseAudio();
      setIsTestingVoice(false);
      return;
    }
    const textToSpeak = (ttsText || stemChinese || '').trim();
    if (!textToSpeak) {
      showToast('Isi kalimat Mandarin terlebih dahulu untuk mengetes suara.');
      return;
    }
    void speakChineseText(textToSpeak, {
      rate: 0.9,
      onStart: () => setIsTestingVoice(true),
      onEnd: () => setIsTestingVoice(false),
      onError: () => setIsTestingVoice(false),
    });
  };

  return (
    <div className="p-4 sm:p-5 rounded-xl bg-canvas border border-line space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-3">
        <div className="flex items-center gap-2">
          <span className="font-semibold text-xs text-primary">
            Soal Nomor {activeQuestionIdx + 1}
          </span>
          <Badge tone="neutral">
            {QUESTION_KIND_OPTIONS.find((k) => k.value === qKind)?.label}
          </Badge>
        </div>
        <div className="flex items-center gap-2">
          <Button
            size="sm"
            variant={isTestingVoice ? 'primary' : 'soft'}
            icon={isTestingVoice ? 'stop' : 'volume_up'}
            onClick={handleTestVoice}
          >
            {isTestingVoice ? 'Berhenti' : 'Tes Suara'}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            icon="delete"
            className="text-danger hover:bg-danger-soft"
            onClick={onDeleteQuestion}
          >
            Hapus Soal
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <FormField label="Tipe Soal">
          <Select
            value={qKind}
            onChange={(e) => {
              const next = e.target.value as QuestionKind;
              onChangeKind(next);
              if (next === 'listening') onChangeSection('Mendengar');
            }}
          >
            {QUESTION_KIND_OPTIONS.map((k) => (
              <option key={k.value} value={k.value}>
                {k.label}
              </option>
            ))}
          </Select>
        </FormField>

        <FormField label="Bagian HSK">
          <Select
            value={qSection}
            onChange={(e) => onChangeSection(e.target.value as 'Mendengar' | 'Membaca' | 'Menulis')}
          >
            <option value="Mendengar">Mendengar (听力)</option>
            <option value="Membaca">Membaca (阅读)</option>
            <option value="Menulis">Menulis (书写)</option>
          </Select>
        </FormField>

        <FormField label="Topik Materi">
          <Input
            type="text"
            value={qType}
            onChange={(e) => onChangeType(e.target.value)}
            placeholder="Tata Bahasa · 把字句"
          />
        </FormField>

        <FormField label="Bobot Poin">
          <Input
            type="number"
            value={points}
            onChange={(e) => onChangePoints(Number(e.target.value))}
            min={1}
            max={50}
          />
        </FormField>
      </div>

      <FormField
        label={
          qKind === 'arrange_words'
            ? 'Instruksi / Kalimat Konteks (Mandarin)'
            : qKind === 'pinyin_type'
            ? 'Karakter Hanzi yang Diminta Pinyin-nya'
            : 'Kalimat Mandarin Baku (Gunakan ____ untuk bagian rumpang)'
        }
        required
      >
        <Input
          type="text"
          value={stemChinese}
          onChange={(e) => onChangeStemChinese(e.target.value)}
          placeholder={
            qKind === 'arrange_words'
              ? 'Susun kata berikut menjadi kalimat yang benar'
              : qKind === 'pinyin_type'
              ? '图书馆'
              : '他每天早上六点 ____。'
          }
          className="font-chinese text-base"
          required
        />
      </FormField>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {qKind !== 'pinyin_type' && (
          <FormField label="Pinyin Kalimat (opsional)">
            <Input
              type="text"
              value={stemPinyin}
              onChange={(e) => onChangeStemPinyin(e.target.value)}
              placeholder="Tā měitiān zǎoshang liù diǎn ____."
            />
          </FormField>
        )}

        <FormField
          label="Terjemahan Bahasa Indonesia"
          className={qKind === 'pinyin_type' ? 'sm:col-span-2' : ''}
        >
          <Input
            type="text"
            value={translation}
            onChange={(e) => onChangeTranslation(e.target.value)}
            placeholder="Dia setiap pagi bangun jam enam."
          />
        </FormField>
      </div>

      {qKind === 'arrange_words' && (
        <div className="p-4 rounded-xl bg-surface border border-line space-y-3">
          <FormField
            label="Urutan Kata Benar (pisahkan tiap potongan dengan tanda koma)"
            hint="Sistem akan mengacak urutan potongan kata ini secara otomatis saat ujian."
            required
          >
            <Input
              type="text"
              value={arrangedWordsText}
              onChange={(e) => onChangeArrangedWordsText(e.target.value)}
              placeholder="我, 每天, 早上, 学习, 汉语"
              className="font-chinese"
            />
          </FormField>

          {parsedWords.length > 0 && (
            <div className="flex flex-wrap gap-1.5 items-center">
              <span className="text-xs text-ink-muted mr-1">Pratinjau urutan benar:</span>
              {parsedWords.map((w, i) => (
                <Badge key={i} tone="primary">
                  {i + 1}. {w}
                </Badge>
              ))}
            </div>
          )}
        </div>
      )}

      {qKind === 'pinyin_type' && (
        <div className="p-4 rounded-xl bg-surface border border-line space-y-2">
          <FormField
            label="Kunci Jawaban Pinyin yang Diterima (pisahkan koma jika lebih dari satu)"
            hint="Sistem otomatis menerima variasi tanda nada (nǐ hǎo), angka nada (ni3 hao3), maupun tanpa nada (ni hao)."
            required
          >
            <Input
              type="text"
              value={acceptedPinyinText}
              onChange={(e) => onChangeAcceptedPinyinText(e.target.value)}
              placeholder="túshūguǎn, tu2 shu1 guan3"
            />
          </FormField>
        </div>
      )}

      {qKind === 'listening' && (
        <div className="p-4 rounded-xl bg-surface border border-line space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <FormField label="Teks Pelafalan TTS (Cadangan jika tidak unggah audio)">
              <Input
                type="text"
                value={ttsText}
                onChange={(e) => onChangeTtsText(e.target.value)}
                placeholder="他每天早上六点起床。"
                className="font-chinese"
              />
            </FormField>

            <FormField label="Batas Putar Ulang Siswa">
              <Select
                value={String(replayLimit)}
                onChange={(e) => onChangeReplayLimit(Number(e.target.value))}
              >
                <option value="0">Tanpa Batas</option>
                <option value="1">Maksimal 1x Putar</option>
                <option value="2">Maksimal 2x Putar</option>
                <option value="3">Maksimal 3x Putar</option>
              </Select>
            </FormField>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <div className="text-xs text-ink-muted">
              {audioAttachment ? (
                <span className="font-medium text-primary flex items-center gap-1.5">
                  <span className="material-symbols-outlined text-[18px]">audio_file</span>
                  {audioAttachment.name}
                </span>
              ) : (
                <span>Opsional: Unggah berkas audio MP3/WAV/M4A</span>
              )}
            </div>
            <div className="flex items-center gap-2">
              {audioAttachment && (
                <Button
                  size="sm"
                  variant="ghost"
                  className="text-danger"
                  onClick={onClearAudio}
                >
                  Hapus Audio
                </Button>
              )}
              <label className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[44px] rounded-lg bg-primary-soft border border-primary-border text-primary text-xs font-medium cursor-pointer hover:bg-primary hover:text-surface transition-colors">
                <span className="material-symbols-outlined text-[16px]">upload</span>
                <span>Pilih Berkas Audio</span>
                <input
                  type="file"
                  accept="audio/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) onAudioUpload(f);
                    e.target.value = '';
                  }}
                />
              </label>
            </div>
          </div>

          <ListeningAudioPlayer
            questionKey={`editor-${activeQuestionIdx}`}
            audioAttachment={audioAttachment}
            ttsText={ttsText || stemChinese}
            title={audioAttachment?.name || 'Pratinjau Audio Soal'}
          />
        </div>
      )}

      {(qKind === 'multiple_choice' || qKind === 'listening') && (
        <div className="space-y-3 pt-1">
          <label className="block text-xs font-semibold text-ink">
            Pilihan Jawaban &amp; Kunci Benar
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            {options.map((opt, optIdx) => (
              <div
                key={optIdx}
                className={`p-3 rounded-xl border transition-colors ${
                  correctIndex === optIdx ? 'bg-primary-soft border-primary-border' : 'bg-surface border-line'
                }`}
              >
                <div className="flex items-center justify-between mb-2">
                  <span className="font-semibold text-xs text-ink">
                    Pilihan {String.fromCharCode(65 + optIdx)}
                  </span>
                  <label className="flex items-center gap-1.5 cursor-pointer min-h-[36px]">
                    <input
                      type="radio"
                      name="correctIndex"
                      checked={correctIndex === optIdx}
                      onChange={() => onChangeCorrectIndex(optIdx)}
                      className="accent-primary"
                    />
                    <span className="text-xs font-medium text-primary">Kunci Benar</span>
                  </label>
                </div>
                <Input
                  type="text"
                  value={opt.text}
                  onChange={(e) => {
                    const updated = [...options];
                    updated[optIdx] = { ...updated[optIdx], text: e.target.value };
                    onChangeOptions(updated);
                  }}
                  placeholder="Hanzi (misal: 起床)"
                  className="font-chinese mb-1.5"
                />
                <Input
                  type="text"
                  value={opt.pinyin}
                  onChange={(e) => {
                    const updated = [...options];
                    updated[optIdx] = { ...updated[optIdx], pinyin: e.target.value };
                    onChangeOptions(updated);
                  }}
                  placeholder="Pinyin (qǐchuáng)"
                />
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="space-y-1.5 pt-2">
        <label className="block text-xs font-semibold text-ink-muted">
          Pembahasan Mendalam Laoshi (Tampil saat peninjauan hasil)
        </label>
        <RichTextEditor
          value={explanation}
          onChange={onChangeExplanation}
          placeholder="Jelaskan alasan gramatikal dan kaidah pemilihan kata yang tepat..."
          minHeight="110px"
        />
      </div>

      <div className="flex justify-end pt-2">
        <Button onClick={onApplyChanges}>
          Simpan Perubahan Soal {activeQuestionIdx + 1}
        </Button>
      </div>
    </div>
  );
};
