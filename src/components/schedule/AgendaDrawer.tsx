import React from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence, useMotionSafe } from '../../lib/motion';
import {
  AgendaEntity,
  FileAttachment,
  HanlyDatabase,
  getAgendaRecipientCount,
} from '../../store/db';
import { formatDateID, formatTimeRange, getWeekdayNameID } from '../../lib/date';
import { RichText } from '../RichText';
import { SCHEDULE_TYPE_CONFIG } from './scheduleConstants';
import { useIsMobile } from '../../hooks/useIsMobile';
import { Button } from '../ui';

interface AgendaDrawerProps {
  role: 'guru' | 'siswa';
  agenda: AgendaEntity | null;
  db: HanlyDatabase;
  onClose: () => void;
  onOpenRoom: (agendaId: string) => void;
  onEdit: (agenda: AgendaEntity) => void;
  onRequestCancel: (agenda: AgendaEntity) => void;
  onPreviewFile: (file: FileAttachment) => void;
}

export const AgendaDrawer: React.FC<AgendaDrawerProps> = ({
  role,
  agenda,
  db,
  onClose,
  onOpenRoom,
  onEdit,
  onRequestCancel,
  onPreviewFile,
}) => {
  const reduced = useMotionSafe();
  const isMobile = useIsMobile();
  if (typeof document === 'undefined') return null;

  return createPortal(
    <AnimatePresence>
      {agenda && (
        <div
          key={agenda.id}
          className={`fixed inset-0 z-[100] flex ${
            isMobile ? 'items-end justify-center' : 'justify-end'
          }`}
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: reduced ? 0.01 : 0.18 }}
            onClick={onClose}
            className="fixed inset-0 bg-ink/45"
          />

          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label={agenda.title}
            initial={
              reduced
                ? { opacity: 0 }
                : isMobile
                ? { y: '100%' }
                : { x: '100%' }
            }
            animate={{ x: 0, y: 0, opacity: 1 }}
            exit={
              reduced
                ? { opacity: 0 }
                : isMobile
                ? { y: '100%' }
                : { x: '100%' }
            }
            transition={{ duration: reduced ? 0.01 : 0.2, ease: [0.22, 1, 0.36, 1] }}
            className={`relative z-10 w-full bg-surface shadow-float flex flex-col justify-between overflow-y-auto custom-scrollbar ${
              isMobile
                ? 'max-w-lg max-h-[88dvh] rounded-t-sheet border-t border-line pb-safe'
                : 'max-w-md h-full border-l border-line'
            }`}
          >
            {isMobile && (
              <div className="shrink-0 pt-3 pb-1 flex justify-center">
                <div className="w-10 h-1 rounded-full bg-line-strong" />
              </div>
            )}
            <div className="p-5 sm:p-6 space-y-5">
              <div className="flex items-center justify-between">
                <span
                  className={`px-3 py-1 rounded-lg border text-xs font-medium ${
                    SCHEDULE_TYPE_CONFIG[agenda.type]?.color || SCHEDULE_TYPE_CONFIG.live.color
                  }`}
                >
                  {SCHEDULE_TYPE_CONFIG[agenda.type]?.label || 'Sesi'}
                </span>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Tutup rincian agenda"
                  className="w-11 h-11 -mr-2 rounded-lg text-ink-muted hover:text-ink hover:bg-canvas flex items-center justify-center cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[20px]">close</span>
                </button>
              </div>

              <div>
                <h3 className="text-lg font-semibold text-ink">{agenda.title}</h3>
                <p className="text-xs text-ink-muted mt-1 flex flex-wrap items-center gap-1.5">
                  <span className="material-symbols-outlined text-[16px] text-primary">event</span>
                  <span>{formatDateID(agenda.date)}</span>
                  <span>·</span>
                  <span className="tabular-nums">{formatTimeRange(agenda.start, agenda.end)}</span>
                  {(agenda.recurrence?.frequency === 'weekly' ||
                    agenda.recurrence?.frequency === 'daily' ||
                    agenda.recurrenceSeriesId) && (
                    <>
                      <span>·</span>
                      <span className="inline-flex items-center gap-1 text-primary font-medium">
                        <span className="material-symbols-outlined text-[14px]">repeat</span>
                        {agenda.recurrence?.frequency === 'weekly'
                          ? `Tiap ${getWeekdayNameID(agenda.date)} di jam ini`
                          : 'Tiap hari di jam ini'}
                      </span>
                    </>
                  )}
                </p>
              </div>

              <div className="p-4 rounded-xl bg-canvas border border-line space-y-2.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-ink-muted">Pengajar</span>
                  <span className="font-medium text-ink">
                    {agenda.createdBy && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(agenda.createdBy)
                      ? agenda.createdBy
                      : db.teacherProfile?.name || 'Pengajar'}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-ink-muted">Kelas</span>
                  <span className="font-medium text-ink">
                    {db.classes.filter((c) => agenda.classIds.includes(c.id)).map((c) => c.code).join(', ') || 'Umum'}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-ink-muted">Peserta</span>
                  <span className="font-medium text-ink tabular-nums">
                    {getAgendaRecipientCount(agenda, db)} Siswa Terdaftar
                  </span>
                </div>
              </div>

              <div className="space-y-2">
                <h4 className="text-sm font-semibold text-ink">Topik &amp; Catatan</h4>
                <div className="p-4 rounded-xl bg-surface border border-line text-sm">
                  <p className="font-medium text-ink">{agenda.topic || 'Sesi Pembelajaran'}</p>
                  <div className="mt-2 text-ink-muted text-sm">
                    <RichText html={agenda.notes || '<p>Tidak ada catatan tambahan.</p>'} />
                  </div>
                </div>
              </div>

              {agenda.attachments && agenda.attachments.length > 0 && (
                <div className="space-y-2">
                  <h4 className="text-sm font-semibold text-ink">Lampiran Berkas</h4>
                  <div className="space-y-2">
                    {agenda.attachments.map((file) => (
                      <div
                        key={file.id}
                        className="p-3 rounded-xl border border-line bg-surface flex items-center justify-between gap-2"
                      >
                        <div className="flex items-center gap-2 truncate">
                          <span className="material-symbols-outlined text-[18px] text-primary">picture_as_pdf</span>
                          <span className="text-xs font-medium text-ink truncate">{file.name}</span>
                        </div>
                        <Button variant="secondary" size="sm" onClick={() => onPreviewFile(file)}>
                          Buka
                        </Button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="p-5 sm:p-6 border-t border-line space-y-2.5 bg-canvas">
              {agenda.cancelled && (
                <div className="p-3 rounded-lg bg-danger-soft border border-danger/30 text-xs text-danger">
                  Sesi ini telah dibatalkan{agenda.cancelReason ? `: ${agenda.cancelReason}` : '.'}
                </div>
              )}

              {agenda.type === 'live' && !agenda.cancelled && (
                <Button fullWidth icon="video_call" onClick={() => onOpenRoom(agenda.id)}>
                  {role === 'guru' ? 'Buka Ruang Kelas' : 'Masuk Ruang Kelas'}
                </Button>
              )}

              {role === 'guru' && !agenda.cancelled && (
                <div className="flex items-center gap-2">
                  <Button variant="secondary" fullWidth onClick={() => onEdit(agenda)}>
                    Edit Agenda
                  </Button>
                  <Button variant="danger" onClick={() => onRequestCancel(agenda)}>
                    Batalkan
                  </Button>
                </div>
              )}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body
  );
};
