import React from 'react';
import { Button, Sheet } from '../ui';
import { StudentCareActions } from '../../config/contact';

interface SupportModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => void;
}

export const StudentSupportModal: React.FC<SupportModalProps> = ({
  isOpen,
  onClose,
  onConfirm,
}) => {
  return (
    <Sheet
      isOpen={isOpen}
      onClose={onClose}
      title="Layanan Siswa (Student Care)"
      maxWidth="max-w-md"
      footer={
        <Button onClick={onConfirm}>Tutup</Button>
      }
    >
      <div className="space-y-3 text-sm text-ink-muted">
        <p>Ada kendala terkait akses materi, nilai kuis, akun, atau sertifikat penyelesaian kelas?</p>
        <div className="p-3.5 bg-canvas rounded-xl border border-line space-y-3 text-xs">
          <p className="font-semibold text-ink">Tim Student Care Hanly Academy</p>
          <StudentCareActions />
          <p className="text-ink-subtle pt-1">Senin – Sabtu, 08:00 – 18:00 WIB</p>
        </div>
      </div>
    </Sheet>
  );
};
