import React, { useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useDb, FileAttachment } from '../store/db';
import { FilePreviewModal } from '../components/FilePreviewModal';
import { Avatar } from '../components/Branding';
import { showToast } from '../utils/toast';
import { formatDateID } from '../lib/date';
import { Badge, Button, Card, EmptyState, ListRow, PageHeader, ScrollArea } from '../components/ui';
import { ClassForumPanel } from '../components/ruang/ClassForumPanel';

export const GuruRuangKelasScreen: React.FC = () => {
  const { agendaId } = useParams<{ agendaId?: string }>();
  const { db } = useDb();
  const agendas = db.agendas;
  const students = db.students;
  const teacherName = db.teacherProfile?.name || 'Pengajar';
  const navigate = useNavigate();

  const cleanId = agendaId?.replace('live-', '');
  const currentAgenda = agendas.find((a) => a.id === cleanId || a.id === agendaId);

  const [attendanceMap, setAttendanceMap] = useState<Record<string, boolean>>(() => {
    if (!currentAgenda) return {};
    const init: Record<string, boolean> = {};
    currentAgenda.participantIds.forEach((sid) => {
      init[sid] = true;
    });
    return init;
  });

  const [previewFile, setPreviewFile] = useState<FileAttachment | null>(null);

  if (!currentAgenda) {
    return (
      <EmptyState
        icon="event_busy"
        title="Sesi Kelas Tidak Ditemukan"
        description="Agenda perkuliahan yang dituju mungkin telah dihapus."
        action={
          <Button onClick={() => navigate('/guru/kelas')}>
            Kembali ke Kelas Binaan
          </Button>
        }
      />
    );
  }

  const toggleAttendance = (studentId: string) => {
    setAttendanceMap({
      ...attendanceMap,
      [studentId]: !attendanceMap[studentId],
    });
    showToast('Presensi mahasiswa diperbarui.');
  };

  const presentCount = Object.values(attendanceMap).filter(Boolean).length;
  const totalCount = currentAgenda.participantIds.length;

  return (
    <div className="space-y-5 pb-8">
      <PageHeader
        title={currentAgenda.title}
        subtitle={`${formatDateID(currentAgenda.date)} · ${currentAgenda.start} - ${currentAgenda.end} WIB · ${teacherName}`}
        backButton={
          <Button variant="secondary" size="sm" icon="arrow_back" onClick={() => navigate(-1)}>
            Kembali
          </Button>
        }
        actions={
          <div className="flex flex-wrap gap-2">
            <Button
              variant="secondary"
              icon="live_tv"
              onClick={() => navigate(`/guru/live?classId=${currentAgenda.classIds[0] || ''}`)}
            >
              Buat Kuis Live
            </Button>
            {currentAgenda.meetingLink && (
              <a
                href={currentAgenda.meetingLink}
                target="_blank"
                rel="noreferrer"
                className="min-h-[44px] px-4 py-2 rounded-lg bg-primary hover:bg-primary-dark text-white text-sm font-medium inline-flex items-center justify-center gap-2 transition-colors tap-press"
              >
                <span className="material-symbols-outlined text-[18px]">videocam</span>
                <span>Masuk Ruang Live Pengajar</span>
              </a>
            )}
          </div>
        }
      />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-start">
        <Card padding="none" className="lg:col-span-2 overflow-hidden">
          <div className="p-4 sm:p-5 border-b border-line flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-ink">Presensi Kehadiran Siswa</h2>
              <p className="text-xs text-ink-muted mt-0.5">
                Kehadiran: <span className="font-semibold text-primary tabular-nums">{presentCount}</span> dari{' '}
                <span className="tabular-nums">{totalCount}</span> mahasiswa
              </p>
            </div>

            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                const allTrue: Record<string, boolean> = {};
                currentAgenda.participantIds.forEach((sid) => {
                  allTrue[sid] = true;
                });
                setAttendanceMap(allTrue);
                showToast('Semua mahasiswa ditandai hadir.');
              }}
            >
              Tandai Semua Hadir
            </Button>
          </div>

          <ScrollArea maxHeight="380px" restoreKey={`guru-ruang-att-${currentAgenda.id}`} innerClassName="divide-y divide-line" ariaLabel="Daftar presensi siswa">
            {currentAgenda.participantIds.map((sid) => {
              const st = students.find((s) => s.id === sid);
              if (!st) return null;
              const isPresent = !!attendanceMap[sid];

              return (
                <ListRow
                  key={st.id}
                  leading={<Avatar name={st.name} size="sm" />}
                  title={
                    <span className="inline-flex items-center gap-1.5">
                      <span>{st.name}</span>
                      {st.hanzi && <span className="text-xs text-ink-muted font-chinese">({st.hanzi})</span>}
                    </span>
                  }
                  subtitle={[st.univ, st.hskLevel].filter(Boolean).join(' · ') || 'Mahasiswa Terdaftar'}
                  trailing={
                    <button
                      type="button"
                      onClick={() => toggleAttendance(st.id)}
                      className="cursor-pointer tap-press"
                    >
                      <Badge tone={isPresent ? 'success' : 'danger'} dot>
                        {isPresent ? 'Hadir' : 'Absen'}
                      </Badge>
                    </button>
                  }
                />
              );
            })}
          </ScrollArea>
        </Card>

        <Card padding="md" className="space-y-4">
          <h2 className="text-base font-semibold text-ink">Modul &amp; Berkas Sesi</h2>

          {currentAgenda.attachments && currentAgenda.attachments.length > 0 ? (
            <div className="space-y-2">
              {currentAgenda.attachments.map((file) => (
                <div
                  key={file.id}
                  className="p-3 rounded-lg bg-canvas border border-line flex items-center justify-between gap-2 text-xs"
                >
                  <div className="flex items-center gap-2 min-w-0 flex-1">
                    <span className="material-symbols-outlined text-[18px] text-primary shrink-0">
                      picture_as_pdf
                    </span>
                    <span className="font-medium text-ink truncate">{file.name}</span>
                  </div>
                  <Button variant="secondary" size="sm" onClick={() => setPreviewFile(file)}>
                    Buka
                  </Button>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm text-ink-muted">
              Belum ada modul PDF yang disematkan untuk sesi ini.
            </p>
          )}

          <div className="pt-3 border-t border-line space-y-1.5">
            <h3 className="text-sm font-medium text-ink">Silabus Pembelajaran</h3>
            <p className="text-sm text-ink-muted leading-relaxed">
              {currentAgenda.topic || 'Sesi perkuliahan standar.'}
            </p>
          </div>
        </Card>
      </div>

      <Card padding="md" className="space-y-3">
        <h2 className="text-base font-semibold text-ink">Forum Kelas &amp; Pertanyaan Terpilih</h2>
        <ClassForumPanel
          classId={currentAgenda.classIds[0] || ''}
          agendaId={currentAgenda.id}
          viewerId={db.teacherProfile?.id || 'guru'}
          viewerName={teacherName}
          viewerRole="guru"
        />
      </Card>

      <FilePreviewModal
        isOpen={!!previewFile}
        file={previewFile}
        onClose={() => setPreviewFile(null)}
      />
    </div>
  );
};
