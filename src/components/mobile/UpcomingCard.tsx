import React from 'react';
import { AgendaEntity } from '../../store/types';
import { formatDateID } from '../../lib/date';

export interface UpcomingCardProps {
  agenda: AgendaEntity | null;
  className?: string;
  countdownText: string;
  todayStr: string;
  locationLabel: string;
  canEnterLive: boolean;
  onEnterLive: (agenda: AgendaEntity) => void;
  onViewSchedule: () => void;
}

export const UpcomingCard: React.FC<UpcomingCardProps> = ({
  agenda,
  className = '',
  countdownText,
  todayStr,
  locationLabel,
  canEnterLive,
  onEnterLive,
  onViewSchedule,
}) => {
  return (
    <div className={`bg-surface rounded-xl border border-line overflow-hidden ${className}`}>
      <div className="px-4 py-3 border-b border-line flex items-center justify-between text-xs">
        <span className="font-semibold text-ink flex items-center gap-1.5">
          <span className="material-symbols-outlined text-[18px] text-primary">schedule</span>
          <span>Agenda Berikutnya</span>
        </span>
        <span className="font-medium text-primary">{countdownText}</span>
      </div>

      {agenda ? (
        <div className="p-4 space-y-3">
          <div>
            <h3 className="font-semibold text-sm text-ink">{agenda.title}</h3>
            <p className="text-xs text-ink-muted mt-0.5">
              {agenda.topic || 'Sesi perkuliahan interaktif'}
            </p>
          </div>

          <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-1.5 sm:gap-3 text-xs text-ink-muted">
            <span className="flex items-center gap-1.5 font-medium text-ink">
              <span className="material-symbols-outlined text-[16px] text-primary">calendar_today</span>
              <span>
                {agenda.date === todayStr ? 'Hari Ini' : formatDateID(agenda.date)} · {agenda.start} - {agenda.end} WIB
              </span>
            </span>
            <span className="flex items-center gap-1.5">
              <span className="material-symbols-outlined text-[16px] text-primary">location_on</span>
              <span>{locationLabel}</span>
            </span>
          </div>

          {agenda.type === 'live' ? (
            <button
              type="button"
              disabled={!canEnterLive}
              onClick={() => onEnterLive(agenda)}
              className={`w-full min-h-[44px] py-2.5 rounded-lg text-sm font-medium flex items-center justify-center gap-2 transition-colors cursor-pointer tap-press ${
                canEnterLive
                  ? 'bg-primary text-white hover:bg-primary-dark'
                  : 'bg-surface-muted text-ink-subtle cursor-not-allowed'
              }`}
            >
              <span className="material-symbols-outlined text-[18px]">videocam</span>
              <span>{canEnterLive ? 'Masuk Ruang Kelas' : 'Masuk 15 menit sebelum sesi'}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onViewSchedule}
              className="w-full min-h-[44px] py-2.5 rounded-lg bg-primary text-white text-sm font-medium hover:bg-primary-dark transition-colors cursor-pointer tap-press"
            >
              Lihat Detail Jadwal
            </button>
          )}
        </div>
      ) : (
        <div className="p-5 text-center text-xs text-ink-muted">
          Tidak ada agenda mendatang. Nikmati waktu mandirimu.
        </div>
      )}
    </div>
  );
};
