import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  useDb,
  expandAgendasInRange,
  isVisibleTo,
  isAgendaVisibleToStudent,
  getStudentAttendanceStats,
  getEffectiveClassTotalSessions,
} from '../store/db';
import { useAuth } from '../context/AuthContext';
import { addDays, formatDateID, formatPostedAt, todayStr, toLocalDateStr } from '../lib/date';
import { Badge, Button, Card, EmptyState, IconButton, Section, SnapRow, Stat } from '../components/ui';
import { XiaoBaoFab } from '../components/ai/XiaoBaoFab';
import { JoinClassSheet } from '../components/kelas/JoinClassSheet';

export const SiswaKelasScreen: React.FC = () => {
  const { user } = useAuth();
  const db = useDb((state) => state);
  const { classes, students, announcements, attempts, settings } = db;
  const navigate = useNavigate();
  const [joinOpen, setJoinOpen] = useState(false);

  const studentEmail = user?.email || '';
  const currentStudent = students.find(
    (s) =>
      (user?.id && s.id === user.id) ||
      (user?.studentId && s.id === user.studentId) ||
      s.email.toLowerCase() === studentEmail.toLowerCase()
  );
  const studentIdentity = currentStudent || (user?.id ? { id: user.id } : null);

  const enrolledClasses = classes.filter(
    (c) => studentIdentity && c.studentIds.includes(studentIdentity.id) && c.status === 'aktif'
  );

  const today = todayStr();
  const expandedRangeAgendas = expandAgendasInRange(db, today, toLocalDateStr(addDays(today, 30)));
  const upcomingAgendas = expandedRangeAgendas
    .filter((a) => {
      if (a.cancelled || a.date < today) return false;
      if (a.classIds.length > 0) {
        const hasActiveClass = a.classIds.some((cid) => {
          const cls = classes.find((c) => c.id === cid);
          return cls && cls.status === 'aktif' && !cls.cancelled;
        });
        if (!hasActiveClass) return false;
      }
      return isAgendaVisibleToStudent(a, studentIdentity, db);
    })
    .sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start));

  const nextLiveSession = upcomingAgendas[0];

  const studentAnnouncements = announcements.filter(
    (a) => a.status === 'sent' && isVisibleTo(a.target, currentStudent, db)
  );

  const myAttempts = attempts.filter(
    (a) => currentStudent && a.studentId === currentStudent.id && a.status === 'dinilai'
  );
  const averageScore =
    myAttempts.length > 0
      ? Math.round(myAttempts.reduce((acc, a) => acc + a.percentage, 0) / myAttempts.length)
      : 0;

  const attendanceStats = currentStudent ? getStudentAttendanceStats(currentStudent.id, db) : null;
  const attendancePct = attendanceStats?.percentage ?? 100;
  const minAttd = settings?.minAttendancePercent ?? 75;
  const isAttendanceHealthy = attendancePct >= minAttd;

  return (
    <div className="space-y-5 max-w-6xl mx-auto pb-8">
      <Card padding="lg" className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1 min-w-0">
          <Badge tone="neutral">Semester Ganjil 2026/2027</Badge>
          <h1 className="text-[20px] lg:text-[22px] font-semibold text-ink pt-1">
            Kelas &amp; Perkuliahan Saya
          </h1>
          <p className="text-sm text-ink-muted">
            {currentStudent?.hskLevel ? `${currentStudent.hskLevel} · ` : ''}Rata-rata nilai {averageScore}%
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Button variant="secondary" icon="group_add" onClick={() => setJoinOpen(true)}>
            Gabung Kelas
          </Button>
          <Button variant="secondary" icon="menu_book" onClick={() => navigate('/siswa/materi')}>
            Pustaka Materi
          </Button>
          <Button icon="assignment" onClick={() => navigate('/siswa/latihan')}>
            Latihan &amp; Kuis
          </Button>
        </div>
      </Card>

      {nextLiveSession && (
        <Card tone="soft" padding="md" className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone="primary" dot>
                Sesi Berikutnya
              </Badge>
              <span className="text-xs text-ink-muted tabular-nums">
                {nextLiveSession.date} · {nextLiveSession.start} – {nextLiveSession.end} WIB
              </span>
            </div>
            <h2 className="text-base font-semibold text-ink">{nextLiveSession.title}</h2>
            <p className="text-xs text-ink-muted">
              Pengajar:{' '}
              {nextLiveSession.createdBy &&
              !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(nextLiveSession.createdBy)
                ? nextLiveSession.createdBy
                : db.teacherProfile?.name || 'Pengajar'}{' '}
              · {nextLiveSession.topic}
            </p>
          </div>

          <Button
            icon="video_camera_front"
            onClick={() => navigate(`/siswa/ruang/${nextLiveSession.id}`)}
          >
            Masuk Ruang Kelas
          </Button>
        </Card>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Stat label="Level HSK" value={currentStudent?.hskLevel || 'Belum Diuji'} hint="Standard V3.0" accent="primary" />
        <Stat label="Rata-rata Nilai" value={`${averageScore}/100`} hint={`Dari ${myAttempts.length} kuis`} />
        <Stat label="Kelas Terdaftar" value={enrolledClasses.length} hint="Kelas aktif" />
        <Stat
          label="Kehadiran"
          value={`${attendancePct}%`}
          hint={isAttendanceHealthy ? `Memenuhi syarat (${minAttd}%)` : `Di bawah min. ${minAttd}%`}
          accent={isAttendanceHealthy ? 'success' : 'warning'}
        />
      </div>

      {studentAnnouncements.length > 0 && (
        <Section title="Pengumuman Pengajar">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {studentAnnouncements.slice(0, 2).map((ann) => (
              <Card key={ann.id} padding="md" className="space-y-1.5">
                <div className="flex items-center justify-between text-xs text-ink-muted">
                  <Badge tone="primary">{ann.category}</Badge>
                  <span>{formatPostedAt(ann.createdAt || ann.sendAt)}</span>
                </div>
                <h3 className="text-sm font-semibold text-ink">{ann.title}</h3>
                <p className="text-xs text-ink-muted line-clamp-2 leading-relaxed">{ann.body}</p>
              </Card>
            ))}
          </div>
        </Section>
      )}

      <Section
        title={`Daftar Kelas (${enrolledClasses.length})`}
        action={
          <button
            type="button"
            onClick={() => navigate('/siswa/jadwal')}
            className="text-xs font-medium text-primary hover:underline cursor-pointer"
          >
            Lihat Jadwal &rarr;
          </button>
        }
      >
        {enrolledClasses.length === 0 ? (
          <EmptyState
            icon="school"
            title="Kamu belum terdaftar di kelas mana pun"
            description="Hubungi pengajar atau masukkan kode kelas untuk bergabung ke kelas binaan HSK."
            action={
              <Button icon="group_add" onClick={() => setJoinOpen(true)}>
                Gabung Kelas dengan Kode
              </Button>
            }
          />
        ) : (
          <SnapRow
            ariaLabel="Daftar Kelas Saya"
            desktopGridClassName="sm:grid sm:grid-cols-2 xl:grid-cols-3 sm:gap-4 sm:overflow-visible sm:mx-0 sm:px-0"
          >
            {enrolledClasses.map((cls) => {
              const nowHHmm = new Date().toTimeString().slice(0, 5);
              const isLiveNow = expandedRangeAgendas.some(
                (a) =>
                  !a.cancelled &&
                  a.type === 'live' &&
                  a.date === today &&
                  a.classIds.includes(cls.id) &&
                  nowHHmm >= a.start &&
                  nowHHmm <= a.end
              );
              const pctDone = cls.progress?.done || 0;
              const pctTotal = getEffectiveClassTotalSessions(db, cls);
              return (
                <Card
                  key={cls.id}
                  padding="md"
                  className="w-[88vw] max-w-[340px] shrink-0 snap-start sm:w-auto sm:max-w-none flex flex-col justify-between space-y-4 min-w-0 overflow-hidden"
                >
                  <div className="space-y-2.5 min-w-0">
                    <div className="flex items-start justify-between gap-2 min-w-0">
                      <div className="min-w-0 flex-1">
                        <span className="text-xs font-medium text-primary block truncate">
                          {cls.code} · {cls.level}
                        </span>
                        <h3 className="text-base font-semibold text-ink mt-0.5 truncate">{cls.name}</h3>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        {isLiveNow && !cls.cancelled && (
                          <Badge tone="primary" dot>
                            Live sekarang
                          </Badge>
                        )}
                        <Badge tone={cls.cancelled ? 'danger' : 'success'}>
                          {cls.cancelled ? 'Dibatalkan' : 'Aktif'}
                        </Badge>
                      </div>
                    </div>

                    {cls.cancelled && (
                      <div className="p-2.5 rounded-lg bg-danger-soft border border-danger/30 text-xs text-danger space-y-0.5">
                        <p className="font-semibold">Kelas dibatalkan sementara oleh pengajar.</p>
                        {cls.cancelReason && (
                          <p className="text-danger">Catatan pengajar: {cls.cancelReason}</p>
                        )}
                      </div>
                    )}

                    <div className="text-xs text-ink-muted space-y-1 pt-2 border-t border-line min-w-0">
                      <p className="truncate">
                        Pengajar: <span className="text-ink font-medium">{db.teacherProfile?.name || 'Pengajar'}</span>
                      </p>
                      <p className="truncate">
                        Jadwal: <span className="text-ink">{cls.scheduleText}</span>
                      </p>
                      {(cls.recurrence?.startDate || cls.recurrence?.until) && (
                        <p className="truncate">
                          Periode:{' '}
                          <span className="text-ink">
                            {cls.recurrence?.startDate
                              ? formatDateID(cls.recurrence.startDate, { withDayName: false, shortMonth: true })
                              : 'Sekarang'}
                            {' – '}
                            {cls.recurrence?.until
                              ? formatDateID(cls.recurrence.until, { withDayName: false, shortMonth: true })
                              : 'Seterusnya'}
                          </span>
                        </p>
                      )}
                      <p className="truncate">
                        Progress:{' '}
                        <span className="text-ink font-medium tabular-nums">
                          {pctDone} dari {pctTotal} Pertemuan
                        </span>
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 pt-2 border-t border-line min-w-0">
                    <Button
                      fullWidth
                      className="min-w-0 flex-1"
                      onClick={() => navigate(`/siswa/ruang/live-${cls.id}`)}
                    >
                      Lihat Kelas
                    </Button>
                    {!cls.cancelled && (isLiveNow || cls.meetingLink) && (
                      <IconButton
                        icon="videocam"
                        label={`Masuk ruang ${cls.name}`}
                        variant={isLiveNow ? 'primary' : 'surface'}
                        className="min-w-[44px] min-h-[44px] shrink-0"
                        onClick={() => navigate(`/siswa/ruang/live-${cls.id}`)}
                      />
                    )}
                  </div>
                </Card>
              );
            })}
          </SnapRow>
        )}
      </Section>

      <XiaoBaoFab />
      <JoinClassSheet isOpen={joinOpen} onClose={() => setJoinOpen(false)} />
    </div>
  );
};
