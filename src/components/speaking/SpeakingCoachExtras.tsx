import React from 'react';
import { Badge, Button, Card, Input, Select, Sheet } from '../ui';
import type { SpeakingPracticeRecord } from '../../store/wave2Types';
import type { AiSpeechOutput } from '../../services/ai';

export function buildSpeakingRecordPayload(params: {
  studentId: string;
  pseudonymId: string;
  classId?: string;
  targetText: string;
  targetPinyin: string;
  speech: AiSpeechOutput;
  audioMediaKey?: string;
  audioExpiresAtMs?: number;
  requestedTeacherReview: boolean;
}): Omit<SpeakingPracticeRecord, 'id' | 'createdAt'> {
  return {
    studentId: params.studentId,
    pseudonymId: params.pseudonymId,
    classId: params.classId,
    targetText: params.targetText,
    targetPinyin: params.targetPinyin,
    transcript: params.speech.transcriptHanzi || params.speech.transcript,
    transcriptPinyin: params.speech.transcriptPinyin || params.speech.pinyinGuess,
    wordMatches: params.speech.wordMatches,
    rangeScore: params.speech.estimatedScore || params.speech.rangeScore,
    confidence: params.speech.overallConfidence ?? params.speech.confidence,
    toneFlags: params.speech.toneFlags || params.speech.toneNotes,
    fluencyNote: params.speech.fluencyNote,
    tips: params.speech.tips,
    suggestion: params.speech.suggestion,
    audioMediaKey: params.audioMediaKey,
    audioExpiresAtMs: params.audioExpiresAtMs,
    requestedTeacherReview: params.requestedTeacherReview,
    sharedWithTeacher: params.requestedTeacherReview,
  };
}

export function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = String(reader.result || '');
      const comma = result.indexOf(',');
      resolve(comma >= 0 ? result.slice(comma + 1) : result);
    };
    reader.onerror = () => reject(new Error('Gagal membaca rekaman audio.'));
    reader.readAsDataURL(blob);
  });
}

export const SpeakingTargetPickerFields: React.FC<{
  targetText: string;
  setTargetText: (v: string) => void;
  targetPinyin: string;
  setTargetPinyin: (v: string) => void;
  lessonPrompts: Array<{ id: string; label: string; text: string; pinyin: string }>;
}> = ({ targetText, setTargetText, targetPinyin, setTargetPinyin, lessonPrompts }) => (
  <>
    {lessonPrompts.length > 0 && (
      <div className="space-y-1">
        <label className="text-xs font-medium text-ink block" htmlFor="speaking-lesson-picker">
          Pilih dari Pelajaran Kelas
        </label>
        <Select
          id="speaking-lesson-picker"
          value=""
          onChange={(e) => {
            const picked = lessonPrompts.find((lp) => lp.id === e.target.value);
            if (picked) {
              setTargetText(picked.text);
              setTargetPinyin(picked.pinyin);
            }
          }}
        >
          <option value="">Ambil kata/kalimat dari pelajaran...</option>
          {lessonPrompts.map((lp) => (
            <option key={lp.id} value={lp.id}>
              {lp.label}
            </option>
          ))}
        </Select>
      </div>
    )}

    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
      <div className="space-y-1">
        <label className="text-xs font-medium text-ink" htmlFor="speaking-target-text">
          Kalimat / Kata Mandarin
        </label>
        <Input
          id="speaking-target-text"
          value={targetText}
          onChange={(e) => setTargetText(e.target.value)}
          placeholder="Tulis kalimat Mandarin yang ingin dilatih..."
          className="font-chinese text-base"
        />
      </div>
      <div className="space-y-1">
        <label className="text-xs font-medium text-ink" htmlFor="speaking-target-pinyin">
          Pinyin Acuan (opsional)
        </label>
        <Input
          id="speaking-target-pinyin"
          value={targetPinyin}
          onChange={(e) => setTargetPinyin(e.target.value)}
          placeholder="Tulis pinyin jika ada..."
        />
      </div>
    </div>
  </>
);

export const SpeakingPermissionSheet: React.FC<{
  isOpen: boolean;
  onClose: () => void;
  onUseTextMode: () => void;
  onAllowAndRecord: () => void;
}> = ({ isOpen, onClose, onUseTextMode, onAllowAndRecord }) => (
  <Sheet isOpen={isOpen} onClose={onClose} title="Izin Mikrofon Speaking Coach">
    <div className="space-y-4 text-xs text-ink-muted">
      <p className="text-sm text-ink leading-relaxed">
        Mikrofon hanya dipakai selama maksimal 20 detik saat Anda menekan Rekam untuk mengecek nada Mandarin.
      </p>
      <ul className="list-disc pl-5 space-y-1">
        <li>Anda dapat memutar ulang rekaman sebelum dikirim ke AI.</li>
        <li>Rekaman suara tidak disimpan di server secara bawaan.</li>
        <li>Jika mikrofon ditolak, Anda tetap bisa memakai panduan teks.</li>
      </ul>
      <div className="flex flex-wrap justify-end gap-2 pt-2">
        <Button variant="secondary" onClick={onUseTextMode}>
          Gunakan Mode Teks
        </Button>
        <Button icon="mic" onClick={onAllowAndRecord}>
          Izinkan &amp; Mulai Rekam
        </Button>
      </div>
    </div>
  </Sheet>
);

export const SpeakingHistoryCard: React.FC<{
  records: SpeakingPracticeRecord[];
}> = ({ records }) => {
  if (records.length === 0) return null;
  return (
    <Card padding="md" className="space-y-3">
      <h3 className="text-sm font-semibold text-ink">Riwayat Latihan &amp; Catatan Laoshi</h3>
      <div className="space-y-2">
        {records.map((rec) => (
          <div key={rec.id} className="p-3 rounded-xl bg-canvas border border-line space-y-1.5 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-chinese font-semibold text-sm text-ink">{rec.targetText}</span>
              <div className="flex items-center gap-1.5">
                {rec.requestedTeacherReview && !rec.teacherComment && (
                  <Badge tone="warning">Menunggu Laoshi</Badge>
                )}
                <Badge tone="neutral">
                  Perkiraan {rec.rangeScore.low}–{rec.rangeScore.high}
                </Badge>
              </div>
            </div>
            <p className="text-ink-muted">{rec.targetPinyin}</p>
            {rec.teacherComment && (
              <div className="p-2.5 rounded-lg bg-primary-soft border border-primary-border text-ink">
                <span className="font-semibold text-primary">Catatan Laoshi:</span> {rec.teacherComment}
              </div>
            )}
          </div>
        ))}
      </div>
    </Card>
  );
};
