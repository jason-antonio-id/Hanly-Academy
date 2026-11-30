import React from 'react';
import { ClassEntity, TeacherProfile } from '../../store/db';
import { Avatar } from '../Branding';
import { Button, Sheet } from '../ui';

interface ChatTeacherInfoModalProps {
  isOpen: boolean;
  onClose: () => void;
  profile: TeacherProfile;
  classes: ClassEntity[];
  taughtStudentCount: number;
}

export const ChatTeacherInfoModal: React.FC<ChatTeacherInfoModalProps> = ({
  isOpen,
  onClose,
  profile,
  classes,
  taughtStudentCount,
}) => {
  return (
    <Sheet isOpen={isOpen} onClose={onClose} title="Profil Pengajar">
      <div className="space-y-4 text-xs">
        <div className="p-4 rounded-xl bg-primary-soft border border-primary-border flex items-center gap-3.5">
          <Avatar name={profile.name || 'Pengajar'} size="lg" />
          <div className="min-w-0">
            <span className="text-xs font-medium text-primary">{profile.titleRole || 'Pengajar Mandarin'}</span>
            <h3 className="text-base font-semibold text-ink mt-0.5 truncate">{profile.name || 'Pengajar'}</h3>
            {profile.phone && (
              <p className="text-xs text-primary font-medium">{profile.phone}</p>
            )}
            <p className="text-xs text-ink-muted mt-0.5">
              Mengajar {taughtStudentCount} siswa binaan aktif
            </p>
          </div>
        </div>

        {profile.bio && (
          <div className="p-4 rounded-xl bg-canvas border border-line space-y-1.5">
            <h4 className="font-semibold text-xs text-ink flex items-center gap-1.5">
              <span className="material-symbols-outlined text-[16px] text-primary">person</span>
              <span>Biografi Pengajar</span>
            </h4>
            <p className="text-ink-muted leading-relaxed">{profile.bio}</p>
          </div>
        )}

        {profile.certifications && (
          <div className="p-4 rounded-xl bg-primary-soft border border-primary-border space-y-1.5">
            <h4 className="font-semibold text-xs text-ink flex items-center gap-1.5">
              <span className="material-symbols-outlined text-[16px] text-primary">verified</span>
              <span>Sertifikasi</span>
            </h4>
            <p className="text-primary font-medium leading-relaxed">{profile.certifications}</p>
          </div>
        )}

        {profile.univBg && (
          <div className="p-4 rounded-xl bg-canvas border border-line space-y-1.5">
            <h4 className="font-semibold text-xs text-ink flex items-center gap-1.5">
              <span className="material-symbols-outlined text-[16px] text-primary">school</span>
              <span>Kualifikasi</span>
            </h4>
            <p className="text-ink-muted leading-relaxed">{profile.univBg}</p>
          </div>
        )}

        <div className="space-y-2">
          <h4 className="font-semibold text-xs text-ink flex items-center gap-1.5">
            <span className="material-symbols-outlined text-[16px] text-primary">menu_book</span>
            <span>Kelas yang Diampu ({classes.length})</span>
          </h4>
          <div className="space-y-2">
            {classes.map((cls) => (
              <div
                key={cls.id}
                className="p-3 rounded-xl bg-canvas border border-line flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <p className="font-semibold text-ink truncate">
                    {cls.code} · {cls.name}
                  </p>
                  <p className="text-xs text-ink-muted truncate">{cls.scheduleText}</p>
                </div>
                <span className="text-xs font-medium text-primary shrink-0">{cls.level}</span>
              </div>
            ))}
          </div>
        </div>

        {profile.consultationHours?.summaryText && (
          <div className="p-3.5 rounded-xl bg-canvas border border-line flex items-center gap-2 text-ink-muted">
            <span className="material-symbols-outlined text-[18px] text-primary">schedule</span>
            <span>
              Jam Konsultasi: <span className="font-semibold text-ink">{profile.consultationHours.summaryText}</span>
            </span>
          </div>
        )}

        <div className="pt-2 flex justify-end">
          <Button className="w-full sm:w-auto" onClick={onClose}>
            Tutup
          </Button>
        </div>
      </div>
    </Sheet>
  );
};
