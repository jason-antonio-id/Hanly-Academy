import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ClassEntity, StudentEntity, dbActions } from '../../store/db';
import { isSupabaseConfigured, supabase } from '../../lib/supabase/client';
import { Avatar } from '../Branding';
import { showToast } from '../../utils/toast';
import { Badge, Button, IconButton, Input, ScrollArea, Sheet } from '../ui';

interface ClassRosterModalProps {
  cls: ClassEntity | null;
  students: StudentEntity[];
  onClose: () => void;
  onUpdateClass: (updated: ClassEntity) => void;
  onEditRoster: (cls: ClassEntity) => void;
}

function generateJoinCode(prefix = 'HNL'): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  for (let i = 0; i < 6; i++) {
    suffix += chars[Math.floor(Math.random() * chars.length)];
  }
  const cleanPrefix = prefix.replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 4) || 'HNL';
  return `${cleanPrefix}-${suffix}`;
}

export const ClassRosterModal: React.FC<ClassRosterModalProps> = ({
  cls,
  students,
  onClose,
  onUpdateClass,
  onEditRoster,
}) => {
  const navigate = useNavigate();
  const [inviteEmail, setInviteEmail] = useState('');
  const [addingByEmail, setAddingByEmail] = useState(false);
  const [processingPendingId, setProcessingPendingId] = useState<string | null>(null);

  if (!cls) {
    return <Sheet isOpen={false} onClose={onClose} title="Roster Kelas"><div /></Sheet>;
  }

  const pendingMembers = cls.pendingMembers || [];

  const handleCopyJoinCode = () => {
    const codeToCopy = cls.joinCode || cls.code;
    if (!codeToCopy) return;
    navigator.clipboard?.writeText(codeToCopy).catch(() => {});
    showToast(`Kode gabung ${codeToCopy} disalin.`);
  };

  const handleRegenerateJoinCode = () => {
    const nextCode = generateJoinCode(cls.code);
    const updated = { ...cls, joinCode: nextCode };
    dbActions.saveClass(updated);
    onUpdateClass(updated);
    showToast(`Kode gabung baru: ${nextCode}`);
  };

  const handleApproval = async (studentId: string, approve: boolean) => {
    setProcessingPendingId(studentId);
    try {
      if (isSupabaseConfigured && supabase) {
        const { error } = await supabase.rpc('approve_class_member', {
          p_class_id: cls.id,
          p_student_id: studentId,
          p_approve: approve,
        });
        if (error) throw new Error(error.message);
      }

      const nextPending = pendingMembers.filter((p) => p.studentId !== studentId);
      const nextStudentIds = approve
        ? Array.from(new Set([...cls.studentIds, studentId]))
        : cls.studentIds;

      const updated: ClassEntity = {
        ...cls,
        studentIds: nextStudentIds,
        pendingMembers: nextPending,
      };
      dbActions.saveClass(updated);
      onUpdateClass(updated);
      showToast(approve ? 'Siswa diterima ke kelas.' : 'Permintaan bergabung ditolak.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal memproses persetujuan.');
    } finally {
      setProcessingPendingId(null);
    }
  };

  const handleAddByEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanEmail = inviteEmail.trim().toLowerCase();
    if (!cleanEmail) return;
    setAddingByEmail(true);
    try {
      if (!isSupabaseConfigured || !supabase) {
        throw new Error('Koneksi database belum aktif.');
      }
      const { data, error } = await supabase.rpc('add_student_by_email', {
        p_class_id: cls.id,
        p_email: cleanEmail,
      });
      if (error) throw new Error(error.message);
      const res = (data || {}) as { studentId?: string; studentName?: string };
      if (res.studentId) {
        const updated: ClassEntity = {
          ...cls,
          studentIds: Array.from(new Set([...cls.studentIds, res.studentId])),
        };
        dbActions.saveClass(updated);
        onUpdateClass(updated);
      }
      showToast(`${res.studentName || cleanEmail} berhasil ditambahkan ke kelas.`);
      setInviteEmail('');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menambahkan siswa via email.');
    } finally {
      setAddingByEmail(false);
    }
  };

  return (
    <Sheet
      isOpen={Boolean(cls)}
      onClose={onClose}
      title={`Roster ${cls.code} · ${cls.name}`}
    >
      <div className="space-y-5">
        <div className="p-3.5 rounded-xl bg-primary-soft/60 border border-primary-border space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-xs text-ink-muted">Kode Gabung Kelas ({cls.joinMode === 'approval' ? 'Perlu Persetujuan' : 'Gabung Otomatis'})</p>
              <p className="text-base font-mono font-semibold text-primary tracking-wider mt-0.5">
                {cls.joinCode || cls.code}
              </p>
            </div>
            <div className="flex items-center gap-1.5">
              <Button size="sm" variant="secondary" icon="content_copy" onClick={handleCopyJoinCode}>
                Salin
              </Button>
              <Button size="sm" variant="ghost" icon="refresh" onClick={handleRegenerateJoinCode}>
                Buat Ulang
              </Button>
            </div>
          </div>
        </div>

        {pendingMembers.length > 0 && (
          <div className="space-y-2">
            <h4 className="text-xs font-semibold text-ink">
              Permintaan Menunggu Persetujuan ({pendingMembers.length})
            </h4>
            <div className="space-y-2">
              {pendingMembers.map((pm) => (
                <div
                  key={pm.studentId}
                  className="p-3 rounded-xl bg-warning-soft/50 border border-warning-border flex flex-wrap items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-semibold text-ink truncate">{pm.name}</p>
                    <p className="text-ink-muted truncate">{pm.email}</p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={processingPendingId === pm.studentId}
                      onClick={() => void handleApproval(pm.studentId, false)}
                    >
                      Tolak
                    </Button>
                    <Button
                      size="sm"
                      disabled={processingPendingId === pm.studentId}
                      onClick={() => void handleApproval(pm.studentId, true)}
                    >
                      Terima
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        <form onSubmit={handleAddByEmail} className="space-y-2 pt-2 border-t border-line">
          <label className="block text-xs font-semibold text-ink">
            Tambah Siswa dengan Email Akun Terdaftar
          </label>
          <div className="flex flex-col sm:flex-row gap-2">
            <div className="flex-1">
              <Input
                type="email"
                value={inviteEmail}
                onChange={(e) => setInviteEmail(e.target.value)}
                placeholder="email.siswa@kampus.ac.id"
              />
            </div>
            <Button type="submit" icon="person_add" loading={addingByEmail} disabled={addingByEmail}>
              Tambahkan
            </Button>
          </div>
        </form>

        <div className="flex items-center justify-between gap-2 text-xs text-ink-muted border-b border-line pb-2">
          <span>Siswa Terdaftar</span>
          <Badge tone="primary">
            {cls.studentIds.length} / {cls.capacity} Mahasiswa
          </Badge>
        </div>

        <ScrollArea maxHeight="360px" restoreKey={`roster-${cls.id}`} ariaLabel="Daftar siswa terdaftar">
          <div className="space-y-2 pr-1">
            {cls.studentIds.length === 0 ? (
              <div className="p-6 text-center text-xs text-ink-muted bg-canvas rounded-xl border border-line">
                Belum ada siswa yang bergabung. Bagikan kode gabung atau tambahkan siswa menggunakan email akun mereka.
              </div>
            ) : (
              cls.studentIds.map((sId) => {
                const st = students.find((s) => s.id === sId);
                if (!st) return null;
                return (
                  <div
                    key={st.id}
                    className="p-3.5 rounded-xl bg-canvas border border-line flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <Avatar name={st.name} size="sm" />
                      <div className="min-w-0">
                        <p className="font-semibold text-sm text-ink truncate">{st.name}</p>
                        <p className="text-xs text-ink-muted truncate">
                          {st.univ || st.email}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <Button
                        size="sm"
                        variant="soft"
                        icon="chat"
                        onClick={() => {
                          onClose();
                          navigate(`/guru/chat/${st.id}`);
                        }}
                      >
                        Kirim pesan
                      </Button>

                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => {
                          dbActions.issueCertificate(st.id, cls.id);
                          showToast(`Sertifikat penyelesaian kelas diterbitkan untuk ${st.name}!`);
                        }}
                      >
                        Sertifikat
                      </Button>

                      <IconButton
                        icon="person_remove"
                        label={`Keluarkan ${st.name} dari kelas`}
                        size="sm"
                        variant="ghost"
                        className="text-danger hover:bg-danger-soft"
                        onClick={() => {
                          const updated = cls.studentIds.filter((id) => id !== st.id);
                          dbActions.saveClass({
                            ...cls,
                            studentIds: updated,
                          });
                          onUpdateClass({ ...cls, studentIds: updated });
                          showToast(`${st.name} dikeluarkan dari kelas`);
                        }}
                      />
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </ScrollArea>

        <div className="flex flex-col-reverse sm:flex-row sm:justify-between sm:items-center gap-2.5 pt-3 border-t border-line">
          <Button
            variant="ghost"
            icon="edit"
            onClick={() => {
              onEditRoster(cls);
              onClose();
            }}
          >
            Edit Pengaturan Kelas
          </Button>

          <Button onClick={onClose}>Tutup Roster</Button>
        </div>
      </div>
    </Sheet>
  );
};
