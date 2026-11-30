import React from 'react';
import { Badge, Button, Sheet } from '../ui';
import { QuestionBankItem } from '../../store/types';
import { QuizQuestion } from '../../types';

interface QuizBankPickerSheetProps {
  isOpen: boolean;
  onClose: () => void;
  approvedBankQuestions: QuestionBankItem[];
  onPickQuestion: (question: QuestionBankItem) => void;
}

export const QuizBankPickerSheet: React.FC<QuizBankPickerSheetProps> = ({
  isOpen,
  onClose,
  approvedBankQuestions,
  onPickQuestion,
}) => (
  <Sheet
    isOpen={isOpen}
    onClose={onClose}
    title="Pilih Soal dari Bank Soal Guru"
    subtitle="Hanya menampilkan soal yang sudah disetujui guru"
    maxWidth="max-w-xl"
  >
    {approvedBankQuestions.length === 0 ? (
      <p className="text-sm text-ink-muted py-4 text-center">
        Belum ada soal berstatus Disetujui di Bank Soal. Buat dan setujui soal dari menu Asisten AI.
      </p>
    ) : (
      <div className="space-y-2.5">
        {approvedBankQuestions.map((bq) => (
          <div
            key={bq.id}
            className="p-3 rounded-xl bg-canvas border border-line flex items-start justify-between gap-3"
          >
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <Badge tone="success">Disetujui</Badge>
                <Badge tone="neutral">{bq.hskLevel}</Badge>
                <Badge tone="neutral">{bq.section}</Badge>
              </div>
              <p className="font-chinese text-sm text-ink">{bq.sentenceChinese}</p>
              <p className="text-xs text-ink-muted">{bq.translation}</p>
            </div>
            <Button size="sm" icon="add" onClick={() => onPickQuestion(bq)}>
              Pakai
            </Button>
          </div>
        ))}
      </div>
    )}
  </Sheet>
);

interface QuizPublishGateSheetProps {
  isOpen: boolean;
  onClose: () => void;
  unapprovedAiList: QuizQuestion[];
  onSaveAsDraft: () => void;
  onApproveAllAndPublish: () => void;
}

export const QuizPublishGateSheet: React.FC<QuizPublishGateSheetProps> = ({
  isOpen,
  onClose,
  unapprovedAiList,
  onSaveAsDraft,
  onApproveAllAndPublish,
}) => (
  <Sheet
    isOpen={isOpen}
    onClose={onClose}
    title="Soal AI Menunggu Persetujuan Guru"
    subtitle="Soal AI yang berstatus draf atau ditolak tidak dapat diterbitkan ke siswa"
    footer={
      <>
        <Button variant="secondary" onClick={onSaveAsDraft}>
          Simpan Sebagai Draf
        </Button>
        <Button icon="verified" onClick={onApproveAllAndPublish}>
          Setujui Semua &amp; Terbitkan
        </Button>
      </>
    }
  >
    <div className="space-y-3">
      <p className="text-sm text-ink-muted">
        Terdapat <strong className="text-ink font-semibold">{unapprovedAiList.length} butir soal AI</strong> yang
        belum disetujui:
      </p>
      <div className="space-y-2 max-h-60 overflow-y-auto">
        {unapprovedAiList.map((uq, i) => (
          <div key={uq.id || i} className="p-2.5 rounded-lg bg-warning-soft border border-warning-border text-xs">
            <p className="font-chinese text-sm text-ink">{uq.sentenceChinese}</p>
            <p className="text-ink-muted mt-0.5">Status: {uq.reviewStatus || 'draft'}</p>
          </div>
        ))}
      </div>
    </div>
  </Sheet>
);
