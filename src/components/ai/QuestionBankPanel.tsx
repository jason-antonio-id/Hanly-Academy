import React from 'react';
import { Badge, Button, Chip, EmptyState } from '../ui';
import { QuestionBankItem } from '../../store/types';
import { useDb } from '../../store/db';
import { nowDateTimeStr } from '../../lib/date';
import { QuestionReviewCard } from './QuestionReviewCard';

interface QuestionBankPanelProps {
  questionBank: QuestionBankItem[];
  bankFilter: 'all' | 'approved' | 'draft';
  onChangeFilter: (filter: 'all' | 'approved' | 'draft') => void;
  onCreateQuizFromBank: (approved: QuestionBankItem[]) => void;
  onUpdateBankItem: (id: string, patch: Partial<QuestionBankItem>) => void;
  onDeleteBankItem: (id: string) => void;
}

export const QuestionBankPanel: React.FC<QuestionBankPanelProps> = ({
  questionBank,
  bankFilter,
  onChangeFilter,
  onCreateQuizFromBank,
  onUpdateBankItem,
  onDeleteBankItem,
}) => {
  const { db } = useDb();
  const reviewerName = db.teacherProfile?.name || 'Pengajar';
  const filteredBank = questionBank.filter((q) => {
    if (bankFilter === 'approved') return q.reviewStatus === 'approved';
    if (bankFilter === 'draft') return q.reviewStatus !== 'approved';
    return true;
  });

  const approvedItems = questionBank.filter((q) => q.reviewStatus === 'approved');

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          {(['all', 'approved', 'draft'] as const).map((f) => (
            <Chip key={f} selected={bankFilter === f} onClick={() => onChangeFilter(f)}>
              {f === 'all' ? 'Semua' : f === 'approved' ? 'Disetujui Guru' : 'Draf / Tinjauan'}
            </Chip>
          ))}
        </div>
        <Button size="sm" icon="post_add" onClick={() => onCreateQuizFromBank(approvedItems)}>
          Buat Kuis dari Bank Disetujui
        </Button>
      </div>

      {filteredBank.length === 0 ? (
        <EmptyState
          icon="inventory_2"
          title="Bank Soal Masih Kosong"
          description="Simpan draf soal yang sudah Anda tinjau ke Bank Soal agar bisa dipakai ulang lintas kelas."
        />
      ) : (
        <div className="space-y-3">
          {filteredBank.map((item, idx) => (
            <div key={item.id} className="space-y-1">
              <div className="flex items-center justify-between px-1">
                <Badge tone="neutral">
                  {item.hskLevel} · {item.topic || 'Umum'}
                </Badge>
                <Button size="sm" variant="ghost" icon="delete" onClick={() => onDeleteBankItem(item.id)}>
                  Hapus
                </Button>
              </div>
              <QuestionReviewCard
                question={item}
                index={idx}
                onUpdate={(patch) => onUpdateBankItem(item.id, patch)}
                onApprove={() =>
                  onUpdateBankItem(item.id, {
                    reviewStatus: 'approved',
                    reviewedBy: reviewerName,
                    reviewedAt: nowDateTimeStr(),
                  })
                }
                onReject={() =>
                  onUpdateBankItem(item.id, {
                    reviewStatus: 'rejected',
                    reviewedBy: reviewerName,
                    reviewedAt: nowDateTimeStr(),
                  })
                }
              />
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
