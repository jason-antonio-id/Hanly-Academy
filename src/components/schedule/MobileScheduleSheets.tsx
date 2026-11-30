import React from 'react';
import { ClassEntity } from '../../store/db';
import { Avatar } from '../Branding';
import { BottomSheet } from '../mobile/BottomSheet';
import { SCHEDULE_MONTH_NAMES } from './scheduleConstants';

interface MobileScheduleSheetsProps {
  role: 'guru' | 'siswa';
  year: number;
  month: number;
  classFilter: string;
  typeFilter: string;
  onlyMine: boolean;
  activeFilterCount: number;
  visibleClasses: ClassEntity[];
  userName?: string;
  userEmail?: string;
  classSheetOpen: boolean;
  monthSheetOpen: boolean;
  filterSheetOpen: boolean;
  infoSheetOpen: boolean;
  profileSheetOpen: boolean;
  onCloseClassSheet: () => void;
  onCloseMonthSheet: () => void;
  onCloseFilterSheet: () => void;
  onCloseInfoSheet: () => void;
  onCloseProfileSheet: () => void;
  onChangeClassFilter: (val: string) => void;
  onSetYearMonth: (year: number, month: number) => void;
  onChangeMonth: (delta: number) => void;
  onGoToToday: () => void;
  onChangeTypeFilter: (val: string) => void;
  onChangeOnlyMine: (val: boolean) => void;
  onResetFilters: () => void;
  onExportICS: () => void;
  onOpenNotifications: () => void;
  onNavigateSettings: () => void;
  onNavigateHelp: () => void;
  onLogout: () => void;
}

export const MobileScheduleSheets: React.FC<MobileScheduleSheetsProps> = ({
  role,
  year,
  month,
  classFilter,
  typeFilter,
  onlyMine,
  activeFilterCount,
  visibleClasses,
  userName,
  userEmail,
  classSheetOpen,
  monthSheetOpen,
  filterSheetOpen,
  infoSheetOpen,
  profileSheetOpen,
  onCloseClassSheet,
  onCloseMonthSheet,
  onCloseFilterSheet,
  onCloseInfoSheet,
  onCloseProfileSheet,
  onChangeClassFilter,
  onSetYearMonth,
  onChangeMonth,
  onGoToToday,
  onChangeTypeFilter,
  onChangeOnlyMine,
  onResetFilters,
  onExportICS,
  onOpenNotifications,
  onNavigateSettings,
  onNavigateHelp,
  onLogout,
}) => {
  return (
    <>
      <BottomSheet isOpen={classSheetOpen} onClose={onCloseClassSheet} title="Pilih Kelas">
        <div className="space-y-2">
          <button
            type="button"
            onClick={() => {
              onChangeClassFilter('ALL');
              onCloseClassSheet();
            }}
            className={`w-full min-h-[52px] p-3.5 rounded-xl border text-left flex items-center justify-between cursor-pointer ${
              classFilter === 'ALL'
                ? 'bg-primary-soft border-primary text-primary'
                : 'bg-canvas border-line text-ink'
            }`}
          >
            <div>
              <p className="text-sm font-medium">Semua Kelas</p>
              <p className="text-xs text-ink-muted">
                Tampilkan seluruh jadwal {role === 'guru' ? 'mengajar' : 'belajar'}
              </p>
            </div>
            {classFilter === 'ALL' && (
              <span className="material-symbols-outlined text-[18px]">check_circle</span>
            )}
          </button>

          {visibleClasses.map((c) => {
            const active = classFilter === c.id;
            return (
              <button
                type="button"
                key={c.id}
                onClick={() => {
                  onChangeClassFilter(c.id);
                  onCloseClassSheet();
                }}
                className={`w-full min-h-[52px] p-3.5 rounded-xl border text-left flex items-center justify-between cursor-pointer ${
                  active
                    ? 'bg-primary-soft border-primary text-primary'
                    : 'bg-canvas border-line text-ink'
                }`}
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium truncate">
                    {c.code} · {c.name}
                  </p>
                  <p className="text-xs text-ink-muted">
                    {c.level} · {c.studentIds.length} siswa
                  </p>
                </div>
                {active && <span className="material-symbols-outlined text-[18px] shrink-0">check_circle</span>}
              </button>
            );
          })}
        </div>
      </BottomSheet>

      <BottomSheet isOpen={monthSheetOpen} onClose={onCloseMonthSheet} title="Pilih Bulan & Tahun">
        <div className="space-y-4">
          <div className="flex items-center justify-between bg-canvas p-2 rounded-xl border border-line">
            <button
              type="button"
              onClick={() => onSetYearMonth(year - 1, month)}
              className="w-11 h-11 rounded-lg bg-surface border border-line flex items-center justify-center text-ink cursor-pointer"
              aria-label="Tahun sebelumnya"
            >
              <span className="material-symbols-outlined text-[20px]">chevron_left</span>
            </button>
            <span className="text-base font-semibold text-ink tabular-nums">{year}</span>
            <button
              type="button"
              onClick={() => onSetYearMonth(year + 1, month)}
              className="w-11 h-11 rounded-lg bg-surface border border-line flex items-center justify-center text-ink cursor-pointer"
              aria-label="Tahun berikutnya"
            >
              <span className="material-symbols-outlined text-[20px]">chevron_right</span>
            </button>
          </div>

          <div className="grid grid-cols-3 gap-2">
            {SCHEDULE_MONTH_NAMES.map((name, idx) => (
              <button
                type="button"
                key={name}
                onClick={() => {
                  onSetYearMonth(year, idx);
                  onCloseMonthSheet();
                }}
                className={`min-h-[44px] py-2.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                  idx === month
                    ? 'bg-primary text-white'
                    : 'bg-canvas text-ink border border-line hover:bg-primary-soft'
                }`}
              >
                {name}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2 pt-2 border-t border-line">
            <button
              type="button"
              onClick={() => {
                onChangeMonth(-1);
                onCloseMonthSheet();
              }}
              className="flex-1 min-h-[44px] py-2.5 rounded-lg bg-canvas border border-line text-xs font-medium text-ink-muted cursor-pointer"
            >
              Bulan Lalu
            </button>
            <button
              type="button"
              onClick={() => {
                onGoToToday();
                onCloseMonthSheet();
              }}
              className="flex-1 min-h-[44px] py-2.5 rounded-lg bg-primary-soft border border-primary-border text-xs font-medium text-primary cursor-pointer"
            >
              Hari Ini
            </button>
          </div>
        </div>
      </BottomSheet>

      <BottomSheet isOpen={filterSheetOpen} onClose={onCloseFilterSheet} title="Filter Jadwal">
        <div className="space-y-4">
          <div className="space-y-2">
            <label className="text-xs font-medium text-ink">Kategori Agenda</label>
            <div className="flex flex-wrap gap-2">
              {[
                { id: 'ALL', label: 'Semua' },
                { id: 'live', label: 'Live Class' },
                { id: 'tugas', label: 'Tugas' },
                { id: 'kuis', label: 'Kuis' },
                { id: 'ujian', label: 'Ujian' },
                { id: 'konsultasi', label: 'Konsultasi' },
              ].map((opt) => (
                <button
                  type="button"
                  key={opt.id}
                  onClick={() => onChangeTypeFilter(opt.id)}
                  className={`min-h-[40px] px-3.5 py-2 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                    typeFilter === opt.id
                      ? 'bg-primary border-primary text-white'
                      : 'bg-canvas border-line text-ink-muted'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {role === 'siswa' && (
            <label className="flex items-center justify-between min-h-[48px] p-3.5 rounded-xl bg-canvas border border-line cursor-pointer">
              <span className="text-xs font-medium text-ink">Hanya agenda saya</span>
              <input
                type="checkbox"
                checked={onlyMine}
                onChange={(e) => onChangeOnlyMine(e.target.checked)}
                className="w-4 h-4 accent-primary"
              />
            </label>
          )}

          <div className="flex items-center gap-2 pt-2 border-t border-line">
            <button
              type="button"
              onClick={() => {
                onExportICS();
                onCloseFilterSheet();
              }}
              className="flex-1 min-h-[44px] py-2.5 rounded-lg bg-canvas border border-line text-xs font-medium text-ink flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <span className="material-symbols-outlined text-[18px] text-primary">calendar_add_on</span>
              <span>Ekspor .ics</span>
            </button>
            {activeFilterCount > 0 && (
              <button
                type="button"
                onClick={() => {
                  onResetFilters();
                  onCloseFilterSheet();
                }}
                className="min-h-[44px] px-4 py-2.5 rounded-lg bg-primary-soft text-primary text-xs font-medium cursor-pointer"
              >
                Reset
              </button>
            )}
          </div>
        </div>
      </BottomSheet>

      <BottomSheet isOpen={infoSheetOpen} onClose={onCloseInfoSheet} title="Keterangan Penanda Jadwal">
        <div className="space-y-2.5 text-xs text-ink-muted">
          <div className="flex items-center gap-3 p-3 rounded-xl bg-canvas border border-line">
            <span className="w-2.5 h-2.5 rounded-full bg-primary shrink-0" />
            <div>
              <p className="font-medium text-ink">Live Class (Tatap Muka / Zoom)</p>
              <p>Sesi kelas terjadwal bersama Laoshi</p>
            </div>
          </div>
          <div className="flex items-center gap-3 p-3 rounded-xl bg-canvas border border-line">
            <span className="w-2.5 h-2.5 rounded-full bg-ink-muted shrink-0" />
            <div>
              <p className="font-medium text-ink">Tugas Mandiri</p>
              <p>Batas pengumpulan latihan atau proyek</p>
            </div>
          </div>
          <div className="flex items-center gap-3 p-3 rounded-xl bg-canvas border border-line">
            <span className="w-2.5 h-2.5 rounded-full bg-warning shrink-0" />
            <div>
              <p className="font-medium text-ink">Kuis &amp; Ujian</p>
              <p>Evaluasi berkala HSK &amp; simulasi ujian</p>
            </div>
          </div>
        </div>
      </BottomSheet>

      <BottomSheet isOpen={profileSheetOpen} onClose={onCloseProfileSheet} title="Profil Pengguna">
        <div className="space-y-3">
          <div className="flex items-center gap-3 p-3.5 rounded-xl bg-canvas border border-line">
            <Avatar name={userName || 'Pengguna'} size="md" />
            <div className="min-w-0">
              <h4 className="font-semibold text-sm text-ink truncate">{userName}</h4>
              <p className="text-xs text-ink-muted truncate">{userEmail}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              onCloseProfileSheet();
              onOpenNotifications();
            }}
            className="w-full min-h-[48px] py-3 px-4 rounded-xl bg-canvas border border-line text-xs font-medium text-ink flex items-center gap-2.5 cursor-pointer"
          >
            <span className="material-symbols-outlined text-[18px]">notifications</span>
            <span>Pusat Pemberitahuan</span>
          </button>
          <button
            type="button"
            onClick={() => {
              onCloseProfileSheet();
              onNavigateSettings();
            }}
            className="w-full min-h-[48px] py-3 px-4 rounded-xl bg-canvas border border-line text-xs font-medium text-ink flex items-center gap-2.5 cursor-pointer"
          >
            <span className="material-symbols-outlined text-[18px]">settings</span>
            <span>Pengaturan Akun</span>
          </button>
          <button
            type="button"
            onClick={() => {
              onCloseProfileSheet();
              onNavigateHelp();
            }}
            className="w-full min-h-[48px] py-3 px-4 rounded-xl bg-canvas border border-line text-xs font-medium text-ink flex items-center gap-2.5 cursor-pointer"
          >
            <span className="material-symbols-outlined text-[18px]">help</span>
            <span>Pusat Bantuan</span>
          </button>
          <button
            type="button"
            onClick={() => {
              onCloseProfileSheet();
              onLogout();
            }}
            className="w-full min-h-[48px] py-3 px-4 rounded-xl bg-danger-soft border border-danger-border text-xs font-medium text-danger flex items-center gap-2.5 cursor-pointer"
          >
            <span className="material-symbols-outlined text-[18px]">logout</span>
            <span>Keluar Akun</span>
          </button>
        </div>
      </BottomSheet>
    </>
  );
};
