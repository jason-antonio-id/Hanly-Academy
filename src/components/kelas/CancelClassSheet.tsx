import React, { useState, useEffect } from 'react';
import { ClassEntity } from '../../store/db';
import { Button, FormField, Input, Sheet } from '../ui';

interface CancelClassSheetProps {
  cls: ClassEntity | null;
  onClose: () => void;
  onConfirm: (classId: string, reason: string) => void;
}

export const CancelClassSheet: React.FC<CancelClassSheetProps> = ({
  cls,
  onClose,
  onConfirm,
}) => {
  const [reason, setReason] = useState('');

  useEffect(() => {
    if (cls) setReason(cls.cancelReason || '');
  }, [cls]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!cls) return;
    onConfirm(cls.id, reason);
  };

  return (
    <Sheet
      isOpen={Boolean(cls)}
      onClose={onClose}
      title={`Batalkan Kelas · ${cls?.code || ''}`}
      subtitle="Siswa yang terdaftar akan menerima notifikasi pembatalan dan jadwal sesi kelas dihentikan sementara."
    >
      {cls && (
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="p-3.5 rounded-xl bg-danger-soft border border-danger/30 text-xs text-ink space-y-1">
            <p className="font-semibold text-danger">{cls.name}</p>
            <p className="text-ink-muted">
              Anda tetap dapat mengaktifkan kembali kelas ini kapan saja dari daftar kelas binaan.
            </p>
          </div>

          <FormField
            label="Alasan Pembatalan (Opsional)"
            hint="Akan ditampilkan ke siswa pada halaman kelas dan notifikasi"
          >
            <Input
              type="text"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Contoh: Pengajar berhalangan / Penyesuaian jadwal semester"
            />
          </FormField>

          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-2 border-t border-line">
            <Button type="button" variant="secondary" onClick={onClose}>
              Batal
            </Button>
            <Button type="submit" variant="danger" icon="cancel">
              Batalkan Kelas Sekarang
            </Button>
          </div>
        </form>
      )}
    </Sheet>
  );
};
