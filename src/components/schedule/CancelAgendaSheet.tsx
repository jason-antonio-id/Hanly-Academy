import React from 'react';
import { AgendaEntity, ClassEntity } from '../../store/db';
import { formatDateID, getWeekdayNameID, getWeeklySampleDates } from '../../lib/date';
import { Button, FormField, Sheet, Textarea } from '../ui';

export type CancelAgendaScope = 'occurrence' | 'weekday' | 'series';

interface CancelAgendaSheetProps {
  agenda: AgendaEntity | null;
  classes?: ClassEntity[];
  reason: string;
  choice: CancelAgendaScope;
  onChangeReason: (reason: string) => void;
  onChangeChoice: (choice: CancelAgendaScope) => void;
  onConfirm: (e: React.FormEvent) => void;
  onClose: () => void;
}

export const CancelAgendaSheet: React.FC<CancelAgendaSheetProps> = ({
  agenda,
  classes = [],
  reason,
  choice,
  onChangeReason,
  onChangeChoice,
  onConfirm,
  onClose,
}) => {
  const linkedClass = agenda?.classIds?.[0]
    ? classes.find((c) => c.id === agenda.classIds[0])
    : undefined;
  const isRecurring = Boolean(
    agenda &&
      (agenda.recurrence?.frequency === 'weekly' ||
        agenda.recurrence?.frequency === 'daily' ||
        agenda.recurrenceSeriesId ||
        agenda.id.startsWith('rec-') ||
        agenda.id.startsWith('recag-') ||
        (agenda.type === 'live' && (linkedClass?.recurrence?.days?.length || 0) > 0))
  );

  const shortDate = agenda ? formatDateID(agenda.date, { withDayName: false, shortMonth: true }) : '';
  const weekdayName = agenda ? getWeekdayNameID(agenda.date) : '';
  const sampleDates = agenda ? getWeeklySampleDates(agenda.date, 4).join(', ') : '';

  return (
    <Sheet
      isOpen={Boolean(agenda)}
      onClose={onClose}
      title="Batalkan Agenda Pertemuan"
      subtitle={agenda ? `${agenda.title} · ${formatDateID(agenda.date)}` : undefined}
    >
      {agenda && (
        <form onSubmit={onConfirm} className="space-y-4">
          {isRecurring && (
            <FormField label="Pilih Opsi Pembatalan Jadwal">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <button
                  type="button"
                  onClick={() => onChangeChoice('occurrence')}
                  aria-pressed={choice === 'occurrence'}
                  className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                    choice === 'occurrence'
                      ? 'bg-primary-soft border-primary text-ink'
                      : 'bg-surface border-line text-ink-muted hover:bg-canvas'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <span
                      className={`material-symbols-outlined text-[18px] ${
                        choice === 'occurrence' ? 'text-primary' : 'text-ink-subtle'
                      }`}
                    >
                      event_busy
                    </span>
                    <span className="text-xs font-semibold text-ink">
                      Khusus {shortDate} saja
                    </span>
                  </div>
                  <p className="text-[11px] text-ink-muted mt-1 leading-relaxed">
                    Hanya membatalkan pertemuan di tanggal ini. Jadwal hari {weekdayName} minggu berikutnya tetap aktif.
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => onChangeChoice('weekday')}
                  aria-pressed={choice === 'weekday'}
                  className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                    choice === 'weekday'
                      ? 'bg-danger-soft border-danger text-ink'
                      : 'bg-surface border-line text-ink-muted hover:bg-canvas'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <span
                      className={`material-symbols-outlined text-[18px] ${
                        choice === 'weekday' ? 'text-danger' : 'text-ink-subtle'
                      }`}
                    >
                      repeat_on
                    </span>
                    <span className="text-xs font-semibold text-ink">
                      Setiap hari {weekdayName}
                    </span>
                  </div>
                  <p className="text-[11px] text-ink-muted mt-1 leading-relaxed">
                    Batalkan tiap {weekdayName} ({sampleDates}, dst.) mulai {shortDate}.
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => onChangeChoice('series')}
                  aria-pressed={choice === 'series'}
                  className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                    choice === 'series'
                      ? 'bg-danger-soft border-danger text-ink'
                      : 'bg-surface border-line text-ink-muted hover:bg-canvas'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <span
                      className={`material-symbols-outlined text-[18px] ${
                        choice === 'series' ? 'text-danger' : 'text-ink-subtle'
                      }`}
                    >
                      cancel
                    </span>
                    <span className="text-xs font-semibold text-ink">
                      Semua jadwal berulang
                    </span>
                  </div>
                  <p className="text-[11px] text-ink-muted mt-1 leading-relaxed">
                    Batalkan seluruh rangkaian jadwal kelas/agenda ini secara penuh.
                  </p>
                </button>
              </div>
            </FormField>
          )}

          <div className="p-3.5 rounded-xl bg-danger-soft border border-danger/30 text-xs text-danger">
            {isRecurring && choice === 'weekday'
              ? `Semua jadwal setiap hari ${weekdayName} (${sampleDates}, dst.) mulai ${shortDate} akan dibatalkan dan siswa menerima notifikasi.`
              : isRecurring && choice === 'series'
              ? 'Seluruh rangkaian jadwal berulang akan dibatalkan dan siswa terdaftar akan menerima notifikasi.'
              : `Sesi khusus tanggal ${shortDate} akan dibatalkan dan siswa terdaftar akan menerima notifikasi pembatalan.`}
          </div>

          <FormField label="Catatan / Alasan Pembatalan untuk Siswa" hint="Ditampilkan di notifikasi siswa">
            <Textarea
              rows={3}
              value={reason}
              onChange={(e) => onChangeReason(e.target.value)}
              placeholder="Contoh: Pengajar ada tugas mendadak, sesi dipindah ke pekan depan."
            />
          </FormField>

          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-2 border-t border-line">
            <Button type="button" variant="secondary" onClick={onClose}>
              Kembali
            </Button>
            <Button type="submit" variant="danger" icon="cancel">
              {isRecurring && choice === 'weekday'
                ? `Batalkan Tiap Hari ${weekdayName}`
                : isRecurring && choice === 'series'
                ? 'Batalkan Semua Jadwal'
                : `Batalkan ${shortDate} Saja`}
            </Button>
          </div>
        </form>
      )}
    </Sheet>
  );
};
