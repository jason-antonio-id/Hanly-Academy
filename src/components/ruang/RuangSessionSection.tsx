import React from 'react';
import {
  AgendaEntity,
  ClassEntity,
  FileAttachment,
  MaterialEntity,
  SessionTileItem,
} from '../../store/db';
import { SnapRow } from '../ui';
import { formatDateID } from '../../lib/date';

interface RuangSessionSectionProps {
  role: 'guru' | 'siswa';
  resolvedClass: ClassEntity | null;
  currentAgenda: AgendaEntity;
  sessionTiles: SessionTileItem[];
  activeSessionTile: SessionTileItem | undefined;
  selectedSessionNum: number;
  currentSessionIndex: number;
  totalSessionsCount: number;
  classMaterials: MaterialEntity[];
  teacherName: string;
  isMarkedPresentToday?: boolean;
  onSelectSessionNum: (num: number) => void;
  onJoinRoom?: () => void;
  onRequestCancel?: () => void;
  onPreviewFile: (file: FileAttachment) => void;
  onOpenLibrary: () => void;
}

export const RuangSessionSection: React.FC<RuangSessionSectionProps> = ({
  role,
  resolvedClass,
  currentAgenda,
  sessionTiles,
  activeSessionTile,
  selectedSessionNum,
  currentSessionIndex,
  totalSessionsCount,
  classMaterials,
  teacherName,
  isMarkedPresentToday = false,
  onSelectSessionNum,
  onJoinRoom,
  onRequestCancel,
  onPreviewFile,
  onOpenLibrary,
}) => {
  const periodStart = resolvedClass?.recurrence?.startDate || sessionTiles[0]?.date;
  const periodEnd = resolvedClass?.recurrence?.until || sessionTiles[sessionTiles.length - 1]?.date;
  const sessionAttachments = React.useMemo(() => {
    const seen = new Set<string>();
    return (currentAgenda.attachments || []).filter((file) => {
      const key = file.blobKey || file.id;
      if (!key || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }, [currentAgenda.attachments]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold text-ink">Sesi Pertemuan</h2>
          {(periodStart || periodEnd) && (
            <p className="text-xs text-ink-muted mt-0.5">
              Periode kelas:{' '}
              <span className="font-medium text-ink">
                {periodStart
                  ? formatDateID(periodStart, { withDayName: false, shortMonth: true })
                  : 'Sekarang'}
                {' s.d. '}
                {periodEnd
                  ? formatDateID(periodEnd, { withDayName: false, shortMonth: true })
                  : 'Seterusnya'}
              </span>
            </p>
          )}
        </div>
        <span className="text-xs font-medium text-ink-muted tabular-nums">
          {currentSessionIndex} / {totalSessionsCount} Bab
        </span>
      </div>

      <SnapRow
        desktopGridClassName=""
        className="items-center gap-2.5 -mx-1 px-1"
        ariaLabel="Sesi Pertemuan"
      >
        {sessionTiles.map((tile) => {
          const isSelected = tile.num === (activeSessionTile?.num ?? selectedSessionNum);
          return (
            <button
              key={tile.num}
              type="button"
              onClick={() => onSelectSessionNum(tile.num)}
              className={`relative w-12 h-12 rounded-xl flex items-center justify-center text-base font-semibold shrink-0 snap-start transition-colors cursor-pointer tap-press tabular-nums ${
                isSelected
                  ? 'bg-primary text-white'
                  : 'bg-surface-muted text-ink-muted hover:bg-line'
              }`}
            >
              <span>{tile.num}</span>
              {tile.hasDot && !isSelected && (
                <span className="absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full bg-primary" />
              )}
            </button>
          );
        })}
      </SnapRow>

      {activeSessionTile && (
        <div className="rounded-xl bg-primary text-white p-4 sm:p-5 space-y-3.5">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <h3 className="text-base font-semibold leading-snug">{activeSessionTile.title}</h3>
            <span className="text-xs font-medium text-white/85 tabular-nums">
              Sesi {activeSessionTile.num}
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
            <div>
              <p className="text-xs font-medium text-white/80">Mulai Sesi</p>
              <p className="font-semibold mt-0.5">
                {formatDateID(activeSessionTile.date, { withDayName: false, shortMonth: true })}
              </p>
              <p className="tabular-nums text-white/95">{activeSessionTile.start} WIB</p>
            </div>
            <div>
              <p className="text-xs font-medium text-white/80">Selesai Sesi</p>
              <p className="font-semibold mt-0.5">
                {formatDateID(activeSessionTile.date, { withDayName: false, shortMonth: true })}
              </p>
              <p className="tabular-nums text-white/95">{activeSessionTile.end} WIB</p>
            </div>
            <div className="col-span-2 sm:col-span-1">
              <p className="text-xs font-medium text-white/80">Periode Kelas</p>
              <p className="font-semibold mt-0.5">
                {periodStart
                  ? formatDateID(periodStart, { withDayName: false, shortMonth: true })
                  : '-'}
                {' – '}
                {periodEnd
                  ? formatDateID(periodEnd, { withDayName: false, shortMonth: true })
                  : '-'}
              </p>
              <p className="text-white/85">
                {currentAgenda.meetingLink ? 'Kelas Online' : 'Tatap Muka (F2F)'}
              </p>
            </div>
          </div>

          <div className="border-t border-white/25 pt-3 space-y-2.5">
            <p className="text-xs font-medium text-white/95">Aktivitas di sesi ini</p>

            {!(
              resolvedClass?.cancelled ||
              (activeSessionTile ? activeSessionTile.isCancelled : currentAgenda.cancelled)
            ) && (
              <a
                href={currentAgenda.meetingLink || '#'}
                target={currentAgenda.meetingLink ? '_blank' : undefined}
                rel="noreferrer"
                onClick={(e) => {
                  if (!currentAgenda.meetingLink) e.preventDefault();
                  onJoinRoom?.();
                }}
                className="flex items-center justify-between gap-3 p-2.5 rounded-lg bg-surface/15 hover:bg-surface/20 transition-colors cursor-pointer tap-press"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-lg bg-surface text-primary flex items-center justify-center shrink-0">
                    <span className="material-symbols-outlined text-[20px]">
                      {role === 'siswa' && isMarkedPresentToday ? 'verified' : 'videocam'}
                    </span>
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-white truncate">
                      {role === 'guru'
                        ? 'Masuk Ruang Live Pengajar'
                        : isMarkedPresentToday
                        ? 'Hadir Tercatat · Buka Ruang Live'
                        : 'Masuk Ruang Live & Catat Hadir'}
                    </p>
                    <p className="text-xs text-white/80 tabular-nums">
                      {activeSessionTile.start} - {activeSessionTile.end} WIB · {teacherName}
                    </p>
                  </div>
                </div>
                <span className="w-7 h-7 rounded-full bg-surface/25 text-white flex items-center justify-center shrink-0">
                  <span className="material-symbols-outlined text-[16px]">arrow_forward</span>
                </span>
              </a>
            )}

            {role === 'guru' &&
              onRequestCancel &&
              !(
                resolvedClass?.cancelled ||
                (activeSessionTile ? activeSessionTile.isCancelled : currentAgenda.cancelled)
              ) && (
                <button
                  type="button"
                  onClick={onRequestCancel}
                  className="w-full min-h-[44px] rounded-lg bg-danger/85 hover:bg-danger text-white p-2.5 flex items-center justify-between gap-2 text-left text-xs cursor-pointer tap-press transition-colors"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="material-symbols-outlined text-[18px] text-white shrink-0">
                      event_busy
                    </span>
                    <div className="min-w-0">
                      <p className="font-semibold text-white truncate">Batalkan Sesi Ini</p>
                      <p className="text-white/85 truncate">
                        Pilih khusus {formatDateID(activeSessionTile.date, { withDayName: false, shortMonth: true })}, tiap hari tersebut, atau seluruh rangkaian
                      </p>
                    </div>
                  </div>
                  <span className="material-symbols-outlined text-[16px] text-white shrink-0">
                    chevron_right
                  </span>
                </button>
              )}

            {sessionAttachments.length > 0 && (
              <div className="space-y-1.5">
                {sessionAttachments.map((file) => (
                  <button
                    key={file.id}
                    type="button"
                    onClick={() => onPreviewFile(file)}
                    className="w-full min-h-[44px] flex items-center justify-between gap-2 p-2.5 rounded-lg bg-surface/10 hover:bg-surface/20 text-left text-xs cursor-pointer tap-press"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="material-symbols-outlined text-[16px] text-white shrink-0">
                        picture_as_pdf
                      </span>
                      <span className="font-medium text-white truncate">{file.name}</span>
                    </div>
                    <span className="text-xs font-medium text-white/90 shrink-0">Buka PDF</span>
                  </button>
                ))}
              </div>
            )}

            {/* Pustaka Materi shortcut inside Aktivitas di sesi ini (separate from session attachments) */}
            <button
              type="button"
              onClick={onOpenLibrary}
              className="w-full min-h-[44px] rounded-lg bg-surface/10 hover:bg-surface/20 p-2.5 flex items-center justify-between gap-2 text-left text-xs cursor-pointer tap-press transition-colors"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="material-symbols-outlined text-[18px] text-white shrink-0">
                  menu_book
                </span>
                <div className="min-w-0">
                  <p className="font-semibold text-white truncate">Pustaka Materi</p>
                  <p className="text-white/80 truncate">
                    {classMaterials.length > 0
                      ? `${classMaterials.length} modul pembelajaran tersedia · Buka pustaka`
                      : 'Buka pustaka modul & bahan ajar kelas'}
                  </p>
                </div>
              </div>
              <span className="material-symbols-outlined text-[16px] text-white shrink-0">
                chevron_right
              </span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
