import React, { useState } from 'react';
import { Sheet, Button, FormField, Input } from '../ui';
import { isSupabaseConfigured, supabase } from '../../lib/supabase/client';
import { dbActions } from '../../store/db';
import { useAuth } from '../../context/AuthContext';
import { showToast } from '../../utils/toast';

interface JoinClassSheetProps {
  isOpen: boolean;
  onClose: () => void;
  onJoined?: () => void;
}

export const JoinClassSheet: React.FC<JoinClassSheetProps> = ({ isOpen, onClose, onJoined }) => {
  const { user } = useAuth();
  const [code, setCode] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [pendingMsg, setPendingMsg] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanCode = code.trim().toUpperCase();
    if (!cleanCode) {
      setErrorMsg('Masukkan kode gabung kelas dari Laoshi.');
      return;
    }

    setErrorMsg('');
    setPendingMsg('');
    setSubmitting(true);

    try {
      if (!isSupabaseConfigured || !supabase) {
        throw new Error('Koneksi database belum aktif.');
      }

      const { data, error } = await supabase.rpc('join_class', { p_code: cleanCode });
      if (error) {
        throw new Error(error.message);
      }

      const result = (data || {}) as {
        status?: 'active' | 'pending';
        classId?: string;
        className?: string;
        alreadyMember?: boolean;
      };

      if (result.status === 'pending') {
        setPendingMsg(
          `Permintaan bergabung ke kelas "${result.className || cleanCode}" telah dikirim. Menunggu persetujuan Laoshi.`
        );
        showToast('Permintaan bergabung kelas dikirim.');
        onJoined?.();
        return;
      }

      // Sync local store view immediately if class exists locally
      if (result.classId && user?.id) {
        const currentClasses = dbActions.getDbSnapshot().classes;
        const found = currentClasses.find((c) => c.id === result.classId);
        if (found && !found.studentIds.includes(user.id)) {
          dbActions.saveClass({
            ...found,
            studentIds: [...found.studentIds, user.id],
          });
        }
      }

      showToast(
        result.alreadyMember
          ? `Anda sudah terdaftar di kelas ${result.className || cleanCode}.`
          : `Berhasil bergabung ke kelas ${result.className || cleanCode}!`
      );
      setCode('');
      onJoined?.();
      onClose();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal bergabung ke kelas.';
      setErrorMsg(msg);
      showToast(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Sheet
      isOpen={isOpen}
      onClose={onClose}
      title="Gabung Kelas dengan Kode"
      subtitle="Masukkan kode gabung kelas yang dibagikan oleh pengajar / Laoshi Anda."
    >
      {pendingMsg ? (
        <div className="space-y-4">
          <div className="p-4 rounded-xl bg-warning-soft border border-warning-border text-xs text-ink space-y-1">
            <p className="font-semibold text-ink">Menunggu Persetujuan Pengajar</p>
            <p className="text-ink-muted leading-relaxed">{pendingMsg}</p>
          </div>
          <div className="flex justify-end">
            <Button
              onClick={() => {
                setPendingMsg('');
                setCode('');
                onClose();
              }}
            >
              Mengerti
            </Button>
          </div>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          {errorMsg && (
            <div role="alert" className="p-3 rounded-lg bg-danger-soft border border-danger-border text-danger text-xs font-medium">
              {errorMsg}
            </div>
          )}

          <FormField label="Kode Gabung Kelas" required>
            <Input
              type="text"
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              placeholder="Contoh: HSK4-XYZ1"
              className="uppercase font-mono tracking-wider"
              required
            />
          </FormField>

          <div className="flex justify-end gap-2 pt-2 border-t border-line">
            <Button type="button" variant="secondary" onClick={onClose}>
              Batal
            </Button>
            <Button type="submit" loading={submitting} disabled={submitting} icon="group_add">
              Gabung Kelas
            </Button>
          </div>
        </form>
      )}
    </Sheet>
  );
};
